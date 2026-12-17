import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../../src/api/router.mjs';

/** Minimal ServerResponse capturing status and JSON body. */
function fakeRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    writeHead(status, headers) {
      this.statusCode = status;
      Object.assign(this.headers, headers || {});
    },
    end(chunk) {
      this.body += chunk ?? '';
    },
  };
}

function fakeZvuk() {
  const calls = [];
  const track = (id) => ({ track_id: String(id), title: `T${id}`, artist: 'A', album: 'Al', duration_sec: 10 });
  return {
    calls,
    enabled: true,
    quality: 'lossless',
    stats: () => ({ enabled: true, quality: 'lossless' }),
    likedIds: async () => ['1'],
    liked: async () => ({ tracks: [track(1)], total: 1 }),
    playlists: async () => ({ playlists: [{ id: 'p1', title: 'Mix', cover: 'https://img.test/p1.jpg' }], total: 1 }),
    history: async () => ({ tracks: [track(2)], total: 1 }),
    search: async (q, options) => {
      calls.push(['search', q, options]);
      return {
        tracks: [track(1), track(3)],
        albums: [{ id: 'a1', title: 'Album' }],
        artists: [{ id: 'r1', name: 'Artist' }],
        playlists: [{ id: 'p2', title: 'PL' }],
        more: false,
      };
    },
    album: async (id, offset, limit) => {
      calls.push(['album', id, offset, limit]);
      return { tracks: [track(4)], total: 1 };
    },
    artist: async (id) => {
      calls.push(['artist', id]);
      return { tracks: [track(5)], total: 1 };
    },
    playlist: async (id) => {
      calls.push(['playlist', id]);
      return { tracks: [track(6)], total: 1 };
    },
    like: async (id) => {
      calls.push(['like', id]);
      return { ok: true };
    },
    unlike: async (id) => {
      calls.push(['unlike', id]);
      return { ok: true };
    },
    wave: async (options = {}) => {
      calls.push(['wave', options]);
      return { tracks: [track(1)], session: 'zvuk-wave:1', batch: '1' };
    },
    radio: async (type, id, options = {}) => {
      calls.push(['radio', type, id, options]);
      return { tracks: [track(2)], session: `zvuk-radio:${type}:${id}:5`, batch: '0' };
    },
  };
}

function makeApi(zvukClient) {
  return createApi({
    yandexClient: {},
    zvukClient,
    controller: {},
    queue: {},
    player: {},
    state: {},
    events: {},
    config: {},
  });
}

async function call(api, method, path) {
  const res = fakeRes();
  const handled = await api.handle({ method }, res, new URL('http://127.0.0.1:8899' + path));
  return { handled, res, data: res.body ? JSON.parse(res.body) : null };
}

test('GET /api/zvuk/status reports the provider', async () => {
  const { handled, data } = await call(makeApi(fakeZvuk()), 'GET', '/api/zvuk/status');
  assert.equal(handled, true);
  assert.equal(data.provider.id, 'zvuk');
  assert.equal(data.provider.enabled, true);
  assert.equal(data.provider.account, 'Zvuk');
  assert.equal(data.provider.quality, 'lossless');
});

test('GET /api/zvuk/collection maps liked, playlists and history', async () => {
  const { data } = await call(makeApi(fakeZvuk()), 'GET', '/api/zvuk/collection');
  assert.equal(data.liked.items[0].provider, 'zvuk');
  assert.equal(data.liked.items[0].liked, true);
  assert.equal(data.playlists.items[0].playlistId, 'p1');
  assert.equal(data.playlists.items[0].cover, 'https://img.test/p1.jpg');
  assert.equal(data.history.items[0].trackId, '2');
});

test('GET /api/zvuk/playlists is a paged endpoint', async () => {
  const { data } = await call(makeApi(fakeZvuk()), 'GET', '/api/zvuk/playlists?offset=0&limit=10');
  assert.equal(data.items[0].kind, 'playlist');
  assert.equal(data.total, 1);
});

test('GET /api/zvuk/search pages one provider page and marks liked tracks', async () => {
  const client = fakeZvuk();
  const { data } = await call(makeApi(client), 'GET', '/api/zvuk/search?q=nirvana&type=track');
  assert.equal(data.items[0].liked, true, 'collection id 1 is liked');
  assert.equal(data.items[1].liked, undefined, 'id 3 is not liked');
  assert.deepEqual(client.calls[0], ['search', 'nirvana', { kind: 'track', page: 0, limit: 25 }]);
});

test('GET /api/zvuk/search?type=album maps album containers', async () => {
  const { data } = await call(makeApi(fakeZvuk()), 'GET', '/api/zvuk/search?q=nirvana&type=album');
  assert.equal(data.items[0].kind, 'album');
  assert.equal(data.items[0].albumId, 'a1');
  assert.equal(data.items[0].provider, 'zvuk');
});

test('GET /api/zvuk/search without q is a 400', async () => {
  const { res, data } = await call(makeApi(fakeZvuk()), 'GET', '/api/zvuk/search');
  assert.equal(res.statusCode, 400);
  assert.equal(data.error.code, 'missing_query');
});

test('GET /api/zvuk/<kind>/<id> returns a track page', async () => {
  const client = fakeZvuk();
  const api = makeApi(client);
  for (const [kind, id, trackId] of [
    ['album', '42', '4'],
    ['artist', '43', '5'],
    ['playlist', '44', '6'],
  ]) {
    const { data } = await call(api, 'GET', `/api/zvuk/${kind}/${id}`);
    assert.equal(data.items[0].trackId, trackId, kind);
  }
  assert.deepEqual(client.calls[0], ['album', '42', 0, 25]);
});

test('POST /api/zvuk/like and unlike call the provider', async () => {
  const client = fakeZvuk();
  const api = makeApi(client);
  const like = await call(api, 'POST', '/api/zvuk/like?id=7');
  assert.equal(like.data.liked, true);
  const unlike = await call(api, 'POST', '/api/zvuk/unlike?id=7');
  assert.equal(unlike.data.liked, false);
  assert.deepEqual(
    client.calls.filter((c) => c[0] === 'like' || c[0] === 'unlike'),
    [
      ['like', '7'],
      ['unlike', '7'],
    ]
  );
});

test('GET /api/zvuk/genres lists curated genres', async () => {
  const { data } = await call(makeApi(fakeZvuk()), 'GET', '/api/zvuk/genres');
  assert.ok(data.genres.some((g) => g.name === 'rock' && g.level === 'LVL1'));
});

test('GET /api/zvuk/wave passes genre seeds', async () => {
  const client = fakeZvuk();
  const { data } = await call(makeApi(client), 'GET', '/api/zvuk/wave?genre=rock&limit=5');
  assert.equal(data.items[0].provider, 'zvuk');
  assert.deepEqual(client.calls.at(-1), ['wave', { genres: ['rock'], limit: 5 }]);
});

test('GET /api/zvuk/radio validates the id and keeps the session', async () => {
  const client = fakeZvuk();
  const api = makeApi(client);
  const bad = await call(api, 'GET', '/api/zvuk/radio?type=ARTIST&id=../x');
  assert.equal(bad.res.statusCode, 400);
  const good = await call(api, 'GET', '/api/zvuk/radio?type=ARTIST&id=77&session=zvuk-radio%3AARTIST%3A77%3A5');
  assert.equal(good.data.session, 'zvuk-radio:ARTIST:77:5');
  assert.deepEqual(client.calls.at(-1), ['radio', 'ARTIST', '77', { session: 'zvuk-radio:ARTIST:77:5', limit: 10 }]);
});

test('unknown Zvuk routes fall through to 404', async () => {
  const { res, data } = await call(makeApi(fakeZvuk()), 'GET', '/api/zvuk/unknown');
  assert.equal(res.statusCode, 404);
  assert.equal(data.error.code, 'not_found');
});
