import fs from 'node:fs';
import { log } from '../utils/log.mjs';

// Serves local test media with GET/HEAD/Range support.
export function serveMedia(req, res, urlPath, { localCatalog, serverName }) {
  const track = localCatalog.trackByMediaPath(urlPath);
  if (!track) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('not found');
  }
  const size = fs.statSync(track.file).size;
  const range = req.headers.range;
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', track.mime);
  res.setHeader('ContentFeatures.DLNA.ORG', '*');
  res.setHeader('transferMode.dlna.org', 'Streaming');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Server', serverName);

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }

  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!m) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('bad range');
    }
    let start = m[1] === '' ? NaN : Number(m[1]);
    let end = m[2] === '' ? NaN : Number(m[2]);
    if (Number.isNaN(start)) {
      const suffix = end;
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else if (Number.isNaN(end) || end >= size) {
      end = size - 1;
    }
    if (start < 0 || end < start || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    res.setHeader('Content-Length', end - start + 1);
    res.writeHead(206);
    log(`[MEDIA] 206 ${urlPath} bytes=${start}-${end}/${size} ua=${JSON.stringify(req.headers['user-agent'] || '')}`);
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(track.file, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    return stream.pipe(res);
  }

  res.setHeader('Content-Length', size);
  res.writeHead(200);
  if (req.method === 'HEAD') return res.end();
  log(`[MEDIA] 200 ${urlPath} size=${size} ua=${JSON.stringify(req.headers['user-agent'] || '')}`);
  const stream = fs.createReadStream(track.file);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}
