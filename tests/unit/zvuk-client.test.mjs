import test from 'node:test';
import assert from 'node:assert/strict';
import { createZvukClient, isZvukStreamUrl, validObjectId } from '../../src/providers/zvuk/client.mjs';

/** @param {any} data @param {number} [status] */
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

/**
 * Fake fetch dispatching on the GraphQL document text.
 * @param {Array<[RegExp, (variables: any, callIndex: number) => any]>} routes
 */
function makeFetch(routes) {
  const calls = [];
  const fn = async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ query: body.query, variables: body.variables });
    const route = routes.find(([re]) => re.test(body.query));
    if (!route) return jsonResponse({ errors: [{ message: 'unexpected query' }] });
    return route[1](body.variables, calls.length);
  };
  fn.calls = calls;
  return fn;
}

const rawTrack = (id, extra = {}) => ({
  id,
  title: `Track ${id}`,
  duration: 100,
  artists: [{ id: 2, title: 'Artist' }],
  release: { id: 3, title: 'Album', image: { src: 'https://cdn-image.zvuk.com/pic?size={size}&type=release' } },
  ...extra,
});

function client(fetchImpl, overrides = {}) {
  return createZvukClient({ zvukToken: 'token', zvukEnabled: true, fetchImpl, ...overrides });
}

test('validObjectId accepts ids and rejects path-like input', () => {
  assert.equal(validObjectId('12181204'), '12181204');
  assert.equal(validObjectId('a-b_c'), 'a-b_c');
  for (const bad of ['', '../x', 'a/b', 'a b', 'x'.repeat(65)]) {
    assert.throws(() => validObjectId(bad), /Invalid Zvuk object id/, bad);
  }
});

test('isZvukStreamUrl only allows https zvuk.com hosts', () => {
  assert.equal(isZvukStreamUrl('https://cdn68.zvuk.com/a.mp3'), true);
  assert.equal(isZvukStreamUrl('https://zvuk.com/a'), true);
  assert.equal(isZvukStreamUrl('http://cdn68.zvuk.com/a'), false);
  assert.equal(isZvukStreamUrl('https://zvuk.com.evil.example/a'), false);
  assert.equal(isZvukStreamUrl('https://user:pass@cdn.zvuk.com/a'), false);
  assert.equal(isZvukStreamUrl('not a url'), false);
});

test('search maps tracks and follows cursors between pages', async () => {
  const fetchImpl = makeFetch([
    [
      /search\(/,
      (vars) => {
        const cursor = vars.tc || '';
        return jsonResponse({
          data: {
            search: {
              tracks: {
                page: { next: 1, cursor: cursor ? 'c2' : 'c1' },
                items: [rawTrack(cursor ? 12 : 11)],
              },
              artists: { page: {}, items: [] },
              releases: { page: {}, items: [] },
              playlists: { page: {}, items: [] },
            },
          },
        });
      },
    ],
  ]);
  const c = client(fetchImpl);
  const first = await c.search('nirvana', { limit: 5 });
  assert.equal(first.tracks[0].track_id, '11');
  assert.equal(first.tracks[0].artist, 'Artist');
  assert.equal(first.tracks[0].album, 'Album');
  assert.equal(first.tracks[0].duration_sec, 100);
  assert.equal(first.tracks[0].cover, 'https://cdn-image.zvuk.com/pic?size=600x600&type=release');
  assert.equal(first.more, true);

  const second = await c.search('nirvana', { page: 1, limit: 5 });
  assert.equal(second.tracks[0].track_id, '12');
  assert.equal(fetchImpl.calls.at(-1).variables.tc, 'c1');
});

test('liked pages through the cached collection ids and batches getTracks', async () => {
  const ids = Array.from({ length: 120 }, (_, i) => i + 1);
  const fetchImpl = makeFetch([
    [/collection\{tracks/, () => jsonResponse({ data: { collection: { tracks: ids.map((id) => ({ id })) } } })],
    [
      /getTracks/,
      (vars) => jsonResponse({ data: { getTracks: vars.ids.map((id) => rawTrack(Number(id))) } }),
    ],
  ]);
  const c = client(fetchImpl);
  const page = await c.liked(0, 120);
  assert.equal(page.total, 120);
  assert.equal(page.tracks.length, 120);
  assert.deepEqual(page.tracks.slice(0, 3).map((t) => t.track_id), ['1', '2', '3']);
  assert.equal(fetchImpl.calls.filter((call) => /getTracks/.test(call.query)).length, 3);
  // Second call reuses the cached collection id list.
  await c.liked(0, 1);
  assert.equal(fetchImpl.calls.filter((call) => /collection\{tracks/.test(call.query)).length, 1);
});

test('resolve prefers FLAC and falls back to MP3', async () => {
  const streams = (stream) =>
    makeFetch([[/mediaContents/, () => jsonResponse({ data: { mediaContents: [{ stream }] } })]]);
  const flac = await client(
    streams({ flac: 'https://cdn.zvuk.com/f', high: 'https://cdn.zvuk.com/h', mid: 'https://cdn.zvuk.com/m' })
  ).resolve('1').promise;
  assert.equal(flac.direct_url, 'https://cdn.zvuk.com/f');
  assert.equal(flac.codec, 'flac-mp4');
  assert.equal(flac.lossless, true);

  const high = await client(streams({ high: 'https://cdn.zvuk.com/h', mid: 'https://cdn.zvuk.com/m' })).resolve('1').promise;
  assert.equal(high.direct_url, 'https://cdn.zvuk.com/h');
  assert.equal(high.bitrate_in_kbps, 320);

  const mid = await client(streams({ mid: 'https://cdn.zvuk.com/m' })).resolve('1').promise;
  assert.equal(mid.bitrate_in_kbps, 128);

  const evil = await client(streams({ flac: 'https://evil.example/f', high: 'https://cdn.zvuk.com/h' })).resolve('1').promise;
  assert.equal(evil.direct_url, 'https://cdn.zvuk.com/h');
});

test('resolve shares one request between concurrent callers', async () => {
  let release = () => {};
  const gate = new Promise((r) => {
    release = () => r(undefined);
  });
  const fetchImpl = makeFetch([
    [
      /mediaContents/,
      async () => {
        await gate;
        return jsonResponse({ data: { mediaContents: [{ stream: { high: 'https://cdn.zvuk.com/h' } }] } });
      },
    ],
  ]);
  const c = client(fetchImpl);
  const a = c.resolve('1');
  const b = c.resolve('1');
  release();
  const [ra, rb] = await Promise.all([a.promise, b.promise]);
  a.release();
  b.release();
  assert.equal(ra.direct_url, rb.direct_url);
  assert.equal(fetchImpl.calls.filter((call) => /mediaContents/.test(call.query)).length, 1);
});

test('resolve caches the URL and invalidate drops it', async () => {
  const fetchImpl = makeFetch([[/mediaContents/, () => jsonResponse({ data: { mediaContents: [{ stream: { high: 'https://cdn.zvuk.com/h' } }] } })]]);
  const c = client(fetchImpl);
  await c.resolve('1').promise;
  await c.resolve('1').promise;
  assert.equal(fetchImpl.calls.length, 1);
  c.invalidate('1');
  await c.resolve('1').promise;
  assert.equal(fetchImpl.calls.length, 2);
});

test('API errors are mapped to readable messages', async () => {
  const c418 = client(async () => new Response('x', { status: 418 }));
  await assert.rejects(() => c418.search('q'), /bot protection/);

  const c401 = client(async () => new Response('x', { status: 401 }));
  await assert.rejects(() => c401.search('q'), /check ZVUK_TOKEN/);

  const cErr = client(async () => jsonResponse({ errors: [{ message: 'bad operation' }] }));
  await assert.rejects(() => cErr.search('q'), /Zvuk API error: bad operation/);

  const cBad = client(async () => new Response('<html>', { status: 200 }));
  await assert.rejects(() => cBad.search('q'), /invalid response/);

  const cBig = client(async () => new Response(JSON.stringify({ data: { pad: 'x'.repeat(64) } })), { zvukResponseLimit: 16 });
  await assert.rejects(() => cBig.search('q'), /too large/);
});

test('wave builds options from structured settings and sends pending feedback once', async () => {
  const fetchImpl = makeFetch([
    [
      /personalWaveContent/,
      () =>
        jsonResponse({
          data: {
            personalWaveContent: [
              { id: 1, title: 'W1', duration: 100, artists: [], release: { id: 3, title: 'A' } },
              { id: 2, title: 'W2', duration: 100, artists: [], release: { id: 3, title: 'A' } },
            ],
          },
        }),
    ],
  ]);
  const c = client(fetchImpl);
  const first = await c.wave({ genres: ['rock'], energy: 0.8, limit: 10 });
  assert.equal(first.tracks.length, 2);
  assert.equal(c.isWaveTrack('1'), true);
  const vars = fetchImpl.calls[0].variables;
  assert.equal(vars.first, 10, 'requested batch size is not clamped to 5');
  assert.deepEqual(vars.options.genre, [{ name: 'rock', type: 'LVL1' }]);
  assert.equal(vars.options.mood, 'energy:0.8,fun:0.5');
  assert.equal(vars.options.language, undefined);
  assert.equal(vars.contentInput, undefined);

  c.waveFeedback('skip', '1', 30);
  await c.wave({ limit: 5 });
  assert.deepEqual(fetchImpl.calls[1].variables.contentInput, {
    trackId: '1',
    trackDuration: 100,
    playDuration: 30,
    isSkipped: true,
  });
  await c.wave({ limit: 5 });
  assert.equal(fetchImpl.calls[2].variables.contentInput, undefined, 'feedback is consumed once');
});

test('radio keeps the cursor in the session string', async () => {
  const fetchImpl = makeFetch([
    [
      /recommenderRadio/,
      (vars) =>
        jsonResponse({
          data: { recommenderRadio: { cursor: String(vars.cursor + 5), tracks: [rawTrack(9)] } },
        }),
    ],
  ]);
  const c = client(fetchImpl);
  const first = await c.radio('ARTIST', '77', { limit: 5 });
  assert.equal(first.session, 'zvuk-radio:ARTIST:77:5');
  const second = await c.radio('ARTIST', '77', { session: first.session, limit: 5 });
  assert.equal(fetchImpl.calls[1].variables.cursor, 5);
  assert.equal(second.session, 'zvuk-radio:ARTIST:77:10');
  await assert.rejects(() => c.radio('BOGUS', '77'), /Unknown Zvuk radio entity/);
});

test('playlists map image covers', async () => {
  const fetchImpl = makeFetch([
    [/collection\{playlists/, () => jsonResponse({ data: { collection: { playlists: [{ id: 'p1' }] } } })],
    [
      /getPlaylists/,
      () =>
        jsonResponse({
          data: {
            getPlaylists: [
              { id: 'p1', title: 'Mix', userId: 7, image: { src: 'https://cdn-image.zvuk.com/pic?size={size}&type=playlist' } },
            ],
          },
        }),
    ],
  ]);
  const c = client(fetchImpl);
  const data = await c.playlists(0, 10);
  assert.equal(data.playlists[0].cover, 'https://cdn-image.zvuk.com/pic?size=600x600&type=playlist');
  assert.equal(data.playlists[0].owner, '7');
});

test('relative image paths resolve against the Zvuk origin', async () => {
  const fetchImpl = makeFetch([
    [
      /search\(/,
      () =>
        jsonResponse({
          data: {
            search: {
              tracks: {
                page: {},
                items: [
                  { id: 1, title: 'T', duration: 1, artists: [], release: { id: 2, title: 'A', image: { src: '/static/avatar/release/1.png' } } },
                ],
              },
            },
          },
        }),
    ],
  ]);
  const result = await client(fetchImpl).search('q');
  assert.equal(result.tracks[0].cover, 'https://zvuk.com/static/avatar/release/1.png');
});

test('disabled client rejects without a request', async () => {
  let called = 0;
  const c = createZvukClient({ zvukToken: '', zvukEnabled: false, fetchImpl: async () => (called++, jsonResponse({})) });
  assert.equal(c.enabled, false);
  assert.equal(c.id, 'zvuk');
  await assert.rejects(() => c.search('q'), /not configured/);
  assert.equal(called, 0);
});

test('retries once on 429 and then succeeds', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) return new Response('', { status: 429 });
    return jsonResponse({ data: { search: { tracks: { page: {}, items: [rawTrack(1)] } } } });
  };
  const c = client(fetchImpl);
  const result = await c.search('q');
  assert.equal(calls, 2);
  assert.equal(result.tracks[0].track_id, '1');
});

test('quality is a preference: normal falls back to high, high falls back to flac', async () => {
  const streams = (stream) => makeFetch([[/mediaContents/, () => jsonResponse({ data: { mediaContents: [{ stream }] } })]]);
  const normal = await client(streams({ high: 'https://cdn.zvuk.com/h' }), { zvukQuality: 'normal' }).resolve('1').promise;
  assert.equal(normal.bitrate_in_kbps, 320);
  assert.equal(normal.direct_url, 'https://cdn.zvuk.com/h');

  const high = await client(streams({ flac: 'https://cdn.zvuk.com/f' }), { zvukQuality: 'high' }).resolve('1').promise;
  assert.equal(high.lossless, true);
  assert.equal(high.codec, 'flac-mp4');
});
