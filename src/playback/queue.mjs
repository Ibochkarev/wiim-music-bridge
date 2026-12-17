import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

/**
 * Server-side playback queue. It is the source of truth for "what next" in the
 * Web UI; the WiiM device remains the source of truth for "what is playing".
 *
 * @param {{ cacheDir: string, events?: { broadcast: (event: string, data: any) => void }, log?: Function }} deps
 */
export function createQueue({ cacheDir, events, log }) {
  const file = path.join(cacheDir, 'queue.json');
  /** @type {any[]} */
  let items = [];
  let currentIndex = -1;

  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(data.items)) items = data.items;
    if (Number.isInteger(data.currentIndex)) currentIndex = data.currentIndex;
  } catch {}

  function persist() {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ items, currentIndex }));
    } catch (e) {
      if (log) log('Queue persist failed:', e.message);
    }
  }

  function snapshot() {
    return { ok: true, items: items.map((i) => ({ ...i })), currentIndex };
  }

  function emit() {
    persist();
    if (events) events.broadcast('queue', snapshot());
  }

  /**
   * @param {{ provider?: string, trackId: string, title: string, artist?: string, album?: string, cover?: string|null, durationSec?: number|null, waveStation?: string, zvukWave?: any }} item
   */
  function add(item) {
    // Catalog fields first: the queue's own id must stay unique even when the
    // same track is added twice (ids are Vue keys and removal handles).
    const entry = { ...item, id: randomUUID().slice(0, 8), provider: item.provider || 'yandex' };
    items.push(entry);
    emit();
    return entry;
  }

  /**
   * Replaces the whole queue with a catalog list (album/playlist playback)
   * and positions the cursor at startIndex. Items without trackId/title are
   * skipped; startIndex is clamped to the filtered list.
   * @param {any[]} list
   * @param {number} [startIndex]
   */
  function replaceAll(list, startIndex = 0) {
    const valid = (Array.isArray(list) ? list : []).filter((i) => i && i.trackId && i.title);
    items = valid.map((item) => ({ ...item, id: randomUUID().slice(0, 8), provider: item.provider || 'yandex' }));
    currentIndex = items.length ? Math.max(0, Math.min(items.length - 1, Number(startIndex) || 0)) : -1;
    emit();
    return snapshot();
  }

  /** @param {string} id */
  function remove(id) {
    const idx = items.findIndex((x) => x.id === id);
    if (idx === -1) throw new Error('Queue item not found');
    items.splice(idx, 1);
    if (currentIndex === idx) currentIndex = -1;
    else if (currentIndex > idx) currentIndex--;
    emit();
  }

  /**
   * @param {string} id
   * @param {number} toIndex
   */
  function move(id, toIndex) {
    const idx = items.findIndex((x) => x.id === id);
    if (idx === -1) throw new Error('Queue item not found');
    const target = Math.max(0, Math.min(items.length - 1, Number(toIndex) || 0));
    const [entry] = items.splice(idx, 1);
    items.splice(target, 0, entry);
    if (currentIndex === idx) currentIndex = target;
    else if (idx < currentIndex && target >= currentIndex) currentIndex--;
    else if (idx > currentIndex && target <= currentIndex) currentIndex++;
    emit();
  }

  function clear() {
    items = [];
    currentIndex = -1;
    emit();
  }

  /** @param {number} index */
  function setCurrent(index) {
    currentIndex = Number(index);
    persist();
  }

  /** @returns {any|null} */
  function current() {
    return items[currentIndex] || null;
  }

  /** @returns {number} -1 when the queue is finished */
  function nextIndex() {
    return currentIndex + 1 < items.length ? currentIndex + 1 : -1;
  }

  /** @returns {number} */
  function prevIndex() {
    return currentIndex - 1 >= 0 ? currentIndex - 1 : -1;
  }

  /**
   * Keeps the queue cursor aligned with the track the renderer is playing.
   * @param {string} trackId
   */
  function syncFromUri(trackId) {
    const idx = items.findIndex((x) => String(x.trackId) === String(trackId));
    if (idx !== -1 && idx !== currentIndex) {
      currentIndex = idx;
      persist();
      if (events) events.broadcast('queue', snapshot());
    }
  }

  return { snapshot, add, remove, move, clear, replaceAll, setCurrent, current, nextIndex, prevIndex, syncFromUri };
}
