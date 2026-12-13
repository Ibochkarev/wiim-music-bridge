import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

/**
 * Persists user-added podcast RSS feeds as JSON (atomic writes), mirroring
 * the lossless station store. Custom feeds are merged into the podcast
 * provider alongside the built-in catalog.
 *
 * @param {{ dataDir: string, log?: Function }} deps
 */
export function createFeedStore({ dataDir, log }) {
  const file = path.join(dataDir, 'podcast-feeds.json');
  /** @type {{ version: number, feeds: Array<{ id: string, title: string, url: string, custom?: boolean, createdAt?: string }> }} */
  let state = { version: 1, feeds: [] };
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data && Array.isArray(data.feeds)) state = { version: data.version || 1, feeds: data.feeds };
  } catch {}

  function save() {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
      fs.renameSync(tmp, file);
    } catch (e) {
      if (log) log('Podcast feed store write failed:', e.message);
    }
  }

  function list() {
    return state.feeds.map((f) => ({ ...f }));
  }

  /** @param {string} id */
  function get(id) {
    const feed = state.feeds.find((f) => f.id === id);
    return feed ? { ...feed } : null;
  }

  /**
   * @param {{ title?: string, url: string }} input
   * @returns {any} the stored (or existing duplicate) feed
   */
  function add(input) {
    const url = String(input?.url || '').trim();
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error('invalid feed url');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('feed url must be http(s)');
    const existing = state.feeds.find((f) => f.url === url);
    if (existing) return { ...existing };
    const feed = {
      id: `custom-${randomUUID().slice(0, 8)}`,
      title: String(input.title || '').trim().slice(0, 200) || url,
      url,
      custom: true,
      createdAt: new Date().toISOString(),
    };
    state.feeds.push(feed);
    save();
    return { ...feed };
  }

  /** @param {string} id */
  function remove(id) {
    const index = state.feeds.findIndex((f) => f.id === id);
    if (index === -1) throw new Error('Feed not found');
    state.feeds.splice(index, 1);
    save();
  }

  return { list, get, add, remove, file };
}
