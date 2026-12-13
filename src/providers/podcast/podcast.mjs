import { createHash } from 'node:crypto';
import { safeFollow, resolveSafeAddress } from '../../security/safe-url.mjs';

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
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return n > 0 ? n : null;
  }
  const parts = s.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return null;
  const total = parts.reduce((acc, n) => acc * 60 + n, 0);
  return total > 0 ? total : null;
}

const MP3_BITRATES_MPEG1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MP3_BITRATES_MPEG2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const MP3_SAMPLE_RATES = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
};

/**
 * Parses the first MPEG audio frame header in a buffer (skipping a leading
 * ID3v2 tag when present and the buffer actually contains the frame).
 * Used to learn an episode's real bitrate when the feed omits it.
 *
 * @param {Buffer|Uint8Array} buf
 * @returns {{ bitrateKbps: number, sampleRate: number } | null}
 */
export function parseMp3FrameHeader(buf) {
  if (!buf || buf.length < 4) return null;
  let start = 0;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    start = 10 + size;
    if (start >= buf.length) return null;
  }
  for (let i = start; i + 4 <= buf.length; i++) {
    if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) continue;
    const versionBits = (buf[i + 1] >> 3) & 0x3;
    const layerBits = (buf[i + 1] >> 1) & 0x3;
    if (layerBits !== 1 || versionBits === 1) continue;
    const bitrateIndex = (buf[i + 2] >> 4) & 0xf;
    const sampleIndex = (buf[i + 2] >> 2) & 0x3;
    if (bitrateIndex === 0 || bitrateIndex === 15 || sampleIndex === 3) continue;
    const bitrateKbps = (versionBits === 3 ? MP3_BITRATES_MPEG1 : MP3_BITRATES_MPEG2)[bitrateIndex];
    const sampleRate = (MP3_SAMPLE_RATES[versionBits] || [])[sampleIndex];
    if (bitrateKbps && sampleRate) return { bitrateKbps, sampleRate };
  }
  return null;
}

/**
 * Bitrate estimate from feed metadata (enclosure length + duration), or a
 * previously probed value on the episode object.
 *
 * @param {any} ep
 * @returns {number|null}
 */
export function estimateBitrateKbps(ep) {
  if (ep?.bitrateKbps) return ep.bitrateKbps;
  if (ep?.lengthBytes > 0 && ep?.durationSec > 0) return Math.round((ep.lengthBytes * 8) / ep.durationSec / 1000);
  return null;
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
 * @returns {{ title: string, cover: string|null, episodes: Array<{ id: string, title: string, enclosureUrl: string, mime: string, lengthBytes: number|null, pubDate: string, durationSec: number|null }> }}
 */
export function parsePodcastFeed(xml, showId) {
  const channel = /<channel>([\s\S]*?)<\/channel>/.exec(xml)?.[1] || xml;
  const title = tagText(channel, 'title');
  const image = /<itunes:image[^>]*href="([^"]+)"/.exec(channel)?.[1] || '';
  /** @type {Array<any>} */
  const episodes = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1];
    const enc = /<enclosure[^>]*url="([^"]+)"(?:[^>]*\blength="(\d+)")?[^>]*type="([^"]*)"/.exec(block);
    if (!enc) continue;
    const url = decodeEntities(enc[1].trim());
    const guid = tagText(block, 'guid') || url;
    episodes.push({
      id: `${showId}:${episodeKey(guid)}`,
      title: tagText(block, 'title') || 'Episode',
      enclosureUrl: url,
      mime: enc[3] || 'audio/mpeg',
      lengthBytes: enc[2] ? Number(enc[2]) : null,
      pubDate: tagText(block, 'pubDate'),
      durationSec: parseDuration(tagText(block, 'itunes:duration')),
    });
  }
  return { title, cover: image || null, episodes };
}

/**
 * @param {{ log?: Function, fetchImpl?: typeof fetch, extraFeeds?: () => Array<any> }} [deps]
 */
export function createPodcastProvider({ log, fetchImpl = fetch, extraFeeds } = {}) {
  /** @type {Map<string, { at: number, data: any }>} */
  const cache = new Map();
  /** @type {Map<string, { at: number, message: string }>} */
  const failures = new Map();
  const usingGlobalFetch = fetchImpl === globalThis.fetch;

  /** Built-in catalog plus user-added feeds (marked custom). */
  function allFeeds() {
    const extra = extraFeeds ? extraFeeds() || [] : [];
    return [...PODCAST_FEEDS, ...extra.map((f) => ({ ...f, custom: true }))];
  }

  /**
   * Fetches a feed URL. Production path goes through the SSRF-safe
   * follower (redirects re-validated, addresses pinned); an injected
   * fetchImpl (tests) is used directly. Returns a Response-like object.
   * @param {string} url
   */
  async function fetchFeedResponse(url) {
    const headers = { 'User-Agent': 'WiiM-Music-Bridge' };
    if (!usingGlobalFetch) {
      return fetchImpl(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    }
    const { response } = await safeFollow(url, { headers, timeoutMs: FETCH_TIMEOUT_MS });
    return response;
  }

  /** @param {any} res */
  function responseStatus(res) {
    return res.status ?? res.statusCode ?? 0;
  }

  /**
   * Reads a fetch Response or a node http stream to text (capped).
   * @param {any} res
   */
  async function responseText(res) {
    if (typeof res.text === 'function') return res.text();
    const chunks = [];
    let total = 0;
    for await (const chunk of res) {
      total += chunk.length;
      if (total > 5 * 1024 * 1024) {
        res.destroy?.();
        throw new Error('podcast feed too large');
      }
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  /**
   * Probes one episode enclosure for bitrate (MP3 frame header) and, when
   * the feed omits duration, estimates duration from file size / bitrate.
   * Result is cached on the episode object itself. Never throws.
   * @param {any} ep
   */
  async function probeEpisode(ep) {
    if (!ep || ep._probed) return;
    ep._probed = true;
    try {
      // SSRF guard for (possibly user-supplied) enclosure hosts.
      try {
        await resolveSafeAddress(new URL(ep.enclosureUrl).hostname);
      } catch {
        return;
      }
      const timeout = { signal: AbortSignal.timeout(8000) };
      let totalBytes = ep.lengthBytes || null;
      if (!totalBytes) {
        const head = await fetchImpl(ep.enclosureUrl, { method: 'HEAD', ...timeout, redirect: 'follow' });
        const len = Number(head.headers?.get?.('content-length') || 0);
        if (len > 0) totalBytes = len;
        try {
          await head.body?.cancel();
        } catch {}
      }
      const first = Buffer.from(await (await fetchImpl(ep.enclosureUrl, { headers: { Range: 'bytes=0-16383' }, ...timeout, redirect: 'follow' })).arrayBuffer());
      let meta = parseMp3FrameHeader(first);
      if (!meta && first.subarray(0, 3).toString('latin1') === 'ID3' && first.length >= 10) {
        const id3Size = 10 + (((first[6] & 0x7f) << 21) | ((first[7] & 0x7f) << 14) | ((first[8] & 0x7f) << 7) | (first[9] & 0x7f));
        const frameBuf = Buffer.from(
          await (await fetchImpl(ep.enclosureUrl, { headers: { Range: `bytes=${Math.max(0, id3Size - 4)}-${id3Size + 8191}` }, ...timeout, redirect: 'follow' })).arrayBuffer(),
        );
        meta = parseMp3FrameHeader(frameBuf.length > 4 ? frameBuf.subarray(4) : frameBuf);
      }
      if (meta?.bitrateKbps) ep.bitrateKbps = meta.bitrateKbps;
      if (!ep.durationSec && totalBytes && ep.bitrateKbps) {
        ep.durationSec = Math.round((totalBytes * 8) / (ep.bitrateKbps * 1000));
      }
      if (totalBytes && !ep.lengthBytes) ep.lengthBytes = totalBytes;
    } catch {}
  }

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
        const res = await fetchFeedResponse(url);
        const status = responseStatus(res);
        if (!(status >= 200 && status < 300)) throw new Error(`podcast feed ${feed.id}: HTTP ${status}`);
        const xml = await responseText(res);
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
      allFeeds().map(async (feed) => {
        try {
          const data = await loadFeed(feed);
          let bitrateKbps = estimateBitrateKbps(data.episodes[0]);
          if (!bitrateKbps && data.episodes[0]) {
            await probeEpisode(data.episodes[0]);
            bitrateKbps = estimateBitrateKbps(data.episodes[0]);
          }
          return {
            id: feed.id,
            title: data.title || feed.title,
            cover: data.cover,
            episodeCount: data.episodes.length,
            bitrateKbps: bitrateKbps || null,
            custom: Boolean(feed.custom),
            url: feed.url,
          };
        } catch (e) {
          if (log) log(`podcast feed ${feed.id} failed:`, e.message);
          return { id: feed.id, title: feed.title, cover: null, episodeCount: 0, bitrateKbps: null, custom: Boolean(feed.custom), url: feed.url, error: e.message };
        }
      }),
    );
  }

  /**
   * @param {any} ep
   * @param {string} showId
   */
  function mapEpisode(ep, showId) {
    return {
      id: ep.id,
      showId,
      title: ep.title,
      date: ep.pubDate,
      durationSec: ep.durationSec ?? null,
      bitrateKbps: estimateBitrateKbps(ep),
      mime: ep.mime,
    };
  }

  /**
   * @param {string} showId
   * @param {{ offset?: number, limit?: number, enrich?: boolean }} [options]
   */
  async function episodes(showId, options = {}) {
    const feed = allFeeds().find((f) => f.id === showId);
    if (!feed) throw new Error(`Unknown podcast show: ${showId}`);
    const data = await loadFeed(feed);
    const offset = Math.max(0, Math.floor(Number(options.offset) || 0));
    const limit = options.limit === undefined ? data.episodes.length : Math.max(0, Math.floor(Number(options.limit) || 0));
    const slice = data.episodes.slice(offset, offset + limit);
    if (options.enrich) {
      await Promise.all(slice.map((ep) => probeEpisode(ep)));
    }
    return slice.map((ep) => mapEpisode(ep, showId));
  }

  /**
   * @param {string} showId
   * @param {{ offset?: number, limit?: number, enrich?: boolean }} [options]
   * @returns {Promise<{ items: Array<any>, total: number }>}
   */
  async function episodesPage(showId, options = {}) {
    const feed = allFeeds().find((f) => f.id === showId);
    if (!feed) throw new Error(`Unknown podcast show: ${showId}`);
    const data = await loadFeed(feed);
    const offset = Math.max(0, Math.floor(Number(options.offset) || 0));
    const limit = options.limit === undefined ? 50 : Math.max(0, Math.floor(Number(options.limit) || 0));
    const slice = data.episodes.slice(offset, offset + limit);
    if (options.enrich) {
      await Promise.all(slice.map((ep) => probeEpisode(ep)));
    }
    return { items: slice.map((ep) => mapEpisode(ep, showId)), total: data.episodes.length };
  }

  /**
   * Title search across all cached feeds (episodes whose title — or whose
   * show title — contains the query, case-insensitive).
   * @param {string} q
   * @param {{ offset?: number, limit?: number }} [options]
   * @returns {Promise<{ items: Array<any>, total: number }>}
   */
  async function searchEpisodes(q, options = {}) {
    const needle = String(q || '').trim().toLowerCase();
    const offset = Math.max(0, Math.floor(Number(options.offset) || 0));
    const limit = options.limit === undefined ? 50 : Math.max(0, Math.floor(Number(options.limit) || 0));
    if (!needle) return { items: [], total: 0 };
    const loaded = await Promise.all(
      allFeeds().map(async (feed) => {
        try {
          return { feed, data: await loadFeed(feed) };
        } catch {
          return null;
        }
      }),
    );
    /** @type {Array<any>} */
    const matches = [];
    for (const entry of loaded) {
      if (!entry) continue;
      const showTitle = entry.data.title || entry.feed.title;
      const showMatches = showTitle.toLowerCase().includes(needle);
      for (const ep of entry.data.episodes) {
        if (showMatches || ep.title.toLowerCase().includes(needle)) {
          matches.push({ ...mapEpisode(ep, entry.feed.id), showTitle });
        }
      }
    }
    return { items: matches.slice(offset, offset + limit), total: matches.length };
  }

  /**
   * Fetches and parses a candidate feed URL (for adding a custom feed).
   * @param {string} url
   * @returns {Promise<{ title: string, episodeCount: number }>}
   */
  async function validateFeedUrl(url) {
    const res = await fetchFeedResponse(url);
    const status = responseStatus(res);
    if (!(status >= 200 && status < 300)) throw new Error(`podcast feed: HTTP ${status}`);
    const xml = await responseText(res);
    const data = parsePodcastFeed(xml, 'custom-probe');
    if (!data.episodes.length) throw new Error('podcast feed: no episodes parsed');
    return { title: data.title || '', episodeCount: data.episodes.length };
  }

  /**
   * Radio resolver for /stream/podcasts/<showId>:<key>.
   * @param {string} itemId
   */
  async function resolve(itemId) {
    const sep = String(itemId).indexOf(':');
    const showId = sep >= 0 ? String(itemId).slice(0, sep) : '';
    const feed = allFeeds().find((f) => f.id === showId);
    if (!feed) throw new Error(`Unknown podcast show: ${showId}`);
    const data = await loadFeed(feed);
    const ep = data.episodes.find((e) => e.id === itemId);
    if (!ep) throw new Error('Podcast episode not found');
    return { url: ep.enclosureUrl, mime: ep.mime || 'audio/mpeg', title: ep.title, infinite: false };
  }

  return { shows, episodes, episodesPage, searchEpisodes, validateFeedUrl, resolve };
}
