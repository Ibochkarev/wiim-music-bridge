import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

/**
 * Serves the built Vue SPA from disk with an index.html fallback for client
 * routes. API/DLNA routes must be handled before this. With `enabled: false`
 * the handler answers 404 (headless mode: DLNA + APIs only).
 *
 * @param {{ root: string, log?: Function, enabled?: boolean }} deps
 */
export function createStaticHandler({ root, log, enabled = true }) {
  const indexFile = path.join(root, 'index.html');

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {URL} url
   * @returns {boolean} true when a response was sent
   */
  function handle(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    if (!enabled) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Web UI is disabled (headless mode). DLNA and APIs are available.');
      return true;
    }
    if (!fs.existsSync(indexFile)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><meta charset="utf-8"><title>WiiM Music Bridge</title>' +
          '<body style="font-family:system-ui;padding:24px"><h1>WiiM Music Bridge</h1>' +
          '<p>Admin UI is not built yet. Run:</p><pre>npm --prefix frontend ci\nnpm --prefix frontend run build</pre>' +
          '<p>DLNA server and APIs are running normally.</p></body>'
      );
      return true;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400);
      res.end('bad path');
      return true;
    }
    // Client-side routes have no file extension: always serve the SPA shell.
    if (pathname === '/' || !path.extname(pathname)) pathname = '/index.html';

    const filePath = path.normalize(path.join(root, pathname));
    if (!filePath.startsWith(root + path.sep) && filePath !== indexFile) {
      res.writeHead(403);
      res.end('forbidden');
      return true;
    }
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      return false;
    }
    if (!stat.isFile()) return false;

    const ext = path.extname(filePath).toLowerCase();
    const isIndex = filePath === indexFile;
    /** @type {Record<string, string|number>} */
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      // Hashed build assets are immutable; the shell must always revalidate.
      'Cache-Control': isIndex ? 'no-cache' : 'public, max-age=31536000, immutable',
    };
    if (isIndex) {
      // The SPA is a same-origin app: no inline scripts, no framing, no media
      // element (audio never plays in the browser).
      headers['X-Frame-Options'] = 'DENY';
      headers['Content-Security-Policy'] = [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: https:",
        "connect-src 'self'",
        "media-src 'none'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; ');
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    fs.createReadStream(filePath).on('error', () => res.destroy()).pipe(res);
    return true;
  }

  return { handle, root };
}
