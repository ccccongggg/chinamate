/**
 * 还原 Next.js 构建过程对 `tsconfig.json` 的污染。
 *
 * 背景：`next build` 会把**当次构建的产物目录**写进 `tsconfig.json` 的 `include`，
 * 形如 `".next-check2/types/…"`（用 `CM_DIST_DIR=.next-check2` 构建时）。
 * 这些条目会**跟着仓库进发布目录**，让发布目录每次构建都被改写、越积越多。
 *
 * 本脚本把 `include` 里所有 `.next<后缀>/types/…` 条目删掉，
 * 只保留 Next 默认产物目录的那一条（`.next/types/…`）——
 * 也就是「仓库里应该长什么样」。
 *
 * 用法：
 *   pnpm restore:tsconfig              # 还原 apps/web 与 deploy/web 两个 tsconfig
 *   tsx scripts/restore-next-tsconfig.ts deploy/web/tsconfig.json   # 只还原指定文件
 *   pnpm check:tsconfig                # 只检查不改：发现污染就以退出码 1 失败（CI 用）
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** 目标文件：默认还原这两个（一个是开发包，一个是发布目录）。 */
const DEFAULT_TARGETS = ['apps/web/tsconfig.json', 'deploy/web/tsconfig.json'];

/** Next 默认产物目录的类型声明目录——只有它该留在 include 里。 */
const CANONICAL_TYPES_ENTRY = '.next/types/**/*.ts';

/** 形如 `.next-xxx/types/…` 的构建产物目录条目。 */
const NEXT_TYPES_ENTRY = /^\.next[^/\\]*[\\/]types[\\/]\*\*[\\/]\*\.ts$/;

/** 该条目是不是「当次构建产物目录」带来的、需要清掉的。 */
function shouldRemove(entry: string): boolean {
  return entry !== CANONICAL_TYPES_ENTRY && NEXT_TYPES_ENTRY.test(entry);
}

/**
 * 重写 `include` 数组。
 *
 * 用逐行处理而不是 `JSON.parse`：Next 写出来的 tsconfig 是 JSONC（可能带尾逗号），
 * `JSON.parse` 会直接炸。只需要动 `include` 数组，其他字段原样保留。
 *
 * 两种排版都要支持：
 * - 多行数组（Next 写出来的默认形态）
 * - 单行数组（发布目录里的形态）
 *
 * ⚠️ 两条铁律：
 * 1. **不能动数组闭合行**（`],` 的逗号是对象成员分隔符，删了就不是合法 JSON 了）；
 * 2. **行尾统一回 LF**：Next 在 Windows 上重写 tsconfig 时会写成 CRLF，
 *    仓库其余文件（根 tsconfig.base.json、packages 与 deploy/web 下的 tsconfig）
 *    全是 LF，不还原就会让整个文件在 diff 里变成噪音。
 */
function restoreInclude(source: string): { text: string; removed: string[] } {
  const eol = '\n';
  const lines = source.split(/\r?\n/);
  const removed: string[] = [];

  // ---- 情况一：include 数组整体写在同一行 ----
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const match = /("include"\s*:\s*\[)([^\]]*)(\])/.exec(line);
    if (!match) continue;
    const entries = [...match[2]!.matchAll(/"([^"]+)"/g)].map((item) => item[1]!);
    const kept = entries.filter((entry) => {
      if (!shouldRemove(entry)) return true;
      removed.push(entry);
      return false;
    });
    const tail = line.slice(line.indexOf(']') + 1);
    const indent = /^\s*/.exec(line)?.[0] ?? '';
    lines[i] = `${indent}${match[1]}${kept.map((entry) => `"${entry}"`).join(', ')}]${tail}`;
    return { text: lines.join(eol), removed };
  }

  // ---- 情况二：include 数组是多行的 ----
  const output: string[] = [];
  let inInclude = false;
  /** 数组里最后一条**条目**行（用于去掉它的尾逗号，避免留下 JSONC 脏写法）。 */
  let lastEntryIndex = -1;

  for (const line of lines) {
    if (!inInclude && /"include"\s*:\s*\[/.test(line)) {
      inInclude = true;
      lastEntryIndex = -1;
      output.push(line);
      const afterBracket = line.slice(line.indexOf('[') + 1);
      if (afterBracket.includes(']')) inInclude = false;
      continue;
    }

    if (inInclude) {
      const entryMatch = /^\s*"([^"]+)"\s*(,?)\s*$/.exec(line);
      if (entryMatch) {
        const entry = entryMatch[1]!;
        if (shouldRemove(entry)) {
          removed.push(entry);
          continue; // 整行丢掉
        }
        output.push(line);
        lastEntryIndex = output.length - 1;
        continue;
      }
      if (/\]/.test(line)) {
        inInclude = false;
        // 闭合行本身**原样保留**（它后面的逗号是对象成员分隔符，动了就不是合法 JSON）。
        // 要清理的是「最后一个条目行」的尾逗号。
        if (lastEntryIndex >= 0) {
          output[lastEntryIndex] = output[lastEntryIndex]!.replace(/,\s*$/, '');
        }
      }
      output.push(line);
      continue;
    }

    output.push(line);
  }

  return { text: output.join(eol), removed };
}

function main(): void {
  const args = process.argv.slice(2);
  /**
   * `--check` 模式：**只检查不改**。
   *
   * 为什么要有它：CI 里光「还原」是不够的——还原会把问题**悄悄抹平**，
   * 没人知道构建又污染了一次。这个模式让 CI 在发现污染时**直接红**，
   * 把「发布目录的 tsconfig 每次构建都被改写」这件事变成可见的失败。
   */
  const checkOnly = args.includes('--check');
  const targets = args.filter((arg) => arg !== '--check').length
    ? args.filter((arg) => arg !== '--check')
    : DEFAULT_TARGETS;

  let changed = 0;
  let dirty = 0;
  for (const target of targets) {
    const file = resolve(process.cwd(), target);
    let source: string;
    try {
      source = readFileSync(file, 'utf8');
    } catch {
      console.log(`[tsconfig] 跳过（不存在）：${target}`);
      continue;
    }
    const { text, removed } = restoreInclude(source);
    const normalized = text.replace(/\r\n/g, '\n');
    if (removed.length === 0 && normalized === source) {
      console.log(`[tsconfig] 无需还原：${target}`);
      continue;
    }
    if (checkOnly) {
      dirty += 1;
      console.log(
        `[tsconfig] ✗ 被构建污染：${target}，多余条目：${removed.length ? removed.join(', ') : '（无，仅行尾不是 LF）'}`,
      );
      continue;
    }
    writeFileSync(file, normalized, 'utf8');
    changed += 1;
    console.log(
      `[tsconfig] 已还原 ${target}，移除：${removed.length ? removed.join(', ') : '（无，仅统一行尾）'}`,
    );
  }
  if (checkOnly) {
    console.log(`[tsconfig] 检查完成：${dirty} 个文件被污染`);
    if (dirty > 0) {
      process.exitCode = 1;
    }
    return;
  }
  console.log(`[tsconfig] 共处理 ${changed} 个文件`);
}

main();
