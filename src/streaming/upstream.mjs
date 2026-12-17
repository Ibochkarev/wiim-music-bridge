// Allowlist for hosts the streaming proxy may contact.
// Each provider passes its own suffix list; the default keeps the historical
// Yandex-only behavior for callers that do not pass one.
const YANDEX_SUFFIXES = ['yandex.net', 'yandex.ru', 'yandex.com'];

/**
 * Checks that a hostname belongs to one of the allowed domain suffixes.
 * @param {string} hostname
 * @param {string[]} [allowedSuffixes]
 * @returns {boolean}
 */
export function isAllowedUpstreamHost(hostname, allowedSuffixes = YANDEX_SUFFIXES) {
  const h = String(hostname || '')
    .toLowerCase()
    .replace(/\.$/, '');
  return allowedSuffixes.some((suffix) => h === suffix || h.endsWith(`.${suffix}`));
}

/**
 * Checks scheme and host of an upstream URL against the allowlist.
 * @param {string} url
 * @param {string[]} [allowedSuffixes]
 * @returns {boolean}
 */
export function isAllowedUpstreamUrl(url, allowedSuffixes = YANDEX_SUFFIXES) {
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' || u.protocol === 'http:') && isAllowedUpstreamHost(u.hostname, allowedSuffixes);
  } catch {
    return false;
  }
}
