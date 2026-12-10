import { log, warn } from '../utils/log.mjs';

// Proxies the resolved Yandex Music stream to the renderer without transcoding.
// Range/HEAD are forwarded upstream; the upstream connection is aborted when
// the renderer disconnects (skip/stop).
export async function serveYandexStream(req, res, urlPath, { client, serverName }) {
  const m = /^\/yandex\/stream\/([^/?#]+?)(?:\.(?:mp3|flac|m4a|aac))?$/i.exec(urlPath);
  if (!m) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('not found');
  }
  const trackId = decodeURIComponent(m[1]);
  log(`[YAX] ${req.method} track=${trackId} range=${JSON.stringify(req.headers.range || '')} ua=${JSON.stringify(req.headers['user-agent'] || '')}`);

  const { promise: resolvePromise, release } = client.resolve(trackId);
  res.on('close', release);

  try {
    const info = await resolvePromise;
    release();
    const directUrl = info.direct_url;
    if (!directUrl) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('no direct url');
    }
    const u = new URL(directUrl);
    log(`[YAX] resolved track=${trackId} codec=${info.codec || '?'} bitrate=${info.bitrate_in_kbps || '?'} host=${u.host}`);

    const headers = {};
    if (req.headers.range) headers['Range'] = req.headers.range;
    if (req.headers['user-agent']) headers['User-Agent'] = req.headers['user-agent'];

    // Timeout so a dead upstream cannot hold the request forever.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let upstream;
    try {
      upstream = await fetch(directUrl, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers,
        redirect: 'follow',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    const hop = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag'];
    for (const h of hop) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    if (!res.getHeader('Accept-Ranges')) res.setHeader('Accept-Ranges', 'bytes');
    {
      const ct = String(res.getHeader('Content-Type') || '').toLowerCase();
      const codec = (info.codec || '').toLowerCase();
      const mapped = codec.startsWith('flac')
        ? codec.includes('mp4')
          ? 'audio/mp4'
          : 'audio/flac'
        : codec === 'mp3'
          ? 'audio/mpeg'
          : codec.startsWith('aac')
            ? 'audio/aac'
            : '';
      if (mapped && (!ct || ct.includes('octet-stream'))) res.setHeader('Content-Type', mapped);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('ContentFeatures.DLNA.ORG', '*');
    res.setHeader('transferMode.dlna.org', 'Streaming');
    res.setHeader('Server', serverName);
    res.writeHead(upstream.status);

    if (req.method === 'HEAD' || !upstream.body) return res.end();

    const reader = upstream.body.getReader();
    let aborted = false;
    res.on('close', () => {
      aborted = true;
      try {
        reader.cancel();
      } catch {}
    });
    try {
      while (!aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.write(Buffer.from(value))) {
          // Wait for drain, but do not hang if the connection closes first.
          await new Promise((r) => {
            res.once('drain', r);
            res.once('close', r);
          });
        }
      }
    } finally {
      if (!aborted) res.end();
    }
  } catch (e) {
    warn('Yandex stream error', e.message);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('stream resolve/proxy error');
    } else {
      try {
        res.destroy();
      } catch {}
    }
  }
}
