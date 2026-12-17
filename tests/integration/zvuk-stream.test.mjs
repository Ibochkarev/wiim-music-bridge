import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHttpServer } from '../../src/http-server.mjs';
import { createLocalCatalog } from '../../src/catalog/local.mjs';
import { createAdmin } from '../../src/admin/admin.mjs';

// Zvuk stream proxy against a stubbed CDN: no real API calls.
process.env.WMB_LOG_LEVEL = 'error';

const FILE_SIZE = 4096;

/**
 * @param {{ refresh?: boolean, evil?: boolean }} [options]
 */
function fakeZvukClient({ refresh = false, evil = false } = {}) {
  let calls = 0;
  return {
    enabled: true,
    search: async () => ({ tracks: [], total: 0 }),
    liked: async () => ({ tracks: [], total: 0 }),
    resolve() {
      calls++;
      const url = evil ? 'https://evil.example/track' : refresh && calls === 1 ? 'https://cdn.zvuk.com/expired' : 'https://cdn.zvuk.com/ok';
      return {
        promise: Promise.resolve({ direct_url: url, codec: 'mp3', bitrate_in_kbps: 320 }),
        release() {},
      };
    },
    invalidate() {},
    stats: () => ({}),
    shutdown() {},
    get calls() {
      return calls;
    },
  };
}

async function startServer({ client, stub }) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = stub(originalFetch);
  const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-zvuk-'));
  const config = {
    version: 'test',
    friendlyName: 'Zvuk',
    serverName: 'Zvuk/1.0',
    searchCaps: '',
    adminUser: 'admin',
    adminPassword: '',
    mediaDir,
    language: 'en',
    tlsEnabled: false,
  };
  const localCatalog = createLocalCatalog({ mediaDir });
  const catalog = {
    enabled: true,
    rootTitle: 'Zvuk',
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
    udn: 'uuid:zvuk',
    localCatalog,
    yandexClient: client,
    zvukClient: client,
    catalogs: [['zvuk', catalog]],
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

/** Stub the Zvuk CDN with Range support. */
function cdnStub(originalFetch) {
  return async (url, options) => {
    const target = String(url);
    if (!target.includes('cdn.zvuk.com') && !target.includes('evil.example')) return originalFetch(url, options);
    if (target.includes('/expired')) {
      const r = new Response('', { status: 401 });
      Object.defineProperty(r, 'url', { value: target });
      return r;
    }
    const range = String(options?.headers?.Range || '');
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    let start = 0;
    let end = FILE_SIZE - 1;
    if (m && m[1] !== '') start = Number(m[1]);
    if (m && m[2] !== '') end = Math.min(Number(m[2]), FILE_SIZE - 1);
    const body = Buffer.alloc(end - start + 1, 7);
    const response = new Response(options?.method === 'HEAD' ? null : body, {
      status: 206,
      headers: {
        'content-type': 'audio/mpeg',
        'content-length': String(body.length),
        'content-range': `bytes ${start}-${end}/${FILE_SIZE}`,
        'accept-ranges': 'bytes',
      },
    });
    Object.defineProperty(response, 'url', { value: target });
    return response;
  };
}

test('zvuk stream proxy passes Range and HEAD through', async () => {
  const client = fakeZvukClient();
  const { base, close, restore } = await startServer({ client, stub: cdnStub });
  try {
    const range = await fetch(`${base}/zvuk/stream/123`, { headers: { Range: 'bytes=100-199' } });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get('content-range'), `bytes 100-199/${FILE_SIZE}`);
    assert.equal((await range.arrayBuffer()).byteLength, 100);

    const head = await fetch(`${base}/zvuk/stream/123`, { method: 'HEAD' });
    assert.equal(head.status, 206);
    assert.equal(head.headers.get('accept-ranges'), 'bytes');
    assert.equal(await head.text(), '');
  } finally {
    await close();
    restore();
  }
});

test('zvuk stream proxy refreshes an expired signed URL once', async () => {
  const client = fakeZvukClient({ refresh: true });
  const { base, close, restore } = await startServer({ client, stub: cdnStub });
  try {
    const res = await fetch(`${base}/zvuk/stream/9`, { headers: { Range: 'bytes=0-9' } });
    assert.equal(res.status, 206);
    assert.equal((await res.arrayBuffer()).byteLength, 10);
    assert.equal(client.calls, 2);
  } finally {
    await close();
    restore();
  }
});

test('zvuk stream proxy rejects an upstream host outside the allowlist', async () => {
  const client = fakeZvukClient({ evil: true });
  const { base, close, restore } = await startServer({ client, stub: cdnStub });
  try {
    const res = await fetch(`${base}/zvuk/stream/1`);
    assert.equal(res.status, 502);
    assert.match(await res.text(), /upstream not allowed/);
  } finally {
    await close();
    restore();
  }
});

test('an aborted zvuk request does not break the next one', async () => {
  const client = fakeZvukClient();
  const { base, close, restore } = await startServer({ client, stub: cdnStub });
  try {
    const controller = new AbortController();
    const request = fetch(`${base}/zvuk/stream/1`, { signal: controller.signal });
    controller.abort();
    await request.catch(() => undefined);
    await new Promise((r) => setTimeout(r, 50));
    const res = await fetch(`${base}/zvuk/stream/1`, { headers: { Range: 'bytes=0-9' } });
    assert.equal(res.status, 206);
    assert.equal((await res.arrayBuffer()).byteLength, 10);
  } finally {
    await close();
    restore();
  }
});
