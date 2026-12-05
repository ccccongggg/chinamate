/**
 * 演示产物的新鲜度守卫。
 *
 * 背景（QA P3-1）：`apps/web/.next` 曾是 **12-04 12:50 的陈旧构建**，
 * 早于 `src/app/api/ask/route.ts`（22:25）——那份产物里**根本没有 `/api/ask`**。
 * 而根脚本 `demo` = `check:demo && demo:start`（**没有 prebuild**），
 * 于是同事 clone 下来直接 `pnpm demo`，助手整个哑掉：
 * `POST /api/ask` 返回 404 HTML，界面上一片空白。
 *
 * 这类问题最难查的地方在于**它不报错**：`next start` 正常启动、页面正常渲染，
 * 只有问答链路是死的。所以必须有一道显式守卫。
 *
 * 用法：
 *   tsx scripts/check-demo-freshness.ts --check           # 只检查：产物过期就退出码 1
 *   tsx scripts/check-demo-freshness.ts --check --allow-missing
 *                                                       # CI 用：没有产物按「无产物」处理（不误红）
 *   tsx scripts/check-demo-freshness.ts --ensure          # 过期就构建，然后退出码 0（demo 用）
 *
 * 判据：`<distDir>/BUILD_ID` 的 mtime 必须**晚于** `apps/web/src` 下最新的源文件 mtime。
 * 用 BUILD_ID 而不是目录 mtime，是因为目录 mtime 会被无关文件改动。
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const repoRoot = resolve(__dirname, '..');
const webRoot = join(repoRoot, 'apps/web');
const srcRoot = join(webRoot, 'src');

/**
 * 产物目录：跟 `next.config.mjs` 的 `distDir` **同一个来源**。
 *
 * 根因（QA P3-2）：这里原来硬编码 `.next`，但 `next.config.mjs` 写的是
 * `distDir: process.env.CM_DIST_DIR || '.next'`。
 * 于是用 `CM_DIST_DIR=.next-check6` 构建出来的产物，这个守卫**看不见**——
 * 它只会去检查一个根本不存在的 `.next/BUILD_ID`，把「产物存在但检查不到」
 * 报成「没有构建产物」，或者更糟：拿旧 `.next` 的时间戳说「产物是新的」。
 * 两边必须认**同一个环境变量**。
 */
const distDir = process.env.CM_DIST_DIR || '.next';
const buildId = join(webRoot, distDir, 'BUILD_ID');

/** 递归找 `src` 下最新的源文件 mtime（毫秒）。 */
function newestSourceMtime(dir: string): { mtime: number; file: string } | null {
  let newest: { mtime: number; file: string } | null = null;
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
        walk(full);
        continue;
      }
      if (!newest || stats.mtimeMs > newest.mtime) {
        newest = { mtime: stats.mtimeMs, file: full };
      }
    }
  };
  walk(dir);
  return newest;
}

const args = process.argv.slice(2);
const ensure = args.includes('--ensure');
const check = args.includes('--check') || !ensure;
/**
 * CI 语义：**没有产物不算失败**。
 *
 * CI 里这一步可能跑在构建之前，或者构建产物在别的机器/别的目录
 * （例如 `CM_DIST_DIR=.next-check6`）。这时正确结论是「本机没有产物」，
 * 而不是「产物过期」——后者会把 CI 染红，而红的原因跟代码质量无关。
 * 需要「产物必须在」的场合（本地 `pnpm demo`）走 `--ensure`，它会自己构建。
 */
const allowMissing = args.includes('--allow-missing');

const newest = newestSourceMtime(srcRoot);

if (!newest) {
  console.error('[demo-freshness] 找不到 apps/web/src，无法判断产物新鲜度。');
  process.exit(1);
}

if (!existsSync(buildId)) {
  const message = `[demo-freshness] 没有构建产物（${relative(repoRoot, buildId)} 不存在）。`;
  if (allowMissing && !ensure) {
    // 「无产物」按无产物处理：不误红，但必须**说清楚**它没检查到什么。
    console.log(`${message}\n[demo-freshness] CI 模式：按「无产物」处理，跳过新鲜度检查。`);
    process.exit(0);
  }
  if (!ensure) {
    console.error(`${message}\n[demo-freshness] 请先执行： pnpm demo:build`);
    process.exit(1);
  }
  console.warn(message);
  console.warn('[demo-freshness] 开始构建…');
  const result = spawnSync('pnpm', ['--filter', '@cm/web', 'build'], {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: true,
  });
  process.exit(result.status ?? 1);
}

const buildMtime = statSync(buildId).mtimeMs;

if (buildMtime < newest.mtime) {
  const staleBy = Math.round((newest.mtime - buildMtime) / 1000);
  const message =
    `[demo-freshness] 构建产物已过期：` +
    `${relative(repoRoot, newest.file)} 比产物新 ${staleBy}s。`;
  if (!ensure) {
    console.error(`${message}\n[demo-freshness] 请先执行： pnpm demo:build`);
    process.exit(1);
  }
  console.warn(message);
  console.warn('[demo-freshness] 开始重建…');
  const result = spawnSync('pnpm', ['--filter', '@cm/web', 'build'], {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: true,
  });
  process.exit(result.status ?? 1);
}

console.log(
  `[demo-freshness] 产物是最新的（产物 ${new Date(buildMtime).toISOString()}，` +
    `最新源文件 ${relative(repoRoot, newest.file)}，产物目录 ${distDir}）。`,
);
if (check && !ensure) {
  process.exit(0);
}
