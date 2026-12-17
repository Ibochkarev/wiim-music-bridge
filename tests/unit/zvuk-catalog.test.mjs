import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createZvukCatalog } from '../../src/catalog/zvuk.mjs';

const track = (id) => ({ track_id: String(id), title: `Track ${id}`, artist: 'Artist', album: 'Album', duration_sec: 60 });
const trackId = (didl) => (/ztrack:(\d+)/.exec(didl) || [])[1];

function fakeClient(overrides = {}) {
  const calls = [];
  return {
    enabled: true,
    calls,
    liked: async (offset = 0, limit = 50) => {
      calls.push(['liked', offset, limit]);
      return { tracks: [track(1), track(2)], total: 2 };
    },
    playlists: async (offset = 0, limit = 50) => {
      calls.push(['playlists', offset, limit]);
      return { playlists: [{ id: 'p1', title: 'Mix' }], total: 1 };
    },
    history: async () => ({ tracks: [track(3)], total: 1 }),
    search: async (q, options) => {
      calls.push(['search', q, options]);
      return {
        tracks: [track(4)],
        albums: [{ id: 'a1', title: 'A' }],
        artists: [{ id: 'r1', name: 'Ar' }],
        playlists: [{ id: 'p2', title: 'P' }],
        more: false,
      };
    },
    album: async (id, offset, limit) => {
      calls.push(['album', id, offset, limit]);
      return { tracks: [track(5)], total: 1 };
    },
    artist: async (id) => ({ tracks: [track(6)], total: 1 }),
    playlist: async (id) => ({ tracks: [track(7)], total: 1 }),
    wave: async (options = {}) => {
      calls.push(['wave', options]);
      return { tracks: [track(8)], session: 'zvuk-wave:1', batch: '1' };
    },
    radio: async (type, id, options = {}) => {
      calls.push(['radio', type, id, options]);
      return { tracks: [track(9)], session: `zvuk-radio:${type}:${id}:5`, batch: '0' };
    },
    ...overrides,
  };
}

const baseUrl = 'http://192.0.2.10:8899';

test('root title is Zvuk and root metadata is a container', () => {
  const catalog = createZvukCatalog({ client: fakeClient(), baseUrl, language: 'en' });
  assert.equal(catalog.rootTitle, 'Zvuk');
  const meta = catalog.metadata('zvuk:root');
  assert.match(meta, /id="zvuk:root"/);
  assert.match(meta, /<dc:title>Zvuk<\/dc:title>/);
});

test('browse root lists the collection and the search container', async () => {
  const catalog = createZvukCatalog({ client: fakeClient(), baseUrl, language: 'en' });
  catalog.setQuery('nirvana');
  const page = await catalog.browse('zvuk:root', 0, 50);
  assert.equal(page.total, 3);
  assert.match(page.items.join(''), /zvuk:collection/);
  assert.match(page.items.join(''), /Search: nirvana/);
});

test('browse liked returns playable DIDL items through /zvuk/stream', async () => {
  const client = fakeClient();
  const catalog = createZvukCatalog({ client, baseUrl, language: 'en' });
  const page = await catalog.browse('zvuk:liked', 0, 50);
  assert.equal(page.total, 2);
  assert.deepEqual(page.items.map(trackId), ['1', '2']);
  assert.match(page.items[0], new RegExp(`${baseUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/zvuk/stream/1`));
  assert.deepEqual(client.calls[0], ['liked', 0, 50]);
});

test('browse playlists and history use the provider', async () => {
  const client = fakeClient();
  const catalog = createZvukCatalog({ client, baseUrl });
  const playlists = await catalog.browse('zvuk:playlists', 0, 50);
  assert.match(playlists.items[0], /id="zvuk:playlist:p1"/);
  const history = await catalog.browse('zvuk:history', 0, 50);
  assert.equal(trackId(history.items[0]), '3');
});

test('browse album/artist/playlist dispatch by object id', async () => {
  const client = fakeClient();
  const catalog = createZvukCatalog({ client, baseUrl });
  // The first item is the Radio container, tracks follow.
  assert.equal(trackId((await catalog.browse('zvuk:album:42', 0, 10)).items[1]), '5');
  assert.equal(trackId((await catalog.browse('zvuk:artist:43', 0, 10)).items[1]), '6');
  assert.equal(trackId((await catalog.browse('zvuk:playlist:44', 0, 10)).items[1]), '7');
  assert.deepEqual(client.calls.find((c) => c[0] === 'album'), ['album', '42', 0, 10]);
});

test('browse search uses the persisted query and unknown ids return null', async () => {
  const client = fakeClient();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-zvuk-'));
  const queryFile = path.join(dir, 'q.txt');
  fs.writeFileSync(queryFile, 'nirvana');
  const catalog = createZvukCatalog({ client, baseUrl, queryFile });
  assert.equal(catalog.lastQuery, 'nirvana');
  const page = await catalog.browse('zvuk:search', 0, 10);
  assert.equal(trackId(page.items[0]), '4');
  assert.equal(await catalog.browse('zvuk:unknown', 0, 10), null);
});

test('searchByType searches one category and remembers the query', async () => {
  const client = fakeClient();
  const catalog = createZvukCatalog({ client, baseUrl });
  const albums = await catalog.searchByType('nirvana', 'album');
  assert.equal(albums.kind, 'album');
  assert.match(albums.items[0], /id="zvuk:album:a1"/);
  assert.equal(catalog.lastQuery, 'nirvana');
  assert.deepEqual(client.calls.at(-1), ['search', 'nirvana', { kind: 'album', limit: 25 }]);
});

test('discovery exposes wave and genres', async () => {
  const catalog = createZvukCatalog({ client: fakeClient(), baseUrl });
  const page = await catalog.browse('zvuk:discovery', 0, 50);
  assert.match(page.items.join(''), /id="zvuk:wave"/);
  assert.match(page.items.join(''), /id="zvuk:genres"/);
});

test('genres list and genre browse seed the wave', async () => {
  const client = fakeClient();
  const catalog = createZvukCatalog({ client, baseUrl });
  const genres = await catalog.browse('zvuk:genres', 0, 50);
  assert.match(genres.items.join(''), /zvuk:genre:rock/);
  const page = await catalog.browse('zvuk:genre:rock', 0, 5);
  assert.equal(page.items.length, 1);
  assert.deepEqual(client.calls.at(-1), ['wave', { genres: ['rock'], limit: 5 }]);
});

test('album page prepends a Radio container and reuses its cursor', async () => {
  const client = fakeClient();
  const catalog = createZvukCatalog({ client, baseUrl });
  const page = await catalog.browse('zvuk:album:42', 0, 10);
  assert.match(page.items[0], /id="zvuk:radio:RELEASE:42"/);
  await catalog.browse('zvuk:radio:RELEASE:42', 0, 5);
  await catalog.browse('zvuk:radio:RELEASE:42', 0, 5);
  const radioCalls = client.calls.filter((c) => c[0] === 'radio');
  assert.equal(radioCalls[1][3].session, 'zvuk-radio:RELEASE:42:5');
});

test('disabled client produces a disabled catalog', () => {
  const catalog = createZvukCatalog({ client: fakeClient({ enabled: false }), baseUrl });
  assert.equal(catalog.enabled, false);
});

test('dynamic container metadata reuses the listing parent and title', async () => {
  const catalog = createZvukCatalog({ client: fakeClient(), baseUrl });
  await catalog.searchByType('nirvana', 'album');
  const meta = catalog.metadata('zvuk:album:a1');
  assert.match(meta, /parentID="zvuk:search"/);
  assert.match(meta, /<dc:title>A<\/dc:title>/);
  // Never listed: safe placeholder instead of a wrong parent.
  const unknown = catalog.metadata('zvuk:artist:zzz');
  assert.match(unknown, /parentID="zvuk:root"/);
});
