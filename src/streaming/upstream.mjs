// Allowlist for hosts the streaming proxy may contact.
// Resolved Yandex Music URLs redirect through *.yandex.net / *.yandex.ru CDN hosts.
const ALLOWED_SUFFIXES = ['yandex.net', 'yandex.ru', 'yandex.com'];

/**
 * Checks that a hostname belongs to an allowlisted Yandex domain.
 * @param {string} hostname
 * @returns {boolean}
 */
export function isAllowedUpstreamHost(hostname) {
  const h = String(hostname || '')
    .toLowerCase()
    .replace(/\.$/, '');
  return ALLOWED_SUFFIXES.some((suffix) => h === suffix || h.endsWith(`.${suffix}`));
}

/**
 * Checks scheme and host of an upstream URL against the allowlist.
 * @param {string} url
 * @returns {boolean}
 */
export function isAllowedUpstreamUrl(url) {
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' || u.protocol === 'http:') && isAllowedUpstreamHost(u.hostname);
  } catch {
    return false;
  }
}
