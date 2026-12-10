import { parseStationCatalog, bestDirectStream } from './catalog-parser.mjs';

const SITE_URL = 'https://www.radiorecord.ru/';
const API_URL = 'https://app-api.radiorecord.ru/api';
const CATALOG_TTL_MS = 10 * 60_000;
const EPISODES_TTL_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

/**
 * Radio Record provider: official station catalog (site HTML), podcasts and
 * episodes (official API), stream resolution for stations and episodes.
 *
 * @param {{ log?: Function, fetchImpl?: typeof fetch }} [deps]
 */
export function createRadioRecord({ log, fetchImpl = fetch } = {}) {
  /** @type {{ at: number, stations: any[] }} */
  let catalog = { at: 0, stations: [] };
  /** @type {Map<string, { at: number, episodes: any[] }>} */
  const episodesCache = new Map();
  /** @type {{ at: number, podcasts: any[] }} */
  let podcastsCache = { at: 0, podcasts: [] };

  /** @param {string} url */
  async function get(url) {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'WiiM-Music-Bridge' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Radio Record: HTTP ${res.status} for ${url}`);
    return res;
  }

  /**
   * Official station catalog parsed from radiorecord.ru.
   * @param {{ refresh?: boolean }} [options]
   * @returns {Promise<any[]>}
   */
  async function stations({ refresh = false } = {}) {
    if (!refresh && catalog.stations.length && Date.now() - catalog.at < CATALOG_TTL_MS) return catalog.stations;
    try {
      const html = await (await get(SITE_URL)).text();
      const parsed = parseStationCatalog(html);
      if (!parsed.length) throw new Error('Radio Record: station catalog not recognized');
      catalog = { at: Date.now(), stations: parsed };
      if (log) log(`[RadioRecord] catalog refreshed: ${parsed.length} stations`);
    } catch (error) {
      // Upstream outage: keep the last good catalog visible instead of an error.
      if (catalog.stations.length) {
        if (log) log(`[RadioRecord] refresh failed, using ${catalog.stations.length} cached stations: ${error.message}`);
        return catalog.stations;
      }
      throw error;
    }
    return catalog.stations;
  }

  /** Unique station categories from the catalog. @returns {Promise<Array<{ id: string, name: string }>>} */
  async function categories() {
    const all = await stations();
    /** @type {Map<string, string>} */
    const map = new Map();
    for (const station of all) for (const category of station.categories || []) map.set(category.id, category.name);
    return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** @returns {Promise<any[]>} */
  async function podcasts() {
    if (podcastsCache.podcasts.length && Date.now() - podcastsCache.at < CATALOG_TTL_MS) return podcastsCache.podcasts;
    try {
      const data = await (await get(`${API_URL}/podcasts/`)).json();
      podcastsCache = { at: Date.now(), podcasts: data.result || [] };
    } catch (error) {
      if (podcastsCache.podcasts.length) {
        if (log) log(`[RadioRecord] podcast refresh failed, using cached list: ${error.message}`);
        return podcastsCache.podcasts;
      }
      throw error;
    }
    return podcastsCache.podcasts;
  }

  /**
   * Episodes (finite audio) of one podcast.
   * @param {string} podcastId
   * @returns {Promise<any[]>}
   */
  async function podcastEpisodes(podcastId) {
    const key = String(podcastId);
    const cached = episodesCache.get(key);
    if (cached && Date.now() - cached.at < EPISODES_TTL_MS) return cached.episodes;
    let episodes;
    try {
      const data = await (await get(`${API_URL}/podcast/?id=${encodeURIComponent(key)}`)).json();
      const tracks = (data.result && data.result.tracks) || [];
      episodes = tracks.map((track) => ({
        id: String(track.id),
        podcastId: key,
        title: track.song || `Episode ${track.id}`,
        artist: track.artist || '',
        url: track.link || null,
        cover: track.image600 || track.image100 || null,
        createdAt: track.created_at ? new Date(Number(track.created_at) * 1000).toISOString() : null,
        tracklist: track.playlist || '',
      }));
      episodesCache.set(key, { at: Date.now(), episodes });
    } catch (error) {
      if (cached && cached.episodes.length) {
        if (log) log(`[RadioRecord] episode refresh failed, using cached list: ${error.message}`);
        return cached.episodes;
      }
      throw error;
    }
    return episodes;
  }

  /**
   * Resolves a stream item:
   *   station:<stationId>          infinite radio
   *   episode:<podcastId>:<trackId> finite audio
   * @param {string} itemId
   * @returns {Promise<{ url: string, mime: string, title: string, infinite: boolean }>}
   */
  async function resolve(itemId) {
    const id = String(itemId);
    if (id.startsWith('station:')) {
      const stationId = id.slice('station:'.length);
      const station = (await stations()).find((s) => s.id === stationId || s.slug === stationId);
      if (!station) throw new Error('Radio Record station not found');
      const stream = bestDirectStream(station);
      if (!stream) throw new Error('Radio Record: no direct stream (HLS only)');
      return { url: stream.url, mime: stream.mime, title: station.name, infinite: true };
    }
    const match = /^episode:(\d+):(\d+)$/.exec(id);
    if (match) {
      const episodes = await podcastEpisodes(match[1]);
      const episode = episodes.find((e) => e.id === match[2]);
      if (!episode || !episode.url) throw new Error('Radio Record episode not found');
      return { url: episode.url, mime: 'audio/mpeg', title: episode.title, infinite: false };
    }
    throw new Error('Unknown Radio Record item');
  }

  /** @param {any} station @returns {{ url: string, mime: string } | null} */
  function bestStream(station) {
    return bestDirectStream(station);
  }

  return { stations, categories, podcasts, podcastEpisodes, bestStream, resolve };
}
