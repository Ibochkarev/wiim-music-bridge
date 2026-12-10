import { parseTop100 } from './catalog-parser.mjs';

const SITE_URL = 'https://promodj.com';
const CACHE_TTL_MS = 10 * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

/**
 * PromoDJ provider: Top 100 mixes from the official site (the public API has
 * no catalog methods). Audio URLs are signed download links that redirect to
 * a CDN; they are re-read from the catalog when they expire.
 *
 * @param {{ log?: Function, fetchImpl?: typeof fetch }} [deps]
 */
export function createPromoDJ({ log, fetchImpl = fetch } = {}) {
  /** @type {Map<string, { at: number, mixes: any[] }>} */
  const caches = new Map();
  /** @type {Map<string, { at: number, cover: string|null }>} */
  const detailsCache = new Map();

  /** @param {string} url */
  async function get(url) {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'WiiM-Music-Bridge' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`PromoDJ: HTTP ${res.status} for ${url}`);
    return res;
  }

  /**
   * Top 100 mixes for a period.
   * @param {{ period?: string, refresh?: boolean }} [options]
   * @returns {Promise<any[]>}
   */
  async function top100({ period = '1y', refresh = false } = {}) {
    const key = String(period);
    const cached = caches.get(key);
    if (!refresh && cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.mixes;
    const html = await (await get(`${SITE_URL}/top100/mixes/${encodeURIComponent(key)}`)).text();
    const mixes = parseTop100(html);
    if (!mixes.length) throw new Error('PromoDJ: mix catalog not recognized');
    caches.set(key, { at: Date.now(), mixes });
    if (log) log(`[PromoDJ] catalog refreshed: ${mixes.length} mixes (${key})`);
    return mixes;
  }

  /**
   * @param {string} id
   * @returns {Promise<any|null>}
   */
  async function mix(id) {
    for (const period of ['1y', '1m']) {
      try {
        const found = (await top100({ period })).find((m) => m.id === String(id));
        if (found) return found;
      } catch {}
    }
    return null;
  }

  /**
   * Extra mix metadata from its page (currently the og:image cover).
   * @param {string} id
   * @returns {Promise<{ cover: string|null }>}
   */
  async function mixDetails(id) {
    const key = String(id);
    const cached = detailsCache.get(key);
    if (cached && Date.now() - cached.at < 30 * 60_000) return { cover: cached.cover };
    const found = await mix(key);
    if (!found) throw new Error('PromoDJ mix not found');
    const html = await (await get(found.pageUrl)).text();
    const cover = (/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i.exec(html) || [])[1] || null;
    detailsCache.set(key, { at: Date.now(), cover });
    return { cover };
  }

  /**
   * @param {string} itemId mix id
   * @returns {Promise<{ url: string, mime: string, title: string, infinite: boolean }>}
   */
  async function resolve(itemId) {
    const found = await mix(itemId);
    if (!found) throw new Error('PromoDJ mix not found');
    if (!found.downloadUrl) throw new Error('PromoDJ: no downloadable audio for this mix');
    return { url: found.downloadUrl, mime: 'audio/mpeg', title: found.title, infinite: false };
  }

  return { top100, mix, mixDetails, resolve };
}
