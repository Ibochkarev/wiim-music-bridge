import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHttpServer } from '../../src/http-server.mjs';
import { createLocalCatalog } from '../../src/catalog/local.mjs';
import { createAdmin } from '../../src/admin/admin.mjs';

process.env.WMB_LOG_LEVEL = 'error';

const SOAP_CD = 'urn:schemas-upnp-org:service:ContentDirectory:1';

/** @returns {any} fake provider client */
function fakeClient() {
  let resolves = 0;
  return {
    enabled: true,
    search: async (q) => ({ tracks: [{ id: '1', track_id: '1', title: q, artist: 'A', duration_sec: 60 }], total: 1 }),
    liked: async () => ({ tracks: [{ id: '2', track_id: '2', title: 'Liked', artist: 'B', duration_sec: 30 }], total: 1 }),
    resolve: () => {
      resolves++;
      return {
        promise: Promise.resolve({ direct_url: `https://strm.test.yandex.net/${resolves ? 1 : 1}`, codec: 'mp3', bitrate_in_kbps: 320 }),
        release() {},
      };
    },
    invalidate() {},
    stats: () => ({ enabled: true }),
    shutdown() {},
  };
}

/** @returns {any} fake catalog */
function fakeCatalog() {
  return {
    enabled: true,
    rootTitle: 'Yandex Music',
    metadata: () => null,
    browse: async (objectId) =>
      objectId === 'yandex:root'
        ? { items: ['\n<container id="kid" parentID="yandex:root" restricted="1"><dc:title>Kid</dc:title></container>'], total: 1, alreadyPaged: true }
        : null,
    searchTracks: async (q) => ({
      items: [`\n<item id="ytrack:1" parentID="yandex:search" restricted="1"><dc:title>${q}</dc:title></item>`],
      total: 1,
    }),
    searchByType: async (q, kind, parentID) => ({
      items: [`\n<item id="ytrack:1" parentID="${parentID}" restricted="1"><dc:title>${q} (${kind})</dc:title></item>`],
      total: 1,
      kind,
    }),
  };
}

/**
 * Starts the DLNA server on an ephemeral port.
 * @returns {Promise<{ base: string, server: import('node:http').Server, close: () => Promise<void> }>}
 */
/**
 * @param {{ client?: any, config?: any }} [overrides]
 */
async function startServer(overrides = {}) {
  const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-media-'));
  fs.writeFileSync(path.join(mediaDir, 't.mp3'), Buffer.alloc(100, 1));
  const config = {
    ...(overrides.config || {}),
    version: '0.0.0-test',
    friendlyName: 'WiiM Music Bridge Test',
    baseUrl: '',
    serverName: 'WiiM-Music-Bridge/test UPnP/1.0 DLNADOC/1.50',
    searchCaps: 'dc:title',
    adminUser: 'admin',
    adminPassword: '',
    pythonBin: 'python3',
    mediaDir,
    language: 'en',
  };
  const localCatalog = createLocalCatalog({ mediaDir });
  const client = overrides.client ?? fakeClient();
  const catalog = fakeCatalog();
  const admin = createAdmin({ client, yandexCatalog: catalog, config });
  const server = createHttpServer({
    config: { ...config, get baseUrl() { const a = server.address(); return typeof a === 'object' && a ? `http://127.0.0.1:${a.port}` : ''; } },
    udn: 'uuid:00000000-0000-0000-0000-000000000000',
    localCatalog,
    yandexClient: client,
    catalogs: [['yandex', catalog]],
    registry: { resolveRadio: () => { throw new Error('no radio'); } },
    admin,
    api: { handle: async () => false },
  });
  await new Promise((r) => server.listen({ port: 0, host: '127.0.0.1' }, () => r(undefined)));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    base: `http://127.0.0.1:${port}`,
    server,
    close: () => new Promise((r) => server.close(() => r(undefined))),
  };
}

/**
 * @param {string} base
 * @param {string} action
 * @param {string} body
 */
async function soap(base, action, body) {
  const res = await fetch(`${base}/contentdirectory/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPACTION: `"${SOAP_CD}#${action}"` },
    body:
      `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body>` +
      `<u:${action} xmlns:u="${SOAP_CD}">${body}</u:${action}></s:Body></s:Envelope>`,
  });
  return { status: res.status, text: await res.text() };
}

test('device and service descriptions', async () => {
  const { base, close } = await startServer();
  try {
    const device = await (await fetch(`${base}/device.xml`)).text();
    assert.match(device, /MediaServer:1/);
    assert.match(device, /ContentDirectory:1/);
    const cd = await (await fetch(`${base}/contentdirectory.xml`)).text();
    assert.match(cd, /Browse/);
    const cm = await (await fetch(`${base}/connectionmanager.xml`)).text();
    assert.match(cm, /GetProtocolInfo/);
  } finally {
    await close();
  }
});

test('Browse root and Search pagination', async () => {
  const { base, close } = await startServer();
  try {
    const root = await soap(base, 'Browse', '<ObjectID>0</ObjectID><BrowseFlag>BrowseDirectChildren</BrowseFlag><Filter>*</Filter><StartingIndex>0</StartingIndex><RequestedCount>10</RequestedCount><SortCriteria></SortCriteria>');
    assert.equal(root.status, 200);
    assert.match(root.text, /Yandex Music/);
    assert.match(root.text, /<NumberReturned>1<\/NumberReturned>/);

    const search = await soap(base, 'Search', '<ContainerID>0</ContainerID><SearchCriteria>dc:title contains &quot;Miyagi&quot;</SearchCriteria><Filter>*</Filter><StartingIndex>0</StartingIndex><RequestedCount>1</RequestedCount><SortCriteria></SortCriteria>');
    assert.equal(search.status, 200);
    assert.match(search.text, /ytrack:1/);
    assert.match(search.text, /<TotalMatches>1<\/TotalMatches>/);

    const caps = await soap(base, 'GetSearchCapabilities', '');
    assert.match(caps.text, /<SearchCaps>dc:title<\/SearchCaps>/);
  } finally {
    await close();
  }
});

test('local media: GET, Range and 416', async () => {
  const { base, close } = await startServer();
  try {
    const head = await fetch(`${base}/media/1/t.mp3`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('accept-ranges'), 'bytes');

    const partial = await fetch(`${base}/media/1/t.mp3`, { headers: { Range: 'bytes=10-19' } });
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-range'), 'bytes 10-19/100');
    assert.equal((await partial.arrayBuffer()).byteLength, 10);

    const bad = await fetch(`${base}/media/1/t.mp3`, { headers: { Range: 'bytes=500-' } });
    assert.equal(bad.status, 416);
    assert.equal(bad.headers.get('content-range'), 'bytes */100');
  } finally {
    await close();
  }
});

test('Yandex stream proxy passes status, headers and body', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const resp = new Response(new Uint8Array(10), {
      status: 206,
      headers: { 'content-type': 'audio/mpeg', 'content-length': '10', 'accept-ranges': 'bytes', 'content-range': 'bytes 0-9/10' },
    });
    Object.defineProperty(resp, 'url', { value: String(url) });
    return resp;
  };
  const { base, close } = await startServer();
  try {
    const res = await fetch(`${base}/yandex/stream/1`, { headers: { Range: 'bytes=0-9' } });
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('content-type'), 'audio/mpeg');
    assert.equal(res.headers.get('content-range'), 'bytes 0-9/10');
    assert.equal((await res.arrayBuffer()).byteLength, 10);
  } finally {
    await close();
    globalThis.fetch = originalFetch;
  }
});

test('Yandex stream proxy rejects non-provider track ids', async () => {
  const { base, close } = await startServer();
  try {
    const res = await fetch(`${base}/yandex/stream/${encodeURIComponent('../../etc/passwd')}`);
    assert.equal(res.status, 400);
  } finally {
    await close();
  }
});

test('expired upstream URL is refreshed once on 401', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;
  let invalidated = 0;
  let resolveCount = 0;
  const client = {
    ...fakeClient(),
    resolve: () => {
      resolveCount++;
      return {
        promise: Promise.resolve({ direct_url: `https://strm.test.yandex.net/${resolveCount}`, codec: 'mp3', bitrate_in_kbps: 320 }),
        release() {},
      };
    },
    invalidate: () => {
      invalidated++;
    },
  };
  globalThis.fetch = async (url, options) => {
    // Only the upstream CDN is stubbed; the test client's own fetch stays real.
    if (!String(url).includes('strm.test.yandex.net')) return originalFetch(url, options);
    fetchCount++;
    const resp =
      fetchCount === 1
        ? new Response('denied', { status: 401 })
        : new Response(new Uint8Array(5), { status: 206, headers: { 'content-type': 'audio/mpeg', 'content-range': 'bytes 0-4/5' } });
    Object.defineProperty(resp, 'url', { value: String(url) });
    return resp;
  };
  const { base, close } = await startServer({ client });
  try {
    const res = await fetch(`${base}/yandex/stream/1`, { headers: { Range: 'bytes=0-4' } });
    assert.equal(res.status, 206);
    assert.equal(fetchCount, 2);
    assert.equal(invalidated, 1);
    assert.equal(resolveCount, 2);
  } finally {
    await close();
    globalThis.fetch = originalFetch;
  }
});

test('web paths redirect to HTTPS when TLS is enabled, DLNA does not', async () => {
  const { base, close } = await startServer({ config: { tlsEnabled: true, webPort: 8443, host: '192.0.2.10' } });
  try {
    const page = await fetch(`${base}/`, { redirect: 'manual' });
    assert.equal(page.status, 302);
    assert.equal(page.headers.get('location'), 'https://192.0.2.10:8443/');

    const api = await fetch(`${base}/api/playback/state`, { redirect: 'manual' });
    assert.equal(api.status, 302);

    // DLNA endpoints must never be redirected to HTTPS (WiiM renderer).
    const device = await fetch(`${base}/device.xml`, { redirect: 'manual' });
    assert.equal(device.status, 200);
  } finally {
    await close();
  }
});

test('Search detects the requested media class', async () => {
  const { base, close } = await startServer();
  try {
    const res = await soap(
      base,
      'Search',
      '<ContainerID>0</ContainerID><SearchCriteria>upnp:class derivedfrom &quot;object.container.album.musicAlbum&quot; and dc:title contains &quot;Miyagi&quot;</SearchCriteria><Filter>*</Filter><StartingIndex>0</StartingIndex><RequestedCount>10</RequestedCount><SortCriteria></SortCriteria>'
    );
    assert.equal(res.status, 200);
    assert.match(res.text, /<NumberReturned>1<\/NumberReturned>/);
    assert.match(res.text, /Miyagi \(album\)/);
  } finally {
    await close();
  }
});

test('csrf token endpoint issues a token and mutations require it', async () => {
  const { base, close } = await startServer();
  try {
    const tokenRes = await fetch(`${base}/api/csrf-token`);
    assert.equal(tokenRes.status, 200);
    const { token } = await tokenRes.json();
    assert.equal(typeof token, 'string');
    assert.ok(token.length >= 32);

    // Mutation without the token is rejected before reaching the handler.
    const noToken = await fetch(`${base}/admin/api/logs/clear`, { method: 'POST' });
    assert.equal(noToken.status, 403);

    const wrongToken = await fetch(`${base}/admin/api/logs/clear`, {
      method: 'POST',
      headers: { 'x-csrf-token': 'wrong-token' },
    });
    assert.equal(wrongToken.status, 403);

    const withToken = await fetch(`${base}/admin/api/logs/clear`, {
      method: 'POST',
      headers: { 'x-csrf-token': token },
    });
    assert.equal(withToken.status, 200);
  } finally {
    await close();
  }
});

test('unknown Host is rejected (DNS-rebinding defense), configured hosts pass', async () => {
  const http = await import('node:http');
  const { base, close } = await startServer({ config: { allowedHosts: ['bridge.test'] } });
  const port = Number(new URL(base).port);
  const getWithHost = (host) =>
    new Promise((resolve, reject) => {
      const req = http.get({ host: '127.0.0.1', port, path: '/admin/api/logs', headers: { Host: host } }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
    });
  try {
    assert.equal(await getWithHost('evil.example.com'), 403);
    assert.equal(await getWithHost('bridge.test'), 200);
    assert.equal(await getWithHost(`127.0.0.1:${port}`), 200);
    // DLNA descriptions stay reachable regardless of Host (renderer uses the IP).
    const dlna = await fetch(`${base}/device.xml`, { headers: {} });
    assert.equal(dlna.status, 200);
  } finally {
    await close();
  }
});

test('rate limits protected endpoints but not DLNA', async () => {
  const { base, close } = await startServer({ config: { rateLimitPerMin: 3 } });
  try {
    for (let i = 0; i < 3; i++) {
      assert.equal((await fetch(`${base}/admin/api/logs`)).status, 200, `request ${i}`);
    }
    const limited = await fetch(`${base}/admin/api/logs`);
    assert.equal(limited.status, 429);
    assert.ok(limited.headers.get('retry-after'));
    // DLNA endpoints are public and must never be rate limited.
    assert.equal((await fetch(`${base}/device.xml`)).status, 200);
  } finally {
    await close();
  }
});
