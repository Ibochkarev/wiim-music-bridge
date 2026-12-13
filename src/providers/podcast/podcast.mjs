import { createHash } from 'node:crypto';

/**
 * Podcast RSS provider: a small set of publisher feeds (Tiësto's
 * PRISMATIC, the Club Life archive, the weekly A State of Trance radio
 * show, Don Diablo's Hexagon Radio, Radio Record dance shows including
 * «Русский час» and «Колбасный Цех», and Marusya FM).
 * Episodes are finite MP3 files played through the radio proxy
 * (infinite: false) — no transcoding.
 * Feed parsing is intentionally minimal (item/title/enclosure/pubDate/guid/
 * duration) and tolerant of missing fields.
 */

export const PODCAST_FEEDS = [
  { id: 'prismatic', title: 'PRISMATIC by Tiësto', url: 'https://feeds.acast.com/public/shows/clublife-by-tiesto' },
  { id: 'clublife', title: 'CLUBLIFE by Tiësto (archive)', url: 'https://feed.podbean.com/clublife/feed.xml' },
  // The official ASOT interview podcast lives only on Spotify/Anchor domains,
  // which return 403 from RU networks; the weekly ASOT radio show feed below
  // is reachable and playable (MP3 enclosures). mapetr.moe mirrors the same
  // show (Opus enclosures) as a fallback when the primary host is down.
  { id: 'asot', title: 'A State of Trance', url: 'https://miroppb.com/rss', fallbackUrl: 'https://cdn.mapetr.moe/podcast/asot/asot.xml' },
  // Radio Record's Russian-language dance show (DJ Baldin): 320 kbps MP3s.
  { id: 'russkiy-chas', title: 'Русский час — Радио Рекорд', url: 'https://www.radiorecord.ru/rss/45165.xml' },
  // Don Diablo's weekly Hexagon Radio (This Is Distorted): 192 kbps MP3s.
  { id: 'hexagon', title: 'Don Diablo Hexagon Radio', url: 'https://portal-api.thisisdistorted.com/xml/don-diablo-presents-hexagon-radio' },
  // Radio Record dance shows (radiorecord.ru RSS, 320 kbps MP3 enclosures).
  { id: 'record-club-show', title: 'Record Club Show', url: 'https://www.radiorecord.ru/rss/15794.xml' },
  { id: 'record-superchart', title: 'Record Superchart', url: 'https://www.radiorecord.ru/rss/15805.xml' },
  { id: 'record-megamix', title: 'Record Megamix', url: 'https://www.radiorecord.ru/rss/15761.xml' },
  { id: 'record-release', title: 'Record Release', url: 'https://www.radiorecord.ru/rss/15801.xml' },
  { id: 'nejtrino-baur', title: 'Nejtrino & Baur', url: 'https://www.radiorecord.ru/rss/15790.xml' },
  { id: 'gvozd', title: 'Gvozd', url: 'https://www.radiorecord.ru/rss/15767.xml' },
  { id: 'kolbasny-tseh', title: 'Колбасный Цех', url: 'https://www.radiorecord.ru/rss/44151.xml' },
  // Marusya FM (marusya.rus.fm): Disco Marusya dance mixes, TOP-20 chart
  // and Kino po radio in one publisher feed; 320 kbps MP3 enclosures.
  { id: 'marusya-fm', title: 'Маруся FM', url: 'https://marusya.rus.fm/feed/podcast/' },
];

const CACHE_TTL_MS = 10 * 60_000;
const FAIL_TTL_MS = 60_000;
const FETCH_TIMEOUT_MS = 10_000;

/** @param {string} s */
function decodeEntities(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

/** @param {string} block @param {string} tag */
function tagText(block, tag) {
  const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(block);
  return m ? decodeEntities(m[1].trim()) : '';
}

/**
 * Parses iTunes duration ("HH:MM:SS", "MM:SS" or seconds) into seconds.
 * @param {string} raw
 * @returns {number|null}
 */
export function parseDuration(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number(s);
  const parts = s.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/**
 * @param {string} guidish
 * @returns {string} short stable id suffix
 */
export function episodeKey(guidish) {
  return createHash('sha1').update(String(guidish)).digest('hex').slice(0, 12);
}

/**
 * @param {string} xml
 * @param {string} showId
 * @returns {{ title: string, cover: string|null, episodes: Array<{ id: string, title: string, enclosureUrl: string, mime: string, pubDate: string, durationSec: number|null }> }}
 */
export function parsePodcastFeed(xml, showId) {
  const channel = /<channel>([\s\S]*?)<\/channel>/.exec(xml)?.[1] || xml;
  const title = tagText(channel, 'title');
  const image = /<itunes:image[^>]*href="([^"]+)"/.exec(channel)?.[1] || '';
  /** @type {Array<any>} */
  const episodes = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1];
    const enc = /<enclosure[^>]*url="([^"]+)"[^>]*type="([^"]*)"/.exec(block);
    if (!enc) continue;
    const url = decodeEntities(enc[1].trim());
    const guid = tagText(block, 'guid') || url;
    episodes.push({
      id: `${showId}:${episodeKey(guid)}`,
      title: tagText(block, 'title') || 'Episode',
      enclosureUrl: url,
      mime: enc[2] || 'audio/mpeg',
      pubDate: tagText(block, 'pubDate'),
      durationSec: parseDuration(tagText(block, 'itunes:duration')),
    });
  }
  return { title, cover: image || null, episodes };
}

/**
 * @param {{ log?: Function, fetchImpl?: typeof fetch }} [deps]
 */
export function createPodcastProvider({ log, fetchImpl = fetch } = {}) {
  /** @type {Map<string, { at: number, data: any }>} */
  const cache = new Map();
  /** @type {Map<string, { at: number, message: string }>} */
  const failures = new Map();

  /** @param {{ id: string, title: string, url: string, fallbackUrl?: string }} feed */
  async function loadFeed(feed) {
    const hit = cache.get(feed.id);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
    const failed = failures.get(feed.id);
    if (failed && Date.now() - failed.at < FAIL_TTL_MS) throw new Error(failed.message);
    const urls = [feed.url, feed.fallbackUrl].filter(Boolean);
    let lastError = null;
    for (const url of urls) {
      try {
        const res = await fetchImpl(url, {
          headers: { 'User-Agent': 'WiiM-Music-Bridge' },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`podcast feed ${feed.id}: HTTP ${res.status}`);
        const xml = await res.text();
        const data = parsePodcastFeed(xml, feed.id);
        if (!data.episodes.length) throw new Error(`podcast feed ${feed.id}: no episodes parsed`);
        cache.set(feed.id, { at: Date.now(), data });
        failures.delete(feed.id);
        return data;
      } catch (e) {
        lastError = e;
      }
    }
    const message = lastError ? lastError.message : `podcast feed ${feed.id} failed`;
    failures.set(feed.id, { at: Date.now(), message });
    throw lastError || new Error(message);
  }

  async function shows() {
    // Parallel: one slow/dead feed must not delay the others past the
    // Web UI request timeout.
    return Promise.all(
      PODCAST_FEEDS.map(async (feed) => {
        try {
          const data = await loadFeed(feed);
          return {
            id: feed.id,
            title: data.title || feed.title,
            cover: data.cover,
            episodeCount: data.episodes.length,
            url: feed.url,
          };
        } catch (e) {
          if (log) log(`podcast feed ${feed.id} failed:`, e.message);
          return { id: feed.id, title: feed.title, cover: null, episodeCount: 0, url: feed.url, error: e.message };
        }
      }),
    );
  }

  /** @param {string} showId */
  async function episodes(showId) {
    const feed = PODCAST_FEEDS.find((f) => f.id === showId);
    if (!feed) throw new Error(`Unknown podcast show: ${showId}`);
    const data = await loadFeed(feed);
    return data.episodes.map((ep) => ({
      id: ep.id,
      showId,
      title: ep.title,
      date: ep.pubDate,
      durationSec: ep.durationSec,
      mime: ep.mime,
    }));
  }

  /**
   * Radio resolver for /stream/podcasts/<showId>:<key>.
   * @param {string} itemId
   */
  async function resolve(itemId) {
    const sep = String(itemId).indexOf(':');
    const showId = sep >= 0 ? String(itemId).slice(0, sep) : '';
    const feed = PODCAST_FEEDS.find((f) => f.id === showId);
    if (!feed) throw new Error(`Unknown podcast show: ${showId}`);
    const data = await loadFeed(feed);
    const ep = data.episodes.find((e) => e.id === itemId);
    if (!ep) throw new Error('Podcast episode not found');
    return { url: ep.enclosureUrl, mime: ep.mime || 'audio/mpeg', title: ep.title, infinite: false };
  }

  return { shows, episodes, resolve };
}
