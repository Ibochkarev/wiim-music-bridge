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
 * Persisted listening progress per album (audiobooks first): last track and
 * position, so playback can offer "continue" on the album page. Stored as
 * one JSON file in the data dir, mirroring the lossless station store.
 *
 * @param {{ dataDir: string, log?: Function }} deps
 */
export function createProgressStore({ dataDir, log }) {
  const file = path.join(dataDir, 'album-progress.json');
  /** @type {Record<string, { trackId: string, positionSec: number, updatedAt: string }>} */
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
   * @param {string} albumId
   * @returns {{ trackId: string, positionSec: number, updatedAt: string } | null}
   */
  function get(albumId) {
    const entry = books[String(albumId)];
    return entry ? { ...entry } : null;
  }

  /**
   * @param {string} albumId
   * @param {{ trackId: string, positionSec: number }} data
   */
  function set(albumId, data) {
    if (!albumId || !data?.trackId) return;
    books[String(albumId)] = {
      trackId: String(data.trackId),
      positionSec: Math.max(0, Math.floor(Number(data.positionSec) || 0)),
      updatedAt: new Date().toISOString(),
    };
    save();
  }

  return { get, set, file };
}
