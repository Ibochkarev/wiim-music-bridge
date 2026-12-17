// Native Zvuk provider: GraphQL over https://zvuk.com with an X-Auth-Token
// header. The token is the `auth` cookie value from zvuk.com and never leaves
// the server. Responses are bounded and cached; signed stream URLs are kept
// only in memory and never returned by the public API.

import {
  ARTIST_TRACKS,
  COLLECTION_ADD,
  COLLECTION_PLAYLISTS,
  COLLECTION_REMOVE,
  COLLECTION_TRACKS,
  GET_PLAYLISTS,
  GET_TRACKS,
  LISTENING_HISTORY,
  MEDIA_STREAMS,
  PERSONAL_WAVE,
  PLAYLIST_TRACKS,
  RECOMMENDER_RADIO,
  RELEASE_TRACKS,
  SEARCH_KINDS,
  buildSearchQuery,
} from './queries.mjs';
import { genreFilter } from './genres.mjs';
import { RADIO_TYPES } from './entities.mjs';
import { setBounded } from '../../utils/bounded.mjs';

const DEFAULT_BASE = 'https://zvuk.com';
const DEFAULT_RESPONSE_LIMIT = 2 << 20;
const DEFAULT_TIMEOUT_MS = 25_000;
const LIST_TTL_MS = 60_000;
const COLLECTION_TTL_MS = 60_000;
const TRACK_TTL_MS = 5 * 60_000;
const MAX_COLLECTION_TRACKS = 2000;
const MAX_COLLECTION_PLAYLISTS = 200;
const BATCH_SIZE = 50;
const MAX_LIST_CACHE = 200;
const MAX_SEARCH_STATES = 8;

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/**
 * Validates a raw Zvuk object id (track, album, artist, playlist).
 * @param {string} raw
 * @returns {string}
 */
export function validObjectId(raw) {
  const id = String(raw ?? '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('Invalid Zvuk object id');
  return id;
}

/**
 * Checks a stream URL returned by Zvuk: https, no credentials, zvuk.com host.
 * @param {string} raw
 * @returns {boolean}
 */
export function isZvukStreamUrl(raw) {
  try {
    const u = new URL(raw);
    const h = u.hostname.toLowerCase();
    return u.protocol === 'https:' && !u.username && !u.password && (h === 'zvuk.com' || h.endsWith('.zvuk.com'));
  } catch {
    return false;
  }
}

/**
 * Reads a response body with a hard byte cap. The stream is cancelled as soon
 * as the cap is crossed, so an oversized reply never buffers fully in memory.
 * @param {Response} res
 * @param {number} limit
 * @returns {Promise<string>}
 */
async function readLimited(res, limit) {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        try {
          await reader.cancel();
        } catch {}
        throw new Error('Zvuk response is too large');
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Abortable delay used between retries.
 * @param {number} ms
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Zvuk request cancelled'));
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Zvuk request cancelled'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Zvuk image URLs carry a {size} placeholder and can be relative
 * (`/static/avatar/...`), so resolve them against the Zvuk origin.
 * @param {string|undefined} src
 * @param {string} [size]
 * @returns {string|null}
 */
function imageUrl(src, size = '600x600') {
  const raw = String(src || '');
  if (!raw) return null;
  const sized = raw.includes('{size}') ? raw.replace('{size}', size) : raw;
  if (/^https?:\/\//i.test(sized)) return sized;
  if (sized.startsWith('//')) return `https:${sized}`;
  if (sized.startsWith('/')) return `https://zvuk.com${sized}`;
  return null;
}

/**
 * Maps a GraphQL track to the provider-neutral shape used by catalogs/API.
 * @param {any} t
 */
function toTrack(t) {
  const artists = (t?.artists || [])
    .filter((a) => a && a.id !== undefined && a.id !== null)
    .map((a) => ({ id: String(a.id), name: a.title || '' }));
  return {
    track_id: String(t?.id ?? ''),
    title: t?.title || '',
    artist: artists.map((a) => a.name).join(', '),
    artists,
    album: t?.release?.title || '',
    album_id: t?.release?.id !== undefined && t?.release?.id !== null ? String(t.release.id) : null,
    cover: imageUrl(t?.release?.image?.src),
    duration_sec: Number(t?.duration) || null,
  };
}

/**
 * Zvuk API client. Implements the MusicProvider contract from
 * src/providers/provider.mjs.
 * @param {any} [config]
 */
export function createZvukClient(config = {}) {
  const enabled = Boolean(config.zvukEnabled ?? config.zvukToken);
  const token = String(config.zvukToken || '');
  const quality = ['lossless', 'high', 'normal'].includes(String(config.zvukQuality)) ? String(config.zvukQuality) : 'lossless';
  const baseUrl = String(config.zvukBaseUrl || DEFAULT_BASE).replace(/\/+$/, '');
  const fetchImpl = config.fetchImpl || fetch;
  const responseLimit = Number(config.zvukResponseLimit || DEFAULT_RESPONSE_LIMIT);
  const timeoutMs = Number(config.zvukTimeoutMs || DEFAULT_TIMEOUT_MS);

  /** @type {Set<AbortController>} */
  const activeControllers = new Set();
  /** @type {Map<string, { at: number, data: any }>} */
  const listCache = new Map();
  /** @type {Map<string, Promise<any>>} */
  const inflightLists = new Map();
  /** @type {Map<string, { at: number, data: any }>} */
  const trackCache = new Map();
  /** @type {Map<string, { holders: number, controller: AbortController, promise: Promise<any> }>} */
  const inflightTracks = new Map();
  /** @type {Map<string, { at: number, cursors: Map<number, Record<string, string>> }>} */
  const searchStates = new Map();
  // Wave state: session serial, one pending feedback record, issued track durations.
  const waveState = { serial: 0, pending: /** @type {any} */ (null), tracks: new Map() };
  const MAX_WAVE_BATCH = 25;
  const MAX_WAVE_TRACKS = 1000;

  /**
   * Headers for every Zvuk request. The token stays server-side.
   * @returns {Record<string, string>}
   */
  function requestHeaders() {
    return {
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.7',
      'X-Auth-Token': token,
      Origin: baseUrl,
      Referer: `${baseUrl}/`,
      'User-Agent': UA,
    };
  }

  /**
   * One GraphQL request with timeout, cancellation, size cap, retry/backoff on
   * 429/5xx and error mapping.
   * @param {string} query
   * @param {Record<string, any>} [variables]
   * @param {{ signal?: AbortSignal, retries?: number }} [options]
   * @returns {Promise<any>}
   */
  async function gql(query, variables = {}, { signal, retries = 1 } = {}) {
    if (!enabled) throw new Error('Zvuk provider is not configured (ZVUK_TOKEN missing)');
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const forwardAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', forwardAbort, { once: true });
    }
    activeControllers.add(controller);
    try {
      for (let attempt = 0; ; attempt++) {
        const res = await fetchImpl(`${baseUrl}/api/v1/graphql`, {
          method: 'POST',
          headers: { ...requestHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, variables }),
          signal: controller.signal,
        });
        if ((res.status === 429 || res.status >= 500) && attempt < retries) {
          try {
            await res.body?.cancel();
          } catch {}
          await delay(400 * (attempt + 1), controller.signal);
          continue;
        }
        if (res.status === 418) throw new Error('Zvuk blocked the request with bot protection; try again later');
        if (res.status === 401 || res.status === 403) throw new Error('Zvuk rejected access; check ZVUK_TOKEN and the subscription');
        if (!res.ok) throw new Error(`Zvuk: HTTP ${res.status}`);
        const text = await readLimited(res, responseLimit);
        let json;
        try {
          json = JSON.parse(text);
        } catch {
          throw new Error('Zvuk returned an invalid response');
        }
        if (Array.isArray(json.errors) && json.errors.length) {
          const detail = json.errors
            .map((e) => String(e?.message || ''))
            .filter(Boolean)
            .join('; ')
            .slice(0, 200);
          throw new Error(`Zvuk API error${detail ? `: ${detail}` : ''}`);
        }
        return json.data ?? {};
      }
    } catch (e) {
      if (timedOut) throw new Error('Zvuk request timed out');
      if (signal?.aborted) throw new Error('Zvuk request cancelled');
      throw e;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forwardAbort);
      activeControllers.delete(controller);
    }
  }

  /**
   * Caches a list response with TTL and in-flight deduplication.
   * @param {string} key
   * @param {number} ttlMs
   * @param {() => Promise<any>} fn
   */
  function cachedList(key, ttlMs, fn) {
    const hit = listCache.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.data);
    if (inflightLists.has(key)) return inflightLists.get(key);
    const promise = fn()
      .then((data) => {
        listCache.set(key, { at: Date.now(), data });
        while (listCache.size > MAX_LIST_CACHE) listCache.delete(listCache.keys().next().value);
        return data;
      })
      .finally(() => inflightLists.delete(key));
    inflightLists.set(key, promise);
    return promise;
  }

  /**
   * Fetches track metadata in bounded batches, preserving the requested order.
   * @param {string[]} ids
   * @returns {Promise<any[]>}
   */
  async function tracks(ids) {
    const unique = [...new Set((ids || []).map(String).filter(Boolean))];
    if (unique.length > MAX_COLLECTION_TRACKS) throw new Error('Too many Zvuk tracks requested');
    /** @type {Map<string, any>} */
    const byId = new Map();
    for (let i = 0; i < unique.length; i += BATCH_SIZE) {
      const batch = unique.slice(i, i + BATCH_SIZE);
      const data = await gql(GET_TRACKS, { ids: batch });
      for (const raw of data.getTracks || []) {
        const model = toTrack(raw);
        if (model.track_id) byId.set(model.track_id, model);
      }
    }
    return unique.map((id) => byId.get(id)).filter(Boolean);
  }

  /** @returns {Promise<string[]>} */
  function collectionTrackIds() {
    return cachedList('collection:tracks', COLLECTION_TTL_MS, async () => {
      const data = await gql(COLLECTION_TRACKS);
      return (data.collection?.tracks || []).map((t) => String(t.id)).slice(0, MAX_COLLECTION_TRACKS);
    });
  }

  /** @returns {Promise<string[]>} */
  function collectionPlaylistIds() {
    return cachedList('collection:playlists', COLLECTION_TTL_MS, async () => {
      const data = await gql(COLLECTION_PLAYLISTS);
      return (data.collection?.playlists || []).map((p) => String(p.id)).slice(0, MAX_COLLECTION_PLAYLISTS);
    });
  }

  /**
   * Liked tracks, paged.
   * @param {number} [offset]
   * @param {number} [limit]
   */
  async function liked(offset = 0, limit = 50) {
    const ids = await collectionTrackIds();
    const slice = ids.slice(offset, offset + limit);
    return { tracks: await tracks(slice), total: ids.length };
  }

  /**
   * User playlists, paged.
   * @param {number} [offset]
   * @param {number} [limit]
   */
  async function playlists(offset = 0, limit = 50) {
    const all = await cachedList('playlists:all', COLLECTION_TTL_MS, async () => {
      const ids = await collectionPlaylistIds();
      const result = [];
      for (let i = 0; i < ids.length; i += BATCH_SIZE) {
        const batch = ids.slice(i, i + BATCH_SIZE);
        const data = await gql(GET_PLAYLISTS, { ids: batch });
        for (const p of data.getPlaylists || []) {
          result.push({
            id: String(p.id),
            title: p.title || '',
            owner: p.userId !== undefined && p.userId !== null ? String(p.userId) : '',
            cover: imageUrl(p.image?.src),
          });
        }
      }
      return result;
    });
    return { playlists: all.slice(offset, offset + limit), total: all.length };
  }

  /**
   * Tracks of one playlist, paged.
   * @param {string} id
   * @param {number} [offset]
   * @param {number} [limit]
   */
  async function playlist(id, offset = 0, limit = 100) {
    const raw = validObjectId(id);
    const data = await gql(PLAYLIST_TRACKS, {
      id: raw,
      limit,
      offset,
    });
    const items = (data.playlistTracks || []).map(toTrack);
    return { tracks: items, total: offset + items.length + (items.length === limit ? 1 : 0) };
  }

  /**
   * Album tracks, paged from one cached release fetch.
   * @param {string} id
   * @param {number} [offset]
   * @param {number} [limit]
   */
  async function album(id, offset = 0, limit = 100) {
    const raw = validObjectId(id);
    const all = await cachedList(`album:${raw}`, LIST_TTL_MS, async () => {
      const data = await gql(RELEASE_TRACKS, { ids: [raw] });
      return (data.getReleases?.[0]?.tracks || []).map(toTrack);
    });
    return { tracks: all.slice(offset, offset + limit), total: all.length };
  }

  /**
   * Artist popular tracks, paged by the API.
   * @param {string} id
   * @param {number} [offset]
   * @param {number} [limit]
   */
  async function artist(id, offset = 0, limit = 50) {
    const raw = validObjectId(id);
    return cachedList(`artist:${raw}:${offset}:${limit}`, LIST_TTL_MS, async () => {
      const data = await gql(ARTIST_TRACKS, { ids: [raw], offset, limit });
      const items = (data.getArtists?.[0]?.popularTracks || []).map(toTrack);
      return { tracks: items, total: offset + items.length + (items.length === limit ? 1 : 0) };
    });
  }

  /**
   * Listening history, paged.
   * @param {number} [offset]
   * @param {number} [limit]
   */
  async function history(offset = 0, limit = 50) {
    const ids = await cachedList('history', COLLECTION_TTL_MS, async () => {
      const data = await gql(LISTENING_HISTORY);
      return (data.listeningHistory || [])
        .map((h) => String(h?.mediaContent?.id ?? ''))
        .filter(Boolean);
    });
    return { tracks: await tracks(ids.slice(offset, offset + limit)), total: ids.length };
  }

  /**
   * Fetches one Zvuk search page for a kind with the given cursors.
   * @param {string} q
   * @param {string} kind
   * @param {number} limit
   * @param {Record<string, string>} cursors
   */
  async function fetchSearchPage(q, kind, limit, cursors) {
    const vars = { q, limit };
    /** @type {Array<{ kind: string, varName: string, field: string, itemFields: string }>} */
    const active = [];
    for (const k of SEARCH_KINDS) {
      if (!(kind === 'all' || kind === k.kind)) continue;
      if (cursors[k.kind] === '!end') continue;
      active.push(k);
      if (cursors[k.kind]) vars[k.varName] = cursors[k.kind];
    }
    const data = await gql(buildSearchQuery(active), vars);
    const s = data.search || {};
    /** @type {Record<string, string>} */
    const next = {};
    let more = false;
    for (const k of SEARCH_KINDS) {
      const cursor = String(s[k.field]?.page?.cursor || '');
      if (cursor.length > 4096) throw new Error('Invalid Zvuk search cursor');
      next[k.kind] = cursor || '!end';
      if (cursor) more = true;
    }
    return {
      tracks: (s.tracks?.items || []).map(toTrack),
      albums: (s.releases?.items || []).map((a) => ({ id: String(a.id), title: a.title || '', cover: imageUrl(a.image?.src) })),
      artists: (s.artists?.items || []).map((a) => ({ id: String(a.id), name: a.title || '', cover: imageUrl(a.image?.src) })),
      playlists: (s.playlists?.items || []).map((p) => ({ id: String(p.id), title: p.title || '', cover: imageUrl(p.image?.src) })),
      more,
      next,
    };
  }

  /**
   * Search with cursor pagination, one kind or "all".
   * @param {string} q
   * @param {{ kind?: string, page?: number, limit?: number }} [options]
   */
  async function search(q, { kind = 'track', page = 0, limit = 25 } = {}) {
    if (typeof q !== 'string' || !q || q.length > 1000) throw new Error('Invalid Zvuk search query');
    if (!['all', 'track', 'artist', 'album', 'playlist'].includes(kind)) throw new Error('Unknown Zvuk search kind');
    if (page < 0 || page > 1000) throw new Error('Invalid Zvuk search page');
    const size = Math.min(100, Math.max(1, Number(limit) || 25));
    const key = `${q}\u0000${kind}`;
    let state = searchStates.get(key);
    if (!state || page === 0) {
      state = { at: Date.now(), cursors: new Map([[0, {}]]) };
      searchStates.set(key, state);
      while (searchStates.size > MAX_SEARCH_STATES) searchStates.delete(searchStates.keys().next().value);
    }
    while (!state.cursors.has(page)) {
      let prev = page - 1;
      while (prev > 0 && !state.cursors.has(prev)) prev--;
      const result = await fetchSearchPage(q, kind, size, state.cursors.get(prev));
      if (!result.more) return { tracks: [], albums: [], artists: [], playlists: [], more: false };
      state.cursors.set(prev + 1, result.next);
    }
    return fetchSearchPage(q, kind, size, state.cursors.get(page));
  }

  /**
   * Clamps a wave/radio batch size to what the API accepts.
   * @param {number} limit
   * @returns {number}
   */
  function waveBatchSize(limit) {
    return Math.min(MAX_WAVE_BATCH, Math.max(1, Number(limit) || 5));
  }

  /**
   * Builds personalWaveContent options from structured settings.
   * @param {{ genres?: string[], energy?: number, fun?: number }} [settings]
   */
  function waveOptions({ genres = [], energy, fun } = {}) {
    /** @param {number|undefined} value @param {number} fallback */
    const mood = (value, fallback) => {
      const n = Number(value);
      return Number.isFinite(n) && n >= 0 && n <= 1 ? String(n) : String(fallback);
    };
    const options = { mood: `energy:${mood(energy, 0.5)},fun:${mood(fun, 0.5)}`, popular: null, vocal: 1.0 };
    const filters = genres.map(genreFilter).filter(Boolean).slice(0, 32);
    if (filters.length) options.genre = filters;
    return options;
  }

  /**
   * One personal wave batch. Pending playback feedback is sent with the next
   * request, exactly once.
   * @param {{ genres?: string[], energy?: number, fun?: number, limit?: number }} [options]
   * @returns {Promise<{ session: string, tracks: any[] }>}
   */
  async function wave({ genres = [], energy, fun, limit = 5 } = {}) {
    const first = waveBatchSize(limit);
    const vars = { first, waveSrc: 'AMAZME', options: waveOptions({ genres, energy, fun }) };
    const pending = waveState.pending;
    if (pending) vars.contentInput = pending;
    const data = await gql(PERSONAL_WAVE, vars);
    if (waveState.pending === pending) waveState.pending = null;
    waveState.serial++;
    const tracks = [];
    const seen = new Set();
    for (const raw of (data.personalWaveContent || []).slice(0, first)) {
      const model = toTrack(raw);
      if (!model.track_id || seen.has(model.track_id)) continue;
      seen.add(model.track_id);
      setBounded(waveState.tracks, model.track_id, model.duration_sec || 0, MAX_WAVE_TRACKS);
      tracks.push(model);
    }
    return { session: `zvuk-wave:${waveState.serial}`, tracks };
  }

  /**
   * Records feedback for the next wave request. Only real playback events
   * call this; prefetch never fabricates listening. Zvuk accepts feedback
   * only together with a personalWaveContent request.
   * @param {'started'|'finished'|'skip'} type
   * @param {string} trackId
   * @param {number} playedSec
   */
  function waveFeedback(type, trackId, playedSec) {
    if (type !== 'skip' && type !== 'finished') return;
    const id = String(trackId || '');
    const duration = Number(waveState.tracks.get(id) || 0);
    const played = Math.round(Number(playedSec) || 0);
    if (!duration || played <= 0) return;
    waveState.pending = {
      trackId: id,
      trackDuration: Math.round(duration),
      playDuration: Math.min(Math.round(duration), played),
      isSkipped: type === 'skip',
    };
  }

  /**
   * True when the track was issued by a personal wave batch.
   * @param {string} trackId
   */
  function isWaveTrack(trackId) {
    return waveState.tracks.has(String(trackId));
  }

  /**
   * Entity radio (track/artist/release/playlist) with a cursor carried in the
   * session string.
   * @param {string} type TRACK | ARTIST | RELEASE | PLAYLIST
   * @param {string} id
   * @param {{ session?: string, limit?: number }} [options]
   * @returns {Promise<{ session: string, tracks: any[] }>}
   */
  async function radio(type, id, { session = '', limit = 5 } = {}) {
    const entity = String(type || '').toUpperCase();
    if (!RADIO_TYPES.includes(entity)) throw new Error('Unknown Zvuk radio entity');
    const raw = validObjectId(id);
    const prefix = `zvuk-radio:${entity}:${raw}:`;
    let cursor = 0;
    if (String(session).startsWith(prefix)) {
      const parsed = Number(String(session).slice(prefix.length));
      if (Number.isInteger(parsed) && parsed >= 0) cursor = parsed;
    }
    const data = await gql(RECOMMENDER_RADIO, { id: raw, type: entity, first: waveBatchSize(limit), cursor });
    const tracks = (data.recommenderRadio?.tracks || []).map(toTrack).filter((t) => t.track_id);
    const reported = Number(data.recommenderRadio?.cursor);
    const next = Number.isInteger(reported) && reported > cursor ? reported : cursor + tracks.length;
    return { session: prefix + next, tracks };
  }

  /**
   * Picks the best available stream. Quality is a preference, not a filter:
   * a lossless request falls back to MP3 and an MP3 request falls back to the
   * other available variants instead of failing.
   * @param {{ flac?: string, high?: string, mid?: string }} s
   */
  function pickStream(s) {
    const byKind = {
      flac: isZvukStreamUrl(String(s?.flac || '')) ? String(s.flac) : '',
      high: isZvukStreamUrl(String(s?.high || '')) ? String(s.high) : '',
      mid: isZvukStreamUrl(String(s?.mid || '')) ? String(s.mid) : '',
    };
    const order = quality === 'normal' ? ['mid', 'high', 'flac'] : quality === 'high' ? ['high', 'mid', 'flac'] : ['flac', 'high', 'mid'];
    for (const key of order) {
      const url = byKind[key];
      if (!url) continue;
      if (key === 'flac') return { url, codec: 'flac-mp4', bitrate: null, lossless: true };
      return { url, codec: 'mp3', bitrate: key === 'high' ? 320 : 128, lossless: false };
    }
    return null;
  }

  /**
   * Resolves a playable stream. Concurrent callers share one request; the
   * request is cancelled when the last holder releases it.
   * @param {string} trackId
   * @returns {{ promise: Promise<{ direct_url: string, codec: string, bitrate_in_kbps: number|null, lossless: boolean }>, release: () => void }}
   */
  function resolve(trackId) {
    const id = validObjectId(trackId);
    const hit = trackCache.get(id);
    if (hit && Date.now() - hit.at < TRACK_TTL_MS) return { promise: Promise.resolve(hit.data), release: () => {} };
    let entry = inflightTracks.get(id);
    if (!entry) {
      const controller = new AbortController();
      const created = { holders: 0, controller, promise: /** @type {Promise<any>} */ (null) };
      created.promise = (async () => {
        try {
          const data = await gql(MEDIA_STREAMS, { ids: [id] }, { signal: controller.signal });
          const picked = pickStream(data.mediaContents?.[0]?.stream || {});
          if (!picked) throw new Error('Zvuk has no playable stream for this track');
          const resolved = { direct_url: picked.url, codec: picked.codec, bitrate_in_kbps: picked.bitrate, lossless: picked.lossless };
          setBounded(trackCache, id, { at: Date.now(), data: resolved }, MAX_COLLECTION_TRACKS);
          return resolved;
        } finally {
          inflightTracks.delete(id);
        }
      })();
      // A cancelled resolve may have no consumer left; keep it handled.
      created.promise.catch(() => {});
      inflightTracks.set(id, created);
      entry = created;
    }
    entry.holders++;
    let released = false;
    return {
      promise: entry.promise,
      release: () => {
        if (released) return;
        released = true;
        entry.holders--;
        if (entry.holders <= 0) entry.controller.abort();
      },
    };
  }

  /**
   * Drops a cached resolved stream (e.g. after an expired URL).
   * @param {string} trackId
   */
  function invalidate(trackId) {
    trackCache.delete(validObjectId(trackId));
  }

  /**
   * All liked track ids (cached collection list).
   * @returns {Promise<string[]>}
   */
  async function likedIds() {
    return [...(await collectionTrackIds())];
  }

  /**
   * Adds or removes a track in the user's Zvuk collection.
   * @param {string} id
   * @param {boolean} remove
   */
  async function collectionItem(id, remove) {
    const raw = validObjectId(id);
    const data = await gql(remove ? COLLECTION_REMOVE : COLLECTION_ADD, { id: raw, type: 'track' }, { retries: 0 });
    listCache.delete('collection:tracks');
    return data;
  }

  /** @param {string} id */
  function like(id) {
    return collectionItem(id, false);
  }

  /** @param {string} id */
  function unlike(id) {
    return collectionItem(id, true);
  }

  /** @returns {Record<string, any>} */
  function stats() {
    return {
      enabled,
      quality,
      cachedTracks: trackCache.size,
      inflightTracks: inflightTracks.size,
      cachedLists: listCache.size,
    };
  }

  /** Aborts all in-flight requests. Called on server shutdown. */
  function shutdown() {
    for (const controller of activeControllers) {
      try {
        controller.abort();
      } catch {}
    }
    activeControllers.clear();
  }

  return { id: 'zvuk', enabled, quality, search, liked, likedIds, playlists, playlist, album, artist, history, wave, radio, waveFeedback, isWaveTrack, like, unlike, resolve, invalidate, stats, shutdown };
}
