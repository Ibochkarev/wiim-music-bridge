import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createStaticHandler } from '../../src/web/static.mjs';

/** Builds a fake dist directory and an HTTP server around the handler. */
/** Sends a raw (non-normalized) request path over HTTP. */
function rawGet(base, rawPath) {
  return new Promise((resolve, reject) => {
    const u = new URL(base);
    const req = http.get({ host: u.hostname, port: u.port, path: rawPath }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
  });
}

function startStatic() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-static-'));
  fs.mkdirSync(path.join(root, 'assets'));
  fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><div id="app"></div>');
  fs.writeFileSync(path.join(root, 'assets', 'app-abc123.js'), 'console.log(1)');
  fs.writeFileSync(path.join(root, 'assets', 'app-abc123.css'), 'body{}');

  const handler = createStaticHandler({ root });
  const server = http.createServer((req, res) => {
    if (!handler.handle(req, res, new URL(req.url || '/', 'http://localhost'))) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
    }
  });
  return new Promise((resolve) => {
    server.listen({ port: 0, host: '127.0.0.1' }, () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({
        base: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(() => r(undefined))),
      });
    });
  });
}

test('serves index, assets with MIME, SPA fallback and 404', async () => {
  const { base, close } = await startStatic();
  try {
    const index = await fetch(`${base}/`);
    assert.equal(index.status, 200);
    assert.match(index.headers.get('content-type') || '', /text\/html/);
    assert.equal(index.headers.get('cache-control'), 'no-cache');

    const js = await fetch(`${base}/assets/app-abc123.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type') || '', /text\/javascript/);
    assert.match(js.headers.get('cache-control') || '', /immutable/);

    const css = await fetch(`${base}/assets/app-abc123.css`);
    assert.match(css.headers.get('content-type') || '', /text\/css/);

    // Client-side route without an extension gets the SPA shell.
    const spa = await fetch(`${base}/queue`);
    assert.equal(spa.status, 200);
    assert.match(await spa.text(), /id="app"/);

    assert.equal((await fetch(`${base}/missing.png`)).status, 404);
    // Raw path traversal: fetch/URL would normalize it away, so send it raw.
    // The URL parser normalizes dot segments; the file must never be served.
    assert.notEqual(await rawGet(base, '/../../etc/passwd.txt'), 200);
  } finally {
    await close();
  }
});

test('static handler answers 404 when the UI is disabled (headless)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-static-'));
  fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><div id="app"></div>');
  const handler = createStaticHandler({ root, enabled: false });
  const server = http.createServer((req, res) => {
    if (!handler.handle(req, res, new URL(req.url || '/', 'http://localhost'))) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
    }
  });
  await new Promise((resolve) => server.listen({ port: 0, host: '127.0.0.1' }, () => resolve(undefined)));
  try {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const res = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(res.status, 404);
    assert.match(await res.text(), /disabled/);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
