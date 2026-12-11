// Parses PromoDJ Top 100 mix pages (HTML; the official API has no catalog).

/**
 * @typedef {Object} Mix
 * @property {string} id
 * @property {number|null} position
 * @property {string} title
 * @property {string} pageUrl
 * @property {string} author
 * @property {number|null} durationSec
 * @property {string|null} downloadUrl
 * @property {string|null} losslessUrl
 * @property {string[]} styles
 */

/**
 * Converts "136:12" or "1:02:03" to seconds.
 * @param {string} text
 * @returns {number|null}
 */
export function parseDuration(text) {
  const parts = String(text || '').trim().split(':').map(Number);
  if (parts.some((p) => Number.isNaN(p))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

/**
 * Decodes the HTML entities PromoDJ emits in titles/styles (&quot;, &amp;, ...).
 * @param {string} text
 * @returns {string}
 */
export function decodeEntities(text) {
  return String(text || '')
    .replace(/&(#x[0-9a-fA-F]+|#\d+|quot|apos|lt|gt|amp);/g, (m, ent) => {
      if (ent === 'quot') return '"';
      if (ent === 'apos') return "'";
      if (ent === 'lt') return '<';
      if (ent === 'gt') return '>';
      if (ent === 'amp') return '&';
      const code = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : Number(ent.slice(1));
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    })
    .trim();
}

/**
 * @param {string} html
 * @returns {Mix[]}
 */
export function parseTop100(html) {
  const text = String(html || '');
  const parts = text.split(/<a name="(\d+)" class="no">/);
  /** @type {Mix[]} */
  const mixes = [];
  const seen = new Set();
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const id = parts[i];
    if (seen.has(id)) continue;
    seen.add(id);
    // Cap the block so regexes cannot run into the next entries.
    const block = parts[i + 1].slice(0, 20000);

    const titleMatch = /href="(https:\/\/promodj\.com\/[^"]+\/mixes\/\d+\/[^"?]+)"[^>]*class="invert"[^>]*>([^<]+)</.exec(block);
    if (!titleMatch) continue;
    const pageUrl = titleMatch[1];
    const title = decodeEntities(titleMatch[2]);
    const author = (/promodj\.com\/([^/]+)\//.exec(pageUrl) || [])[1] || '';
    const duration = /player_standard_tool__time">([\d:]+)</.exec(block);
    const download = /href="(https:\/\/promodj\.com\/download\/\d+\/[^"]+\.(?:mp3|m4a))"/i.exec(block);
    const lossless = /href="(https:\/\/promodj\.com\/source\/\d+\/[^"]+\.(?:wav|flac|aiff|aif))"/i.exec(block);
    const styles = /player_standard_tool__styles">([^<]+)</.exec(block);
    const position = /^\s*(\d+)/.exec(parts[i + 1].split('</a>')[0]);

    mixes.push({
      id,
      position: position ? Number(position[1]) : null,
      title,
      pageUrl,
      author,
      durationSec: duration ? parseDuration(duration[1]) : null,
      downloadUrl: download ? download[1] : null,
      losslessUrl: lossless ? lossless[1] : null,
      styles: styles ? decodeEntities(styles[1]).split(',').map((s) => s.trim()).filter(Boolean) : [],
    });
  }
  return mixes;
}
