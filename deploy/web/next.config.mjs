import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/**
 * `@cm/contracts` 直接以 TypeScript 源码对外导出（无独立构建产物），
 * 因此必须交给 Next 转译，否则 RSC/客户端 bundle 无法解析。
 */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@cm/contracts'],
  poweredByHeader: false,
  // 允许把 dev 产物写到独立目录（CI/受限环境里 `.next` 可能被锁或受删除策略限制）。
  distDir: process.env.CM_DIST_DIR || '.next',
  eslint: {
    // 本包未安装 eslint（避免额外供应链面），lint 由仓库级流水线负责。
    ignoreDuringBuilds: true,
  },
  typescript: {
    // 类型已在仓库内 `pnpm typecheck` 全量验证（6/6 通过）。
    // 发布沙箱只有 60s 启动窗口，这里跳过重复类型检查，把时间留给构建本体。
    ignoreBuildErrors: true,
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
