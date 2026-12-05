/**
 * 发布状态指纹：**唯一且可复现**的「发布镜像是否等于已发布版本」判据。
 *
 * 背景（主理人自查发现）：
 * 上一轮我留了个 `.stale-builds/last-published.hash` 当发布闸门，
 * 但那个值是用**一次性的 shell 一行命令**算出来的（`find | xargs sha256sum | sha256sum`，
 * 具体参数现在已经复现不出来了）。后果是：
 * - 探活自动化每次都判定「发布目录被人改过」→ 一直误报；
 * - 真正需要自愈发布时，它**照样拦截**（因为恒为「不一致」）→ 闸门形同虚设。
 *
 * 一个不能复现的校验值，等于没有校验值。所以这里把算法**固化**下来。
 *
 * 算法（**必须与任何地方复制粘贴的算法一致**，改动会让历史指纹失效）：
 *   1. 遍历目录下所有文件，排除 `node_modules` / `.next` / `.git` / `.stale-builds`；
 *   2. 按**相对路径的字节序**升序排列（不是 localeCompare，保证跨机器一致）；
 *   3. 每行 = `<文件内容 sha256  hex>  <相对路径>\n`
 *      —— 与 `sha256sum` 的 **text 模式**输出同格式（两个空格）；
 *      ⚠️ Git Bash 自带的 `sha256sum` 默认是 **binary 模式**（输出 `hash *path`，
 *      一个空格 + 星号），照抄复现会算出**不同的值**。Git Bash 下必须加 `--text`。
 *   4. 对上述行流整体取 sha256 → 指纹。
 *
 * 人工复现（等价，Git Bash 版）：
 *   cd <dir> && find . -type f -not -path './node_modules/*' -not -path './.next/*' \
 *     -not -path './.git/*' | sed 's|^\./||' | LC_ALL=C sort \
 *     | while IFS= read -r f; do sha256sum --text "$f"; done | sha256sum
 *
 * 用法：
 *   tsx scripts/deploy-fingerprint.ts compute [dir]   # 打印指纹（默认 deploy/web 整个发布目录）
 *   tsx scripts/deploy-fingerprint.ts record  [dir]   # 把当前指纹写入 .stale-builds/last-published.hash
 *   tsx scripts/deploy-fingerprint.ts check   [dir]   # 与 last-published.hash 比对；不一致 exit 1
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const repoRoot = resolve(__dirname, '..');

/** 不参与指纹的目录名（构建产物与依赖，体积大且不稳定）。 */
const EXCLUDED_DIRS = new Set(['node_modules', '.next', '.git', '.stale-builds']);

/** 已发布指纹的记录位置。 */
const HASH_FILE = join(repoRoot, '.stale-builds/last-published.hash');

/** 递归收集相对路径（POSIX 风格分隔符），已排序。 */
function collectFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (current: string): void => {
    let entries: string[];
    try {
      entries = readdirSync(current);
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(current, entry);
      let stats;
      try {
        stats = statSync(full);
      } catch {
        continue;
      }
      if (stats.isDirectory()) {
        if (!EXCLUDED_DIRS.has(entry)) walk(full);
        continue;
      }
      if (!stats.isFile()) continue;
      out.push(relative(root, full).split(sep).join('/'));
    }
  };
  walk(root);
  // 字节序升序（不能用 localeCompare：不同机器 locale 不同，结果会漂）
  out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return out;
}

/** 计算目录指纹。 */
export function fingerprint(dir: string): { hash: string; files: number; bytes: number } {
  const files = collectFiles(dir);
  const outer = createHash('sha256');
  let bytes = 0;
  for (const rel of files) {
    const content = readFileSync(join(dir, rel));
    bytes += content.length;
    const fileHash = createHash('sha256').update(content).digest('hex');
    outer.update(`${fileHash}  ${rel}\n`);
  }
  return { hash: outer.digest('hex'), files: files.length, bytes };
}

function resolveTarget(arg: string | undefined): string {
  // 默认针对**整个发布目录**（含 server.js / package.json / next.config.mjs），
  // 而不只是 src：这些文件被改动同样会让线上行为与已发布版本不一致。
  return resolve(repoRoot, arg ?? 'deploy/web');
}

function main(): void {
  const mode = process.argv[2] ?? 'compute';
  const dir = resolveTarget(process.argv[3]);

  if (!existsSync(dir)) {
    console.error(`[deploy-fingerprint] 目录不存在：${dir}`);
    process.exit(1);
  }

  const { hash, files, bytes } = fingerprint(dir);

  if (mode === 'compute') {
    console.log(hash);
    console.log(
      `[deploy-fingerprint] ${relative(repoRoot, dir) || '.'}：${files} 个文件 / ` +
        `${(bytes / 1024).toFixed(1)} KB → ${hash}`,
    );
    console.log(
      '[deploy-fingerprint] 人工复现：cd ' +
        `${relative(repoRoot, dir)} && find . -type f -not -path './node_modules/*' ` +
        "-not -path './.next/*' -not -path './.git/*' | sed 's|^\\./||' | LC_ALL=C sort " +
        "| while IFS= read -r f; do sha256sum --text \"$f\"; done | sha256sum",
    );
    return;
  }

  if (mode === 'record') {
    mkdirSync(join(repoRoot, '.stale-builds'), { recursive: true });
    writeFileSync(HASH_FILE, `${hash}\n`, 'utf8');
    console.log(
      `[deploy-fingerprint] 已记录 ${relative(repoRoot, dir)} 的指纹 → ` +
        `${relative(repoRoot, HASH_FILE)}：${hash}`,
    );
    return;
  }

  if (mode === 'check') {
    if (!existsSync(HASH_FILE)) {
      console.error(
        `[deploy-fingerprint] 没有已发布指纹记录（${relative(repoRoot, HASH_FILE)} 不存在）。`,
      );
      process.exit(1);
    }
    const recorded = readFileSync(HASH_FILE, 'utf8').trim();
    if (recorded === hash) {
      console.log(`[deploy-fingerprint] 发布目录与已发布版本一致：${hash}`);
      return;
    }
    console.error(
      `[deploy-fingerprint] 发布目录与已发布版本**不一致**\n` +
        `  已发布记录：${recorded}\n` +
        `  当前目录：  ${hash}  (${relative(repoRoot, dir)}，${files} 个文件)\n` +
        '  说明：发布镜像被改动过（或上次发布后同步了未发布的新代码）。',
    );
    process.exit(1);
  }

  console.error(`[deploy-fingerprint] 未知模式：${mode}（可用：compute / record / check）`);
  process.exit(1);
}

if (require.main === module) {
  main();
}
