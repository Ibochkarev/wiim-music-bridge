import { spawn } from 'node:child_process';
import { warn } from '../../utils/log.mjs';

const TRACK_CACHE_TTL_MS = 5 * 60_000; // Yandex URLs are signed and may expire.
const LIST_CACHE_TTL_MS = 60_000;

// Node side of the Yandex Music provider.
// The Python adapter is the only component that talks to Yandex Music:
//   stdout -> one JSON document
//   stderr -> diagnostics
export function createYandexClient(config) {
  const enabled = Boolean(config.yandexEnabled);
  const cache = { search: new Map(), liked: null, likedAt: 0, track: new Map() };
  const inflight = new Map(); // trackId -> { promise, holders }
  const activeChildren = new Set();

  let queue = Promise.resolve();
  function enqueue(task) {
    const run = queue.then(task, task);
    queue = run.then(
      () => {},
      () => {}
    );
    return run;
  }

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
        if (code !== 0) return reject(new Error((err || out || `exit ${code}`).slice(0, 500)));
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

  async function search(query, limit = 25) {
    const key = `${query}::${limit}`;
    const cached = cache.search.get(key);
    if (cached && Date.now() - cached.at < LIST_CACHE_TTL_MS) return cached.data;
    const data = await run(['search', query, '--limit', String(limit)]);
    cache.search.set(key, { at: Date.now(), data });
    return data;
  }

  async function liked(limit = 50) {
    if (cache.liked && Date.now() - cache.likedAt < LIST_CACHE_TTL_MS) return cache.liked;
    const data = await run(['liked', '--limit', String(limit)]);
    cache.liked = data;
    cache.likedAt = Date.now();
    return data;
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

  function invalidate(trackId) {
    cache.track.delete(trackId);
  }

  function stats() {
    return {
      enabled,
      activeChildren: activeChildren.size,
      queued: false,
      cachedTracks: cache.track.size,
      inflightTracks: inflight.size,
    };
  }

  function shutdown() {
    for (const child of activeChildren) {
      try {
        child.kill('SIGKILL');
      } catch {}
    }
    activeChildren.clear();
  }

  return { enabled, search, liked, resolve, invalidate, stats, shutdown };
}
