import fs from 'node:fs';
import path from 'node:path';
import { probeUrl } from '../../streaming/probe.mjs';

const curated = JSON.parse(fs.readFileSync(new URL('./curated.json', import.meta.url), 'utf8'));

/** Quality buckets, highest first. */
export const QUALITY_BUCKETS = ['hi-res-192', 'hi-res-96', 'hi-res-48', 'lossless-24', 'lossless-other', 'cd-quality'];

/**
 * Maps probe parameters to a quality bucket.
 * @param {{ sampleRate?: number, bitDepth?: number } | null | undefined} probe
 * @returns {string|null}
 */
export function qualityBucket(probe) {
  const rate = Number(probe?.sampleRate || 0);
  const bits = Number(probe?.bitDepth || 0);
  if (!rate || !bits) return null;
  if (bits >= 24 && rate >= 176400) return 'hi-res-192';
  if (bits >= 24 && rate >= 88200) return 'hi-res-96';
  if (bits >= 24 && rate >= 48000) return 'hi-res-48';
  if (bits >= 24 && rate >= 44100) return 'lossless-24';
  if (bits === 16 && rate === 44100) return 'cd-quality';
  if (bits >= 16 && rate > 44100) return 'lossless-other';
  return null;
}

/**
 * Short resolution text, e.g. "24/48".
 * @param {{ sampleRate?: number, bitDepth?: number } | null | undefined} probe
 * @returns {string}
 */
export function resolutionText(probe) {
  const rate = Number(probe?.sampleRate || 0);
  const bits = Number(probe?.bitDepth || 0);
  if (!rate) return '—';
  return `${bits || '?'}/${Math.round(rate / 1000)}`;
}

/** @type {Array<[string, RegExp]>} */
const GENRE_MATCHERS = [
  ['jazz', /jazz|blues|swing/i],
  ['classical', /classic|opera|symph|chamber/i],
  ['trance', /trance/i],
  ['dance', /dance|house|edm/i],
  ['electronic', /electronic|techno|progressive|ambient|chill|downtempo|electro|minimal/i],
  ['rock-pop', /rock|pop|indie|metal|hip|rap|r&b|country|folk/i],
];

/**
 * Maps a free-form genre to a catalog genre category.
 * @param {string} genre
 * @returns {string|null}
 */
export function genreCategory(genre) {
  for (const [id, re] of GENRE_MATCHERS) if (re.test(genre || '')) return id;
  return null;
}

/**
 * Non-empty catalog categories for the UI and DLNA. Favorites are always
 * returned so the client can show its empty state.
 * @param {any[]} stations
 * @returns {Array<{ id: string, kind: 'quality'|'genre'|'favorites', count: number }>}
 */
export function categoriesFor(stations) {
  const out = [];
  for (const key of QUALITY_BUCKETS) {
    const count = stations.filter((s) => qualityBucket(s.probe) === key).length;
    if (count) out.push({ id: key, kind: /** @type {const} */ ('quality'), count });
  }
  for (const key of ['jazz', 'classical', 'trance', 'dance', 'electronic', 'rock-pop']) {
    const count = stations.filter((s) => genreCategory(s.genre) === key).length;
    if (count) out.push({ id: key, kind: /** @type {const} */ ('genre'), count });
  }
  out.push({ id: 'favorites', kind: /** @type {const} */ ('favorites'), count: stations.filter((s) => s.favorite).length });
  return out;
}

/**
 * Lossless Radio: curated + user stations, quality/genre categories,
 * validation and stream resolution.
 *
 * @param {{ store: any, log?: Function, probe?: (url: string) => Promise<any> }} deps
 */
export function createLosslessRadio({ store, log, probe = probeUrl }) {
  const stationProbe = (url) => probe(url);

  /** @returns {any[]} Stations sorted by verified quality (best first), then name. */
  function stations() {
    const rank = (/** @type {any} */ s) => {
      const b = qualityBucket(s.probe);
      return b ? QUALITY_BUCKETS.indexOf(b) : QUALITY_BUCKETS.length;
    };
    return [...curated, ...store.list()]
      .map((s) => ({ ...s, favorite: store.isFavorite(s.id) }))
      .sort((a, b) => rank(a) - rank(b) || String(a.name).localeCompare(String(b.name)));
  }

  /** @param {string} id */
  function get(id) {
    return stations().find((s) => s.id === id) ?? null;
  }

  /**
   * Validates a station URL (SSRF-safe probe) and persists the result for
   * user stations.
   * @param {string} id
   */
  async function validate(id) {
    const station = get(id);
    if (!station) throw new Error('Station not found');
    const result = await stationProbe(station.url);
    const patch = {
      probe: { ...result.format, mime: result.contentType || undefined },
      quality: result.format.codec === 'flac' || result.format.codec === 'pcm' ? 'lossless-verified' : result.format.codec === 'mp3' || result.format.codec === 'aac' ? 'lossy' : 'unknown',
      checkedAt: new Date().toISOString(),
      available: result.ok,
    };
    if (station.source === 'user') return store.update(id, patch);
    Object.assign(station, patch);
    return { ...station };
  }

  /**
   * Stream descriptor for the renderer.
   * @param {string} id
   * @returns {{ url: string, mime: string, title: string, codec: string|null, sampleRate: number|null, bitDepth: number|null }}
   */
  function resolve(id) {
    const station = get(id);
    if (!station) throw new Error('Station not found');
    return {
      url: station.url,
      mime: station.probe?.mime || 'audio/mpeg',
      title: station.name,
      codec: station.probe?.codec ?? null,
      sampleRate: station.probe?.sampleRate ?? null,
      bitDepth: station.probe?.bitDepth ?? null,
    };
  }

  /** @param {string} category e.g. "hi-res-96", "jazz", "favorites" */
  function byCategory(category) {
    if (!category) return stations();
    if (category === 'favorites') return stations().filter((s) => s.favorite);
    if (QUALITY_BUCKETS.includes(category)) return stations().filter((s) => qualityBucket(s.probe) === category);
    return stations().filter((s) => genreCategory(s.genre) === category);
  }

  /** Max verified resolution across the catalog, for the summary block. */
  function summary() {
    const all = stations();
    const bestStation = all.find((s) => qualityBucket(s.probe) !== null) || null;
    const best = bestStation ? qualityBucket(bestStation.probe) : null;
    return {
      best,
      bestText: bestStation ? resolutionText(bestStation.probe) : null,
      stations: all.length,
      lossless: all.filter((s) => qualityBucket(s.probe)).length,
    };
  }

  /** @param {string} id @param {boolean} favorite */
  function setFavorite(id, favorite) {
    if (!get(id)) throw new Error('Station not found');
    store.setFavorite(id, favorite);
    return { ...get(id), favorite: store.isFavorite(id) };
  }

  /** @returns {Array<{ id: string, kind: string, count: number }>} */
  function categories() {
    return categoriesFor(stations());
  }

  return { stations, get, validate, resolve, byCategory, categories, summary, setFavorite, probeUrl: stationProbe };
}
