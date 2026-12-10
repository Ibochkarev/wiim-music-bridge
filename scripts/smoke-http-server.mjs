#!/usr/bin/env node
/**
 * Phase 1 smoke HTTP server for WiiM Open Network Stream / DLNA debugging.
 * - Serves one local audio file with GET/HEAD/Range support.
 * - Logs all requests (method, path, headers, range response).
 *
 * Usage:
 *   node scripts/smoke-http-server.mjs --file ./assets/test.mp3 --port 8787 --host 192.168.1.108
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { randomUUID } from 'node:crypto';

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const host = getArg('--host', '0.0.0.0');
const port = Number(getArg('--port', '8787'));
const fileArg = getArg('--file', '');
const publicBase = getArg('--public-base', '');

const mimeByExt = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
};

function log(...parts) {
  console.log(new Date().toISOString(), ...parts);
}

function notFound(res) {
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('not found');
}

function badRequest(res, msg) {
  res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(msg);
}

function statOrNull(file) {
  try { return fs.statSync(file); } catch { return null; }
}

const file = fileArg ? path.resolve(fileArg) : '';
const st = file ? statOrNull(file) : null;
if (file && (!st || !st.isFile())) {
  console.error('File not found:', file);
  process.exit(1);
}

const ext = file ? path.extname(file).toLowerCase() : '';
const contentType = mimeByExt[ext] || 'application/octet-stream';
const fileName = file ? path.basename(file) : '';
const urlPath = fileName ? `/${encodeURIComponent(fileName)}` : '/test.mp3';

const server = http.createServer((req, res) => {
  const id = randomUUID().slice(0, 8);
  const started = Date.now();
  log(`[${id}] --> ${req.method} ${req.url} from=${req.socket.remoteAddress}`);
  log(`[${id}]     ua=${JSON.stringify(req.headers['user-agent'] || '')} range=${JSON.stringify(req.headers.range || '')}`);

  res.on('finish', () => {
    log(`[${id}] <-- ${res.statusCode} ${req.method} ${req.url} ${Date.now() - started}ms`);
  });

  if (!file) {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('smoke server is running, but no --file was provided\n');
    return;
  }

  const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (reqPath !== '/' && reqPath !== urlPath && reqPath !== '/stream') {
    return notFound(res);
  }

  const size = st.size;
  const range = req.headers.range;
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-WMB-Smoke', '1');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }

  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!m) return badRequest(res, 'invalid range');
    let start = m[1] === '' ? NaN : Number(m[1]);
    let end = m[2] === '' ? NaN : Number(m[2]);
    if (Number.isNaN(start) && Number.isNaN(end)) return badRequest(res, 'invalid range');
    if (Number.isNaN(start)) { // suffix bytes
      const suffix = end;
      if (!Number.isFinite(suffix) || suffix <= 0) return badRequest(res, 'invalid suffix range');
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      if (Number.isNaN(end) || end >= size) end = size - 1;
    }
    if (start < 0 || end < start || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      res.end();
      return;
    }
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    res.setHeader('Content-Length', end - start + 1);
    res.writeHead(206);
    log(`[${id}]     range response ${start}-${end}/${size}`);
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', size);
  res.writeHead(200);
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(file).pipe(res);
});

server.on('error', (err) => {
  console.error('Server error:', err);
  process.exit(1);
});

server.listen(port, host, () => {
  const base = publicBase || `http://${host === '0.0.0.0' ? '<LAN-IP>' : host}:${port}`;
  log(`Smoke HTTP server listening on http://${host}:${port}`);
  if (file) {
    log(`Serving file: ${file}`);
    log(`Size: ${st.size} bytes`);
    log(`MIME: ${contentType}`);
    log(`Local URL:    http://127.0.0.1:${port}${urlPath}`);
    log(`LAN URL:      ${base}${urlPath}`);
    log(`Alias URL:    ${base}/stream`);
    log('');
    log('WiiM Home -> Browse -> Open Network Stream / Play URL: use LAN URL');
  } else {
    log('No file configured. Pass --file /path/to/audio.mp3');
  }
});
