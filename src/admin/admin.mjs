import { getRecentLogs, clearRecentLogs } from '../utils/log.mjs';
import { getRecentStreams } from '../streaming/diagnostics.mjs';

/**
 * Admin/diagnostic HTTP endpoints and admin page.
 * Admin routes are protected by HTTP Basic auth when a password is configured
 * (handled by the HTTP server before dispatch).
 *
 * @param {{ client: any, yandexCatalog: any, zvukClient?: any, config: any, getRuntime?: () => any }} deps
 */
export function createAdmin({ client, yandexCatalog, zvukClient, config, getRuntime }) {
  const startedAt = Date.now();

  /**
   * @param {import('node:http').ServerResponse} res
   * @param {number} status
   * @param {any} data
   */
  function json(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data, null, 2));
  }

  /** @returns {Record<string, any>} */
  function statusPayload() {
    const runtime = getRuntime ? getRuntime() : {};
    return {
      ok: true,
      version: config.version,
      friendlyName: config.friendlyName,
      baseUrl: config.baseUrl,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      node: process.version,
      python: config.pythonBin,
      mediaDir: config.mediaDir,
      language: config.language,
      adminAuth: Boolean(config.adminPassword),
      yandex: client.stats(),
      zvuk: zvukClient ? { ...zvukClient.stats(), account: config.zvukAccountName || 'Zvuk' } : null,
      ssdp: runtime.ssdp || null,
      yandexStreamRefresh: runtime.yandexStreamRefresh || null,
      zvukStreamRefresh: runtime.zvukStreamRefresh || null,
      recentStreams: getRecentStreams().slice(0, 5),
    };
  }

  /**
   * Handles an admin or landing request.
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {URL} url
   * @returns {Promise<boolean>} true when the request was handled
   */
  async function handle(req, res, url) {
    // The Vue SPA is the admin UI; keep old links working.
    if (req.method === 'GET' && url.pathname === '/admin') {
      res.writeHead(302, { Location: '/' });
      res.end();
      return true;
    }

    if (req.method === 'GET' && url.pathname === '/admin/api/status') {
      json(res, 200, statusPayload());
      return true;
    }

    if (req.method === 'GET' && url.pathname === '/admin/api/logs') {
      json(res, 200, { ok: true, logs: getRecentLogs() });
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/admin/api/logs/clear') {
      clearRecentLogs();
      json(res, 200, { ok: true });
      return true;
    }

    if (req.method === 'GET' && url.pathname === '/admin/yandex/resolve') {
      const id = (url.searchParams.get('id') || '').trim();
      if (!/^[A-Za-z0-9:_-]{1,64}$/.test(id)) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('missing or invalid id');
        return true;
      }
      try {
        const info = await client.resolve(id).promise;
        json(res, 200, {
          ok: true,
          id,
          codec: info.codec,
          lossless: info.lossless,
          bitrate_in_kbps: info.bitrate_in_kbps,
          track: info.track,
          stream: `${config.baseUrl}/yandex/stream/${encodeURIComponent(id)}`,
        });
      } catch (e) {
        json(res, 502, { ok: false, id, error: e.message });
      }
      return true;
    }

    if (req.method === 'POST' && (url.pathname === '/admin/yandex/like' || url.pathname === '/admin/yandex/unlike')) {
      const id = (url.searchParams.get('id') || '').trim();
      if (!/^[A-Za-z0-9:_-]{1,64}$/.test(id)) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('missing or invalid id');
        return true;
      }
      try {
        const data = url.pathname.endsWith('/like') ? await client.like(id) : await client.unlike(id);
        json(res, 200, data);
      } catch (e) {
        json(res, 502, { ok: false, id, error: e.message });
      }
      return true;
    }

    if (req.method === 'GET' && url.pathname === '/admin/yandex/search') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 200);
      if (!q) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('missing q');
        return true;
      }
      try {
        const data = await client.search(q, 25);
        if (yandexCatalog) yandexCatalog.setQuery(q);
        json(res, 200, { ok: true, query: q, count: (data.tracks || []).length, tracks: data.tracks || [] });
      } catch (e) {
        json(res, 500, { ok: false, error: e.message });
      }
      return true;
    }

    return false;
  }

  return { handle };
}
