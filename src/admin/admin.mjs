import { xmlEscape } from '../dlna/didl.mjs';
import { getRecentLogs, clearRecentLogs } from '../utils/log.mjs';
import { getRecentStreams } from '../streaming/diagnostics.mjs';

/**
 * Admin/diagnostic HTTP endpoints, admin page and landing page.
 * Admin routes are protected by HTTP Basic auth when a password is configured
 * (handled by the HTTP server before dispatch).
 *
 * @param {{ client: any, yandexCatalog: any, localCatalog: any, config: any, getRuntime?: () => any }} deps
 */
export function createAdmin({ client, yandexCatalog, localCatalog, config, getRuntime }) {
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
      ssdp: runtime.ssdp || null,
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
    if (req.method === 'GET' && url.pathname === '/admin') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(adminPageHtml(config));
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

    if (req.method === 'GET' && url.pathname === '/') {
      const tracks = localCatalog.list();
      const html =
        `<!doctype html><meta charset=utf-8><title>${xmlEscape(config.friendlyName)}</title>` +
        `<body style="font-family:system-ui;padding:24px;max-width:900px">` +
        `<h1>${xmlEscape(config.friendlyName)}</h1>` +
        `<p>Version ${xmlEscape(config.version)}. UPnP/DLNA MediaServer for WiiM devices.</p>` +
        `<p><a href="/admin">Admin &amp; diagnostics</a> &middot; <a href="/device.xml">device.xml</a></p>` +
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

/**
 * Admin page: dashboard, Yandex search with like buttons, live logs.
 * Authentication is enforced by the HTTP server when configured.
 * @param {any} config
 * @returns {string}
 */
function adminPageHtml(config) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${xmlEscape(config.friendlyName)}</title>
<style>
 body{font-family:system-ui;margin:0 auto;padding:20px;max-width:860px;line-height:1.4;color:#111}
 h1{font-size:22px;margin:0 0 4px} h2{font-size:15px;margin:22px 0 6px;text-transform:uppercase;letter-spacing:.04em;color:#555}
 input{padding:8px;width:62%;box-sizing:border-box} button{padding:8px 10px;margin-left:6px}
 pre{background:#f6f6f6;border:1px solid #e2e2e2;border-radius:8px;padding:10px;overflow:auto;max-height:260px;font-size:12px}
 li{margin:8px 0} .muted{color:#666;font-size:13px} .like{background:none;border:1px solid #ccc;border-radius:6px;cursor:pointer}
</style></head><body>
<h1>${xmlEscape(config.friendlyName)}</h1>
<p class="muted">Version ${xmlEscape(config.version)} &middot; ${xmlEscape(config.baseUrl)} &middot; <a href="/device.xml">device.xml</a></p>

<h2>Status</h2>
<pre id="status">loading...</pre>

<h2>Yandex Music search</h2>
<form id="f"><input id="q" placeholder="Search Yandex Music (e.g. Miyagi)"><button>Search</button></form>
<p id="hint" class="muted">Results also become the DLNA folder: Yandex Music &rarr; Search: &lt;query&gt; (re-enter the folder in WiiM Home to refresh).</p>
<ul id="list"></ul>

<h2>Logs <button id="clear" style="margin-left:10px">Clear</button></h2>
<pre id="logs">loading...</pre>

<script>
function refreshStatus() {
  fetch('/admin/api/status').then(function (r) { return r.json(); }).then(function (d) {
    document.getElementById('status').textContent = JSON.stringify(d, null, 2);
  }).catch(function (e) { document.getElementById('status').textContent = 'error: ' + e.message; });
}
function refreshLogs() {
  fetch('/admin/api/logs').then(function (r) { return r.json(); }).then(function (d) {
    document.getElementById('logs').textContent = (d.logs || []).map(function (l) {
      return l.at + ' ' + l.level.toUpperCase() + ' ' + l.message;
    }).join('\\n');
  }).catch(function (e) { document.getElementById('logs').textContent = 'error: ' + e.message; });
}
document.getElementById('clear').addEventListener('click', function () {
  fetch('/admin/api/logs/clear', { method: 'POST' }).then(refreshLogs);
});
document.getElementById('f').addEventListener('submit', async function (e) {
  e.preventDefault();
  var q = document.getElementById('q').value.trim();
  if (!q) return;
  var hint = document.getElementById('hint');
  hint.textContent = 'Searching...';
  try {
    var r = await fetch('/admin/yandex/search?q=' + encodeURIComponent(q));
    var d = await r.json();
    if (!d.ok) throw new Error(d.error || 'search failed');
    var list = document.getElementById('list');
    list.innerHTML = '';
    (d.tracks || []).forEach(function (t) {
      var li = document.createElement('li');
      var label = document.createElement('span');
      label.textContent = (t.artist || '?') + ' - ' + (t.title || '?');
      var b = document.createElement('button');
      b.className = 'like';
      b.textContent = '\\u2661 Like';
      b.addEventListener('click', async function () {
        b.disabled = true;
        try {
          var lr = await fetch('/admin/yandex/like?id=' + encodeURIComponent(t.id), { method: 'POST' });
          var lj = await lr.json();
          b.textContent = lj.ok ? '\\u2665 Liked' : '\\u2661 Like';
        } catch (err) { b.textContent = '\\u2661 Like'; }
        b.disabled = false;
      });
      li.appendChild(label);
      li.appendChild(b);
      list.appendChild(li);
    });
    hint.textContent = 'Found ' + d.count + '. In WiiM Home open: Yandex Music \\u2192 Search: ' + q;
  } catch (err) {
    hint.textContent = 'Error: ' + err.message;
  }
});
refreshStatus();
refreshLogs();
setInterval(refreshStatus, 5000);
setInterval(refreshLogs, 3000);
</script>
</body></html>`;
}
