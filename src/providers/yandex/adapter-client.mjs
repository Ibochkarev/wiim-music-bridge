import { spawn } from 'node:child_process';
import { warn } from '../../utils/log.mjs';

const TRACK_CACHE_TTL_MS = 5 * 60_000; // Yandex URLs are signed and may expire.
const LIST_CACHE_TTL_MS = 60_000;

// Node side of the Yandex Music provider.
// The Python adapter is the only component that talks to Yandex Music:
//   stdout -> one JSON document
//   stderr -> diagnostics
/**
 * Node side of the Yandex Music provider: spawns the Python adapter, serializes
 * calls, retries, deduplicates resolves and cancels abandoned ones.
 * @param {any} config
 */
export function createYandexClient(config) {
  const enabled = Boolean(config.yandexEnabled);
  const cache = { search: new Map(), lists: new Map(), track: new Map() };
  const inflight = new Map(); // trackId -> { promise, holders }
  const activeChildren = new Set();

  let queue = Promise.resolve();
  /**
   * Serializes adapter invocations.
   * @template T
   * @param {() => Promise<T>} task
   * @returns {Promise<T>}
   */
  function enqueue(task) {
    const run = queue.then(task, task);
    queue = run.then(
      () => {},
      () => {}
    );
    return run;
  }

  /**
   * Runs one adapter process and parses its JSON stdout.
   * @param {string[]} args
   * @param {number} timeoutMs
   * @param {(() => boolean)|undefined} shouldRun
   * @returns {Promise<any>}
   */
  function runOnce(args, timeoutMs, shouldRun) {
    return new Promise((resolve, reject) => {
      const child = spawn(config.pythonBin, [config.adapterPath, ...args], {
        cwd: config.projectRoot,
        env: { ...process.env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      activeChildren.add(child);
      let out = '';
      let err = '';
      let poll = null;
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error(`yandex adapter timeout (${args[0]})`));
      }, timeoutMs);
      if (shouldRun) {
        // Kill a resolve nobody is waiting for anymore (user skipped the track).
        poll = setInterval(() => {
          if (!shouldRun()) {
            clearInterval(poll);
            child.kill('SIGKILL');
            reject(new Error('cancelled'));
          }
        }, 500);
      }
      const cleanup = () => {
        clearTimeout(timer);
        if (poll) clearInterval(poll);
        activeChildren.delete(child);
      };
      child.stdout.on('data', (d) => (out += d.toString('utf8')));
      child.stderr.on('data', (d) => (err += d.toString('utf8')));
      child.on('error', (e) => {
        cleanup();
        reject(e);
      });
      child.on('close', (code) => {
        cleanup();
        if (code !== 0) {
          // The adapter prints {"error": "..."} to stdout for expected failures.
          let message = err || out || `exit ${code}`;
          try {
            const parsed = JSON.parse(out);
            if (parsed && parsed.error) message = String(parsed.error);
          } catch {}
          return reject(new Error(message.slice(0, 500)));
        }
        try {
          resolve(JSON.parse(out));
        } catch {
          reject(new Error(`bad json from yandex adapter: ${out.slice(0, 200)}`));
        }
      });
    });
  }

  // One adapter call at a time: parallel resolves during rapid track switching
  // made Yandex throttle us (12-15s responses, timeouts).
  /**
   * @param {string[]} args
   * @param {{ timeoutMs?: number, retries?: number, shouldRun?: () => boolean }} [options]
   */
  async function run(args, { timeoutMs = 30000, retries = 1, shouldRun } = {}) {
    if (!enabled) throw new Error('Yandex provider is not configured (YANDEX_MUSIC_TOKEN missing)');
    return enqueue(async () => {
      let lastErr;
      for (let attempt = 0; attempt <= retries; attempt++) {
        if (shouldRun && !shouldRun()) throw new Error('cancelled');
        try {
          return await runOnce(args, timeoutMs, shouldRun);
        } catch (e) {
          lastErr = e;
          if (e.message === 'cancelled') throw e;
          if (attempt < retries) {
            warn(`yandex adapter retry ${attempt + 1}/${retries} for ${args[0]}: ${e.message}`);
            await new Promise((r) => setTimeout(r, 700));
          }
        }
      }
      throw lastErr;
    });
  }

  /**
   * Searches the provider. `kind` is track | album | artist | playlist.
   * @param {string} query
   * @param {number} [limit]
   * @param {string} [kind]
   * @param {number} [page]
   */
  function search(query, limit = 25, kind = 'track', page = 0) {
    const key = `${query}::${limit}::${kind}::${page}`;
    const cached = cache.search.get(key);
    if (cached && Date.now() - cached.at < LIST_CACHE_TTL_MS) return Promise.resolve(cached.data);
    return run(['search', query, '--limit', String(limit), '--type', kind, '--page', String(page)]).then((data) => {
      cache.search.set(key, { at: Date.now(), data });
      return data;
    });
  }

  /**
   * Caches a provider list response for a short TTL.
   * @param {string} key
   * @param {() => Promise<any>} fn
   * @returns {Promise<any>}
   */
  /** @type {Map<string, Promise<any>>} */
  const inflightLists = new Map();

  function cachedList(key, fn) {
    const hit = cache.lists.get(key);
    if (hit && Date.now() - hit.at < LIST_CACHE_TTL_MS) return Promise.resolve(hit.data);
    // Concurrent requests for the same list share one adapter run.
    if (inflightLists.has(key)) return inflightLists.get(key);
    const promise = fn()
      .then((data) => {
        cache.lists.set(key, { at: Date.now(), data });
        return data;
      })
      .finally(() => inflightLists.delete(key));
    inflightLists.set(key, promise);
    return promise;
  }

  function liked(offset = 0, limit = 50) {
    return cachedList(`liked:${offset}:${limit}`, () => run(['liked', '--offset', String(offset), '--limit', String(limit)]));
  }

  function likedAlbums(offset = 0, limit = 50) {
    return cachedList(`liked-albums:${offset}:${limit}`, () => run(['liked-albums', '--offset', String(offset), '--limit', String(limit)]));
  }

  function likedArtists(offset = 0, limit = 50) {
    return cachedList(`liked-artists:${offset}:${limit}`, () => run(['liked-artists', '--offset', String(offset), '--limit', String(limit)]));
  }

  function likedPlaylists(offset = 0, limit = 50) {
    return cachedList(`liked-playlists:${offset}:${limit}`, () => run(['liked-playlists', '--offset', String(offset), '--limit', String(limit)]));
  }

  function playlists(offset = 0, limit = 50) {
    return cachedList(`playlists:${offset}:${limit}`, () => run(['playlists', '--offset', String(offset), '--limit', String(limit)]));
  }

  /** @type {Map<string, { at: number, data: any }>} */
  const waveCache = new Map();
  /** Track ids issued by rotor sessions (base id and full id -> station). */
  const waveIssued = new Map();
  /**
   * My Wave tracks for a station. The station returns a fresh personal batch
   * on every call, so only a very short cache is kept.
   * @param {number} [limit]
   * @param {string} [station]
   */
  function wave(limit = 10, station = 'user:onyourwave') {
    const key = `${station}:${limit}`;
    const hit = waveCache.get(key);
    if (hit && Date.now() - hit.at < 15_000) return Promise.resolve(hit.data);
    return run(['wave', '--station', station, '--limit', String(limit)]).then((data) => {
      waveCache.set(key, { at: Date.now(), data });
      registerWaveTracks(data, station);
      return data;
    });
  }

  /** Remember which rotor session issued each track (feedback routing). */
  function registerWaveTracks(data, station) {
    const tracks = Array.isArray(data?.tracks) ? data.tracks : [];
    for (const t of tracks) {
      const raw = String(t?.id ?? t?.track_id ?? '');
      if (!raw) continue;
      waveIssued.set(raw, station);
      waveIssued.set(raw.split(':')[0], station);
    }
    // Bound the map: keep the most recently issued ~1000 ids.
    while (waveIssued.size > 1000) waveIssued.delete(waveIssued.keys().next().value);
  }

  /** Station whose rotor session issued this track, or null. */
  function waveStationOf(trackId) {
    const raw = String(trackId ?? '');
    return waveIssued.get(raw) || waveIssued.get(raw.split(':')[0]) || null;
  }

  function isWaveTrack(trackId) {
    return waveStationOf(trackId) !== null;
  }

  /**
   * Rotor feedback for a real playback event (started|finished|skip).
   * Fire-and-forget: failures are logged by the adapter (stderr) and deduped
   * there; playback must never break because feedback failed.
   * @param {'started'|'finished'|'skip'} event
   * @param {string} trackId
   * @param {number} playedSeconds
   */
  function waveFeedback(event, trackId, playedSeconds = 0) {
    if (!enabled) return Promise.resolve(null);
    const station = waveStationOf(trackId);
    const args = ['wave-feedback', event, String(trackId), '--played', String(Number(playedSeconds) || 0)];
    if (station) args.push('--station', station);
    return run(args, { retries: 0 }).catch(() => null);
  }

  /**
   * Selectable wave presets (contexts + station catalog), paginated.
   * @param {number} [offset]
   * @param {number} [limit]
   */
  function wavePresets(offset = 0, limit = 50) {
    return cachedList(`wave-presets:${offset}:${limit}`, () => run(['wave-presets', '--offset', String(offset), '--limit', String(limit)]));
  }

  /** Reshuffles My Wave seeds and drops cached wave batches. */
  function waveShake() {
    return run(['wave-shake']).then((data) => {
      waveCache.clear();
      return data;
    });
  }

  function collection(limit = 25) {
    return cachedList(`collection:${limit}`, () => run(['collection', '--limit', String(limit)]));
  }

  function personal(limit = 20) {
    return cachedList(`personal:${limit}`, () => run(['personal', '--limit', String(limit)]));
  }

  function discovery(limit = 20) {
    return cachedList(`discovery:${limit}`, () => run(['discovery', '--limit', String(limit)]));
  }

  /**
   * Genre tree (top genres + subgenres) joined with playable wave presets.
   * @returns {Promise<{genres: Array<{id: string, title: string, presetId: string|null, subs: Array<{id: string, title: string, presetId: string|null}>}>}>}
   */
  function genres() {
    return cachedList('genres', () => run(['genres'], { timeoutMs: 60_000 }));
  }

  /**
   * Track metadata (title/artist/album/cover) without resolving a stream.
   * @param {string} trackId
   */
  function trackInfo(trackId) {
    return cachedList(`track-info:${trackId}`, () => run(['track-info', trackId]));
  }

  function history(offset = 0, limit = 50) {
    return cachedList(`history:${offset}:${limit}`, () => run(['history', '--offset', String(offset), '--limit', String(limit)]));
  }

  function newReleases(offset = 0, limit = 50) {
    return cachedList(`new-releases:${offset}:${limit}`, () => run(['new-releases', '--offset', String(offset), '--limit', String(limit)]));
  }

  function chart(offset = 0, limit = 50) {
    return cachedList(`chart:${offset}:${limit}`, () => run(['chart', '--offset', String(offset), '--limit', String(limit)]));
  }

  function playlist(id, offset = 0, limit = 100) {
    return cachedList(`playlist:${id}:${offset}:${limit}`, () => run(['playlist', id, '--offset', String(offset), '--limit', String(limit)]));
  }

  function album(id, offset = 0, limit = 100) {
    return cachedList(`album:${id}:${offset}:${limit}`, () => run(['album', id, '--offset', String(offset), '--limit', String(limit)]));
  }

  function artist(id, offset = 0, limit = 50) {
    return cachedList(`artist:${id}:${offset}:${limit}`, () => run(['artist', id, '--offset', String(offset), '--limit', String(limit)]));
  }

  function resolve(trackId) {
    const cached = cache.track.get(trackId);
    if (cached && Date.now() - cached.at < TRACK_CACHE_TTL_MS) {
      return { promise: Promise.resolve(cached.data), release: () => {} };
    }
    let entry = inflight.get(trackId);
    if (!entry) {
      const e = { holders: 0 };
      // WiiM opens several connections per track; resolve once and share the result.
      e.promise = (async () => {
        try {
          const data = await run(['resolve', trackId], { shouldRun: () => e.holders > 0 });
          cache.track.set(trackId, { at: Date.now(), data });
          return data;
        } finally {
          inflight.delete(trackId);
        }
      })();
      inflight.set(trackId, e);
      entry = e;
    }
    entry.holders++;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        entry.holders--;
      }
    };
    return { promise: entry.promise, release };
  }

  /**
   * Drops a cached resolved track (e.g. after an expired URL).
   * @param {string} trackId
   */
  /** Drops cached like lists and the wave batch after a like/unlike. */
  function invalidateLikes() {
    for (const key of Array.from(cache.lists.keys())) {
      if (key.startsWith('liked')) cache.lists.delete(key);
    }
    waveCache.clear();
  }

  /**
   * Adds a track to the user's Yandex Music likes.
   * @param {string} trackId
   */
  function like(trackId) {
    return run(['like', trackId]).then((d) => {
      invalidateLikes();
      return d;
    });
  }

  /**
   * Removes a track from the user's Yandex Music likes.
   * @param {string} trackId
   */
  function unlike(trackId) {
    return run(['unlike', trackId]).then((d) => {
      invalidateLikes();
      return d;
    });
  }

  function invalidate(trackId) {
    cache.track.delete(trackId);
  }

  /**
   * Diagnostic counters for the admin panel.
   * @returns {Record<string, any>}
   */
  function stats() {
    return {
      enabled,
      activeChildren: activeChildren.size,
      queued: false,
      cachedTracks: cache.track.size,
      inflightTracks: inflight.size,
    };
  }

  /**
   */
  function shutdown() {
    for (const child of activeChildren) {
      try {
        child.kill('SIGKILL');
      } catch {}
    }
    activeChildren.clear();
  }

  return { id: 'yandex', enabled, search, liked, likedAlbums, likedArtists, likedPlaylists, playlists, playlist, album, artist, history, newReleases, chart, wave, wavePresets, waveShake, waveFeedback, isWaveTrack, collection, personal, discovery, genres, trackInfo, like, unlike, resolve, invalidate, stats, shutdown };
}
