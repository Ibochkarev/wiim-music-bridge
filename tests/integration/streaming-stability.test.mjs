import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHttpServer } from '../../src/http-server.mjs';
import { createLocalCatalog } from '../../src/catalog/local.mjs';
import { createAdmin } from '../../src/admin/admin.mjs';

// Stress the stream proxy with a stubbed Yandex CDN: no real API calls.
process.env.WMB_LOG_LEVEL = 'error';

const FILE_SIZE = 4096;

/** @returns {any} provider client returning one stable stream */
function fakeClient() {
  return {
    enabled: true,
    search: async () => ({ tracks: [], total: 0 }),
    liked: async () => ({ tracks: [], total: 0 }),
    resolve: () => ({
      promise: Promise.resolve({ direct_url: 'https://strm.test.yandex.net/stress', codec: 'mp3', bitrate_in_kbps: 320 }),
      release() {},
    }),
    invalidate() {},
    stats: () => ({}),
    shutdown() {},
  };
}

/**
 * Starts the bridge on an ephemeral port with a stubbed upstream CDN.
 * @returns {Promise<{ base: string, close: () => Promise<void>, restore: () => void }>}
 */
async function startServer() {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (!String(url).includes('strm.test.yandex.net')) return originalFetch(url, options);
    const range = String(options?.headers?.Range || '');
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    let start = 0;
    let end = FILE_SIZE - 1;
    if (m && m[1] !== '') start = Number(m[1]);
    if (m && m[2] !== '') end = Math.min(Number(m[2]), FILE_SIZE - 1);
    const body = Buffer.alloc(end - start + 1, 7);
    const response = new Response(body, {
      status: 206,
      headers: {
        'content-type': 'audio/mpeg',
        'content-length': String(body.length),
        'content-range': `bytes ${start}-${end}/${FILE_SIZE}`,
        'accept-ranges': 'bytes',
      },
    });
    // The proxy validates the final URL against the upstream allowlist.
    Object.defineProperty(response, 'url', { value: String(url) });
    return response;
  };

  const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-stress-'));
  const config = {
    version: 'test',
    friendlyName: 'Stress',
    serverName: 'Stress/1.0',
    searchCaps: '',
    adminUser: 'admin',
    adminPassword: '',
    pythonBin: 'python3',
    mediaDir,
    language: 'en',
    tlsEnabled: false,
  };
  const localCatalog = createLocalCatalog({ mediaDir });
  const client = fakeClient();
  const catalog = {
    enabled: true,
    rootTitle: 'Yandex Music',
    metadata: () => null,
    browse: async () => null,
    searchTracks: async () => ({ items: [], total: 0 }),
  };
  let server;
  const admin = createAdmin({ client, yandexCatalog: catalog, config });
  server = createHttpServer({
    config: {
      ...config,
      get baseUrl() {
        const a = server.address();
        return typeof a === 'object' && a ? `http://127.0.0.1:${a.port}` : '';
      },
    },
    udn: 'uuid:stress',
    localCatalog,
    yandexClient: client,
    catalogs: [['yandex', catalog]],
    registry: { resolveRadio: () => { throw new Error('no radio'); } },
    admin,
    api: { handle: async () => false },
  });
  await new Promise((r) => server.listen({ port: 0, host: '127.0.0.1' }, () => r(undefined)));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise((r) => server.close(() => r(undefined))),
    restore: () => {
      globalThis.fetch = originalFetch;
    },
  };
}

test('100 sequential range requests stay healthy', async () => {
  const { base, close, restore } = await startServer();
  try {
    for (let i = 0; i < 100; i++) {
      const res = await fetch(`${base}/yandex/stream/1`, { headers: { Range: 'bytes=0-99' } });
      assert.equal(res.status, 206, `request ${i}`);
      assert.equal((await res.arrayBuffer()).byteLength, 100);
    }
  } finally {
    await close();
    restore();
  }
});

test('10 concurrent requests for the same track', async () => {
  const { base, close, restore } = await startServer();
  try {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => fetch(`${base}/yandex/stream/1`, { headers: { Range: 'bytes=100-199' } }))
    );
    for (const res of results) {
      assert.equal(res.status, 206);
      assert.equal((await res.arrayBuffer()).byteLength, 100);
    }
  } finally {
    await close();
    restore();
  }
});

test('aborted client requests do not accumulate close listeners', async () => {
  const { base, close, restore } = await startServer();
  const warnings = [];
  const onWarning = (w) => warnings.push(w.name);
  process.on('warning', onWarning);
  try {
    for (let i = 0; i < 30; i++) {
      const controller = new AbortController();
      const request = fetch(`${base}/yandex/stream/1`, { signal: controller.signal });
      controller.abort();
      await request.catch(() => undefined);
    }
    await new Promise((r) => setTimeout(r, 50));
    assert.ok(!warnings.includes('MaxListenersExceededWarning'), `warnings: ${warnings.join(',')}`);
  } finally {
    process.off('warning', onWarning);
    await close();
    restore();
  }
});
