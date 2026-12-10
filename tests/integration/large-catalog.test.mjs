import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHttpServer } from '../../src/http-server.mjs';
import { createLocalCatalog } from '../../src/catalog/local.mjs';
import { createAdmin } from '../../src/admin/admin.mjs';

// Large synthetic catalogs: verifies pagination and DIDL generation at scale
// without touching the real Yandex API.
process.env.WMB_LOG_LEVEL = 'error';

const BIG = 10_000;
const SOAP_CD = 'urn:schemas-upnp-org:service:ContentDirectory:1';

/** Catalog that returns 10k items in one page so the generic slicer is exercised. */
function bigCatalog() {
  const items = Array.from(
    { length: BIG },
    (_, i) => `\n<item id="t${i}" parentID="yandex:root" restricted="1"><dc:title>Track ${i}</dc:title></item>`
  );
  return {
    enabled: true,
    rootTitle: 'Yandex Music',
    metadata: () => null,
    browse: async (objectId) =>
      objectId === 'yandex:root' ? { items, total: BIG, alreadyPaged: false } : null,
    searchTracks: async (q) => ({ items, total: BIG, query: q }),
    searchByType: async (q, kind) => ({ items, total: BIG, query: q, kind }),
  };
}

async function startServer() {
  const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-big-'));
  const config = {
    version: 'test',
    friendlyName: 'Big',
    serverName: 'Big/1.0',
    searchCaps: 'dc:title',
    adminUser: 'admin',
    adminPassword: '',
    pythonBin: 'python3',
    mediaDir,
    language: 'en',
    tlsEnabled: false,
  };
  const localCatalog = createLocalCatalog({ mediaDir });
  const client = {
    enabled: true,
    search: async () => ({ tracks: [], total: 0 }),
    liked: async () => ({ tracks: [], total: 0 }),
    resolve: () => ({ promise: Promise.reject(new Error('not used')), release() {} }),
    invalidate() {},
    stats: () => ({}),
    shutdown() {},
  };
  const catalog = bigCatalog();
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
    udn: 'uuid:big',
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
  };
}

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

const browseBody = (start, count) =>
  `<ObjectID>yandex:root</ObjectID><BrowseFlag>BrowseDirectChildren</BrowseFlag><Filter>*</Filter><StartingIndex>${start}</StartingIndex><RequestedCount>${count}</RequestedCount><SortCriteria></SortCriteria>`;

test('paginates a 10k item catalog', async () => {
  const { base, close } = await startServer();
  try {
    const first = await soap(base, 'Browse', browseBody(0, 500));
    assert.match(first.text, /<NumberReturned>500<\/NumberReturned>/);
    assert.match(first.text, /<TotalMatches>10000<\/TotalMatches>/);

    const middle = await soap(base, 'Browse', browseBody(5000, 100));
    assert.match(middle.text, /<NumberReturned>100<\/NumberReturned>/);
    assert.match(middle.text, /Track 5000/);

    const last = await soap(base, 'Browse', browseBody(9990, 500));
    assert.match(last.text, /<NumberReturned>10<\/NumberReturned>/);
    assert.match(last.text, /Track 9999/);

    const beyond = await soap(base, 'Browse', browseBody(20000, 500));
    assert.match(beyond.text, /<NumberReturned>0<\/NumberReturned>/);
  } finally {
    await close();
  }
});

test('10k item search respects pagination', async () => {
  const { base, close } = await startServer();
  try {
    const res = await soap(
      base,
      'Search',
      `<ContainerID>0</ContainerID><SearchCriteria>dc:title contains &quot;Track&quot;</SearchCriteria><Filter>*</Filter><StartingIndex>9995</StartingIndex><RequestedCount>5</RequestedCount><SortCriteria></SortCriteria>`
    );
    assert.match(res.text, /<NumberReturned>5<\/NumberReturned>/);
    assert.match(res.text, /<TotalMatches>10000<\/TotalMatches>/);
  } finally {
    await close();
  }
});
