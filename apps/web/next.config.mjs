import createNextIntlPlugin from 'next-intl/plugin';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 补齐仓库根目录的 `.env`。
 *
 * Next 只会自动加载「应用目录」与「仓库根」里名为 `.env` 的文件——但本仓把唯一一份
 * `.env` 放在**仓库根**、应用放在 `apps/web` 子目录里，于是这一侧读不到（`TMAP_KEY`
 * 为空，静态图接口永远返回 204、地图退化成示意图）。
 *
 * 规则与 Next 自带加载一致：**只补空缺，不覆盖**已有环境变量（命令行/平台注入优先）。
 * 不引入 dotenv，避免多一个依赖。
 */
function loadRootEnv() {
  const here = dirname(fileURLToPath(import.meta.url));
  const envPath = resolve(here, '../../.env');
  if (!existsSync(envPath)) return;

  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key.length > 0 && process.env[key] === undefined) process.env[key] = value;
  }
}

loadRootEnv();

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/**
 * `@cm/contracts` 直接以 TypeScript 源码对外导出（无独立构建产物），
 * 因此必须交给 Next 转译，否则 RSC/客户端 bundle 无法解析。
 */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@cm/contracts'],
  poweredByHeader: false,
  /**
   * 这里**不要**用 `env: { NEXT_PUBLIC_X: process.env.X ?? '' }` 去「补」客户端变量。
   *
   * `next.config` 的求值早于 Next 加载 `.env`，此刻 `process.env` 里还没有它，
   * `?? ''` 会把一个空字符串钉进 DefinePlugin，反过来盖掉 `.env` 里配好的值——
   * 现象是「`.env` 明明有、`/api/static-map` 也正常，前端却永远判定未配置」。
   * 需要客户端变量时，交给 Next 自己读应用目录的 `.env`，别在这里插手。
   */
  // 允许把 dev 产物写到独立目录（CI/受限环境里 `.next` 可能被锁或受删除策略限制）。
  distDir: process.env.CM_DIST_DIR || '.next',
  eslint: {
    // 本包未安装 eslint（避免额外供应链面），lint 由仓库级流水线负责。
    ignoreDuringBuilds: true,
  },
  /**
   * `@cm/contracts` 以 TS 源码 + ESM `.js` 说明符导出（NodeNext 写法）。
   * webpack 默认不会把 `./common.js` 回落到 `./common.ts`，这里补上别名，
   * 避免为了打包而在契约包里加一层构建产物（契约包保持零构建、零漂移）。
   */
  webpack: (config) => {
    const resolve = config.resolve ?? {};
    resolve.extensionAlias = {
      ...(resolve.extensionAlias ?? {}),
      '.js': ['.ts', '.tsx', '.js'],
      '.mjs': ['.mts', '.mjs'],
    };
    config.resolve = resolve;
    return config;
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
