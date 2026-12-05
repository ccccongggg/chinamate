/**
 * 极简 `.env` 加载器（零依赖）。
 *
 * 为什么需要它：`config.ts` 在模块加载时就读取 `process.env`，而 Node 默认不读 `.env`。
 * 没有这个文件时，「复制 .env.example 为 .env」是一句谎话——配置根本不会生效，
 * 而且不会报错（表现为"界面正常、AI 仍是模板文案"），最难排查。
 *
 * 规则：
 * - **已存在的 `process.env` 优先**：命令行显式传参 > `.env` 文件。
 * - 只读仓库根目录的 `.env`，不递归找。
 * - 解析失败只 warn，不抛错——环境文件写坏不该导致服务起不来。
 * - **绝不打印值**（含 API key），只打印加载的键数量。
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** `apps/api/src` → 上三级即仓库根。 */
function findRepoRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, '../../..');
}

/** 解析并注入；返回注入的键数量。 */
function loadDotEnv(): number {
  const envPath = resolve(findRepoRoot(), '.env');
  if (!existsSync(envPath)) {
    return 0;
  }

  let content: string;
  try {
    content = readFileSync(envPath, 'utf8');
  } catch (error) {
    console.warn(`[cm/api] failed to read .env: ${error instanceof Error ? error.message : String(error)}`);
    return 0;
  }

  let injected = 0;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) {
      continue;
    }
    const eq = line.indexOf('=');
    if (eq <= 0) {
      continue;
    }
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }
    let value = line.slice(eq + 1).trim();
    // 去掉成对引号（支持值里含 # 的情况）
    if (value.length >= 2) {
      const first = value[0];
      const last = value[value.length - 1];
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
        value = value.slice(1, -1);
      }
    }
    // 显式传参优先；空值视为"未配置"（`DATABASE_URL=` 这类留空写法不应覆盖默认值，
    // 也不该让 `z.string().min(1)` 报错导致起不来）
    if (value.length > 0 && process.env[key] === undefined) {
      process.env[key] = value;
      injected += 1;
    }
  }

  console.info(`[cm/api] .env loaded from ${envPath} (${injected} new key(s))`);
  return injected;
}

loadDotEnv();
