/**
 * 演示发布专用启动入口（仅 deploy/web 使用，不影响仓库内 apps/web）。
 *
 * 为什么需要它：
 *   Next 会把 App Router 的路由组目录名原样写进客户端 chunk 路径，
 *   例如 `/_next/static/chunks/app/%5Blocale%5D/(app)/layout-xxxx.js`。
 *   方括号能被正常编解码，但**圆括号 `(` `)` 在部分托管/反向代理链路上会被拒绝**，
 *   导致这些 chunk 返回 404（`text/html`），页面随后抛 ChunkLoadError → 白屏。
 *
 * 做法：
 *   在交给 Next 的请求处理器之前，先把 `/_next/static/**` 按文件系统直接吐出，
 *   绕开路由层对含括号路径的处理；其余请求（页面、RSC、API）照常交给 Next。
 *   只做只读静态文件映射，且强制限定在 `.next/static` 目录内，不接受路径穿越。
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const http = require('http');
const fs = require('fs');
const path = require('path');
const next = require('next');
const { parse: parseUrl } = require('url');

const port = Number(process.env.PORT || 3000);
const hostname = '0.0.0.0';
const staticRoot = path.join(__dirname, '.next', 'static');

const MIME = {
  '.js': 'application/javascript; charset=UTF-8',
  '.mjs': 'application/javascript; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.json': 'application/json; charset=UTF-8',
  '.map': 'application/json; charset=UTF-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=UTF-8',
};

/** 尝试把 `/_next/static/...` 直接从磁盘返回；返回 false 表示交给 Next。 */
function tryServeStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;

  const prefix = '/_next/static/';
  if (!pathname.startsWith(prefix)) return false;

  let relative;
  try {
    relative = decodeURIComponent(pathname.slice(prefix.length));
  } catch {
    return false; // 非法百分号编码，交给 Next 处理
  }

  const filePath = path.resolve(staticRoot, relative);
  // 防路径穿越：解析后必须仍在 staticRoot 内。
  if (filePath !== staticRoot && !filePath.startsWith(staticRoot + path.sep)) return false;

  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;

  res.setHeader('Content-Type', MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream');
  res.setHeader('Content-Length', String(stat.size));
  // 文件名带内容哈希，可长期强缓存。
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

  if (req.method === 'HEAD') {
    res.statusCode = 200;
    res.end();
    return true;
  }

  fs.createReadStream(filePath).pipe(res);
  return true;
}

const app = next({ dev: false, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  http
    .createServer((req, res) => {
      let pathname = '/';
      try {
        pathname = parseUrl(req.url || '/').pathname || '/';
      } catch {
        pathname = '/';
      }

      if (tryServeStatic(req, res, pathname)) return;

      handle(req, res).catch((error) => {
        console.error('[server] request failed', error);
        if (!res.headersSent) res.statusCode = 500;
        res.end('Internal Server Error');
      });
    })
    .listen(port, hostname, () => {
      console.log(`[server] listening on http://${hostname}:${port}`);
    });
});
