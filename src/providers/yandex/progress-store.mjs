import fs from 'node:fs';
import path from 'node:path';

/**
 * Extracts the Yandex track id from a stream URI of the form
 * `/yandex/stream/<trackId>` (the same shape the playback state parses).
 * Returns null for radio/podcast/other URIs — the progress tracker uses
 * this to avoid attributing a radio position to a stale queue item.
 *
 * @param {string} [uri]
 * @returns {string|null}
 */
export function playingYandexTrackId(uri) {
  const m = /\/yandex\/stream\/([^/?#]+)/.exec(String(uri || ''));
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

/**
 * Extracts a podcast episode id (`<showId>:<key>`) from a radio-proxy URI
 * of the form `/stream/podcasts/<episodeId>`.
 *
 * @param {string} [uri]
 * @returns {string|null}
 */
export function playingPodcastEpisodeId(uri) {
  const m = /\/stream\/podcasts\/([^/?#]+)/.exec(String(uri || ''));
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

/**
 * Persisted listening progress per album (audiobooks first): last track and
 * position, so playback can offer "continue" on the album page. Stored as
 * one JSON file in the data dir, mirroring the lossless station store.
 * The same factory serves podcast episode progress with a different file.
 *
 * @param {{ dataDir: string, log?: Function, fileName?: string }} deps
 */
export function createProgressStore({ dataDir, log, fileName = 'album-progress.json' }) {
  const file = path.join(dataDir, fileName);
  /** @type {Record<string, { trackId: string, positionSec: number, updatedAt: string, title?: string, cover?: string, showId?: string }>} */
  let books = {};
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data && typeof data === 'object' && data.books && typeof data.books === 'object') books = data.books;
  } catch {}

  function save() {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, books }, null, 2));
      fs.renameSync(tmp, file);
    } catch (e) {
      if (log) log('Progress store write failed:', e.message);
    }
  }

  /**
   * @param {string} key album id or podcast episode id
   * @returns {{ trackId: string, positionSec: number, updatedAt: string, title?: string, cover?: string, showId?: string } | null}
   */
  function get(key) {
    const entry = books[String(key)];
    return entry ? { ...entry } : null;
  }

  /**
   * @param {string} key album id or podcast episode id
   * @param {{ trackId: string, positionSec: number, title?: string, cover?: string, showId?: string }} data
   */
  function set(key, data) {
    if (!key || !data?.trackId) return;
    const entry = {
      trackId: String(data.trackId),
      positionSec: Math.max(0, Math.floor(Number(data.positionSec) || 0)),
      updatedAt: new Date().toISOString(),
    };
    if (data.title) entry.title = String(data.title).slice(0, 300);
    if (data.cover) entry.cover = String(data.cover).slice(0, 500);
    if (data.showId) entry.showId = String(data.showId).slice(0, 100);
    books[String(key)] = entry;
    save();
  }

  /** All entries, most recently updated first. @returns {Array<any>} */
  function list() {
    return Object.entries(books)
      .map(([key, entry]) => ({ key, ...entry }))
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }

  return { get, set, list, file };
}
