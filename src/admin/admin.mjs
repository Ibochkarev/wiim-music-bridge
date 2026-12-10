import { xmlEscape } from '../dlna/didl.mjs';

// Admin/diagnostic HTTP endpoints. These are LAN-only for now; authentication
// is part of the security phase before 1.0.
/**
 * Admin/diagnostic HTTP endpoints and landing page.
 * @param {{ client: any, localCatalog: any, config: any }} deps
 */
export function createAdmin({ client, localCatalog, config }) {
  /**
 * Handles an admin/diagnostic request.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {URL} url
 * @returns {Promise<boolean>} true when the request was handled
 */
async function handle(req, res, url) {
    if (req.method === 'GET' && url.pathname === '/admin/yandex/resolve') {
      const id = (url.searchParams.get('id') || '').trim();
      if (!id) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('missing id');
        return true;
      }
      try {
        const info = await client.resolve(id).promise;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify(
            {
              ok: true,
              id,
              codec: info.codec,
              lossless: info.lossless,
              bitrate_in_kbps: info.bitrate_in_kbps,
              track: info.track,
              stream: `${config.baseUrl}/yandex/stream/${encodeURIComponent(id)}`,
            },
            null,
            2
          )
        );
      } catch (e) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, id, error: e.message }));
      }
      return true;
    }

    if (req.method === 'GET' && url.pathname === '/admin/yandex/search') {
      const q = (url.searchParams.get('q') || '').trim();
      if (!q) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('missing q');
        return true;
      }
      try {
        const data = await client.search(q, 25);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, query: q, count: (data.tracks || []).length, tracks: data.tracks || [] }, null, 2));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
      return true;
    }

    if (req.method === 'GET' && url.pathname === '/') {
      const tracks = localCatalog.list();
      const html =
        `<!doctype html><meta charset=utf-8><title>${xmlEscape(config.friendlyName)}</title>` +
        `<body style="font-family:system-ui;padding:24px;max-width:900px">` +
        `<h1>${xmlEscape(config.friendlyName)}</h1>` +
        `<p>Version ${xmlEscape(config.version)}. UPnP/DLNA MediaServer for WiiM devices.</p>` +
        `<p>Device description: <a href="/device.xml">/device.xml</a></p>` +
        `<p>Diagnostics: <a href="/admin/yandex/search?q=Miyagi">/admin/yandex/search?q=...</a> | <a href="/admin/yandex/resolve?id=158480148">/admin/yandex/resolve?id=...</a></p>` +
        `<h2>Local test tracks (${tracks.length})</h2><ul>` +
        tracks.map((t) => `<li><a href="${t.urlPath}">${xmlEscape(t.title)}</a> <small>${xmlEscape(t.mime)} ${t.size} bytes</small></li>`).join('') +
        `</ul></body>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return true;
    }

    return false;
  }

  return { handle };
}
