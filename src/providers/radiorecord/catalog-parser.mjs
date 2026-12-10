// Parses the Radio Record station catalog embedded in their official site HTML.
// The data is a JSON array serialized inside a JS string (escaped quotes), so we
// unescape quotes first and then match station records.

const RECORD_RE = /\[(\d+),"([a-z0-9-]+)","([^"]+)",\d+,(?:true|false),(?:\[\[(.*?)\]\]|\[\]|null),"https:\/\/radiorecord\.ru\/station\/([^"]+)",\[\[(.*?)\]\],"([a-z0-9-]+)","([^"]+)","([^"]+)"/g;

/**
 * @typedef {Object} Station
 * @property {string} id
 * @property {string} slug
 * @property {string} name
 * @property {string} pageUrl
 * @property {string} coverUrl
 * @property {string|null} iconUrl
 * @property {{ url: string, type: 'hls'|'aac' }[]} streams
 * @property {{ id: string, name: string }[]} categories
 */

/**
 * @param {string} html official radiorecord.ru page
 * @returns {Station[]}
 */
export function parseStationCatalog(html) {
  const text = String(html || '').replace(/\\"/g, '"');
  /** @type {Station[]} */
  const stations = [];
  const seen = new Set();
  RECORD_RE.lastIndex = 0;
  let match;
  while ((match = RECORD_RE.exec(text))) {
    const [, id, slug, name, categoriesRaw, pagePath, streamsRaw, sslug, cover, icon] = match;
    if (seen.has(id)) continue;
    seen.add(id);
    /** @type {{ url: string, type: 'hls'|'aac' }[]} */
    const streams = [];
    const streamRe = /"(https?:\/\/[^"]+)","(hls|aac)"/g;
    let streamMatch;
    while ((streamMatch = streamRe.exec(streamsRaw))) {
      streams.push({ url: streamMatch[1], type: /** @type {'hls'|'aac'} */ (streamMatch[2]) });
    }
    const categories = [];
    const categoryRe = /(\d+),\"([^\"]+)\"/g;
    let categoryMatch;
    while ((categoryMatch = categoryRe.exec(categoriesRaw || ''))) {
      categories.push({ id: categoryMatch[1], name: categoryMatch[2] });
    }
    stations.push({
      id,
      slug: sslug || slug,
      name,
      pageUrl: `https://radiorecord.ru/station/${pagePath}`,
      coverUrl: cover,
      iconUrl: icon || null,
      streams,
      categories,
    });
  }
  return stations;
}

/**
 * Picks the best stream the WiiM renderer can play directly: highest-bitrate
 * AAC (HLS is not promised). Returns null when only HLS is available.
 * @param {Station} station
 * @returns {{ url: string, mime: string } | null}
 */
export function bestDirectStream(station) {
  const aac = (station.streams || []).filter((s) => s.type === 'aac');
  if (!aac.length) return null;
  const bitrate = (url) => {
    const m = /(\\d+)\\.aacp$/.exec(url);
    return m ? Number(m[1]) : 0;
  };
  const best = aac.sort((a, b) => bitrate(b.url) - bitrate(a.url))[0];
  return { url: best.url, mime: 'audio/aac' };
}
