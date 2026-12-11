import test from 'node:test';
import assert from 'node:assert/strict';
import { createYandexCatalog } from '../../src/catalog/yandex.mjs';

// Genres tree joined with playable wave presets: only playable nodes surface
// in DLNA, as wave-station containers the existing browse path can play.
const GENRES = {
  genres: [
    {
      id: 'allrock',
      title: 'Rock',
      presetId: 'genre:allrock',
      subs: [
        { id: 'rusrock', title: 'Russian Rock', presetId: 'genre:rusrock' },
        { id: 'unplayed', title: 'No Station', presetId: null },
      ],
    },
    {
      id: 'audiobooks',
      title: 'Audiobooks',
      presetId: null,
      subs: [{ id: 'fiction', title: 'Fiction', presetId: null }],
    },
    {
      id: 'pop',
      title: 'Pop',
      presetId: null,
      subs: [{ id: 'ruspop', title: 'Russian Pop', presetId: 'genre:ruspop' }],
    },
  ],
};

function makeCatalog() {
  const client = /** @type {any} */ ({
    enabled: true,
    genres: async () => GENRES,
  });
  return createYandexCatalog({
    client,
    baseUrl: 'http://127.0.0.1:8899',
    defaultQuery: '',
    language: 'en',
  });
}

test('discovery container lists Genres', async () => {
  const catalog = makeCatalog();
  const page = await catalog.browse('yandex:discovery');
  const joined = page.items.join('\n');
  assert.match(joined, /id="yandex:genres"/);
  assert.match(joined, /<dc:title>Genres<\/dc:title>/);
});

test('genres browse lists only playable genres', async () => {
  const catalog = makeCatalog();
  const page = await catalog.browse('yandex:genres');
  const joined = page.items.join('\n');
  assert.match(joined, /id="yandex:genre:allrock"/);
  assert.match(joined, /id="yandex:genre:pop"/); // playable via a subgenre
  assert.doesNotMatch(joined, /yandex:genre:audiobooks/);
  assert.equal(page.total, 2);
});

test('genre browse lists itself (when playable) then playable subs as wave stations', async () => {
  const catalog = makeCatalog();
  const page = await catalog.browse('yandex:genre:allrock');
  const ids = page.items.map((item) => /id="([^"]+)"/.exec(item)?.[1]);
  assert.deepEqual(ids, ['yandex:wave:genre:allrock', 'yandex:wave:genre:rusrock']);
  assert.equal(page.total, 2);
});

test('genre with subs only (no own preset) lists playable subs', async () => {
  const catalog = makeCatalog();
  const page = await catalog.browse('yandex:genre:pop');
  const ids = page.items.map((item) => /id="([^"]+)"/.exec(item)?.[1]);
  assert.deepEqual(ids, ['yandex:wave:genre:ruspop']);
});

test('unknown genre browses empty', async () => {
  const catalog = makeCatalog();
  const page = await catalog.browse('yandex:genre:nope');
  assert.deepEqual(page.items, []);
  assert.equal(page.total, 0);
});
