import fs from 'node:fs';
import { log } from '../utils/log.mjs';
import { parseByteRange } from './range.mjs';

// Serves local test media with GET/HEAD/Range support.
/**
 * Serves local media with GET/HEAD/Range support.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} urlPath
 * @param {{ localCatalog: any, serverName: string }} deps
 */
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

  const parsed = parseByteRange(range, size);
  if (parsed) {
    if ('malformed' in parsed) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('bad range');
    }
    if ('unsatisfiable' in parsed) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    const { start, end } = parsed;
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
