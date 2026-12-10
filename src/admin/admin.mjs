import { xmlEscape } from '../dlna/didl.mjs';

// Admin/diagnostic HTTP endpoints. These are LAN-only for now; authentication
// is part of the security phase before 1.0.
/**
 * Admin/diagnostic HTTP endpoints and landing page.
 * @param {{ client: any, yandexCatalog: any, localCatalog: any, config: any }} deps
 */
export function createAdmin({ client, yandexCatalog, localCatalog, config }) {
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
      if (!/^[A-Za-z0-9:_-]{1,64}$/.test(id)) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('missing or invalid id');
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

    if (req.method === 'POST' && (url.pathname === '/admin/yandex/like' || url.pathname === '/admin/yandex/unlike')) {
      const id = (url.searchParams.get('id') || '').trim();
      if (!/^[A-Za-z0-9:_-]{1,64}$/.test(id)) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('missing or invalid id');
        return true;
      }
      try {
        const data = url.pathname.endsWith('/like') ? await client.like(id) : await client.unlike(id);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(data, null, 2));
      } catch (e) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, id, error: e.message }));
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
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, query: q, count: (data.tracks || []).length, tracks: data.tracks || [] }, null, 2));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
      return true;
    }

    if (req.method === 'GET' && url.pathname === '/admin') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(adminPageHtml(config));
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

/**
 * Minimal admin page: search Yandex Music, like/unlike results, see the
 * query that the "Search: <query>" DLNA container will expose.
 * Authentication is added in the security phase.
 * @param {any} config
 * @returns {string}
 */
function adminPageHtml(config) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${xmlEscape(config.friendlyName)}</title>
<style>
 body{font-family:system-ui;margin:0 auto;padding:20px;max-width:760px;line-height:1.4}
 h1{font-size:20px;margin:0 0 4px} input{padding:8px;width:62%;box-sizing:border-box}
 button{padding:8px 10px;margin-left:6px} li{margin:8px 0} .muted{color:#666;font-size:13px}
 .like{background:none;border:1px solid #ccc;border-radius:6px;cursor:pointer}
</style></head><body>
<h1>${xmlEscape(config.friendlyName)}</h1>
<p class="muted">Version ${xmlEscape(config.version)} &middot; ${xmlEscape(config.baseUrl)} &middot; <a href="/device.xml">device.xml</a></p>
<form id="f"><input id="q" placeholder="Search Yandex Music (e.g. Miyagi)" autofocus><button>Search</button></form>
<p id="hint" class="muted">After searching, open in WiiM Home: Home Music Share &rarr; WiiM Music Bridge &rarr; Yandex Music &rarr; Search: &lt;query&gt;.</p>
<ul id="list"></ul>
<script>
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
      b.textContent = '\u2661 Like';
      b.addEventListener('click', async function () {
        b.disabled = true;
        try {
          var lr = await fetch('/admin/yandex/like?id=' + encodeURIComponent(t.id), { method: 'POST' });
          var lj = await lr.json();
          b.textContent = lj.ok ? '\u2665 Liked' : '\u2661 Like';
        } catch (err) { b.textContent = '\u2661 Like'; }
        b.disabled = false;
      });
      li.appendChild(label);
      li.appendChild(b);
      list.appendChild(li);
    });
    hint.textContent = 'Found ' + d.count + '. In WiiM Home open: Yandex Music \u2192 Search: ' + q + ' (go back and re-enter the folder to refresh).';
  } catch (err) {
    hint.textContent = 'Error: ' + err.message;
  }
});
</script>
</body></html>`;
}
