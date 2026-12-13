import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const ALLOWED_FIELDS = ['name', 'description', 'genre', 'country', 'site', 'url', 'logo', 'expectedFormat'];

/**
 * Persists user-defined Lossless Radio stations as JSON (atomic writes).
 * @param {{ dataDir: string, log?: Function }} deps
 */
export function createStationStore({ dataDir, log }) {
  const file = path.join(dataDir, 'lossless-stations.json');
  /** @type {{ version: number, stations: any[], favorites: string[] }} */
  let state = { version: 1, stations: [], favorites: [] };
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data && Array.isArray(data.stations)) state = { version: data.version || 1, stations: data.stations, favorites: Array.isArray(data.favorites) ? data.favorites : [] };
  } catch {}
  // Migrate legacy per-station favorite flags into the id list.
  for (const s of state.stations) {
    if (s.favorite && !state.favorites.includes(s.id)) state.favorites.push(s.id);
  }

  function save() {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
      fs.renameSync(tmp, file);
    } catch (e) {
      if (log) log('Station store write failed:', e.message);
    }
  }

  /** @param {any} input */
  function sanitize(input) {
    /** @type {Record<string, any>} */
    const out = {};
    for (const field of ALLOWED_FIELDS) {
      const value = input[field];
      if (value === undefined || value === null) continue;
      out[field] = String(value).slice(0, field === 'description' ? 500 : 300);
    }
    return out;
  }

  function list() {
    return state.stations.map((s) => ({ ...s }));
  }

  /** @param {string} id */
  function get(id) {
    const station = state.stations.find((s) => s.id === id);
    return station ? { ...station } : null;
  }

  /** @param {any} input */
  function add(input) {
    if (!input || !input.url || !input.name) throw new Error('name and url are required');
    const station = {
      id: randomUUID().slice(0, 8),
      source: 'user',
      favorite: false,
      enabled: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...sanitize(input),
    };
    state.stations.push(station);
    save();
    return { ...station };
  }

  /** @param {string} id @param {any} patch */
  function update(id, patch) {
    const station = state.stations.find((s) => s.id === id);
    if (!station) throw new Error('Station not found');
    Object.assign(station, sanitize(patch || {}), patch?.probe !== undefined ? { probe: patch.probe } : {}, patch?.quality !== undefined ? { quality: patch.quality } : {}, patch?.wiim !== undefined ? { wiim: patch.wiim } : {}, patch?.checkedAt !== undefined ? { checkedAt: patch.checkedAt } : {}, { updatedAt: new Date().toISOString() });
    save();
    return { ...station };
  }

  /** @param {string} id */
  function remove(id) {
    const index = state.stations.findIndex((s) => s.id === id);
    if (index === -1) throw new Error('Station not found');
    state.stations.splice(index, 1);
    state.favorites = state.favorites.filter((f) => f !== id);
    save();
  }

  /** @param {string} id @param {boolean} favorite */
  function setFavorite(id, favorite) {
    const fav = Boolean(favorite);
    const idx = state.favorites.indexOf(id);
    if (fav && idx === -1) state.favorites.push(id);
    if (!fav && idx !== -1) state.favorites.splice(idx, 1);
    const station = state.stations.find((s) => s.id === id);
    if (station) {
      station.favorite = fav;
      station.updatedAt = new Date().toISOString();
      save();
      return { ...station };
    }
    save();
    return { id, favorite: fav };
  }

  /** @param {string} id */
  function isFavorite(id) {
    if (state.favorites.includes(id)) return true;
    return Boolean(state.stations.find((s) => s.id === id)?.favorite);
  }

  return { list, get, add, update, remove, setFavorite, isFavorite, file };
}
