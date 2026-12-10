import dns from 'node:dns/promises';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';

// SSRF protection for user-supplied stream URLs.
// Every hostname is resolved and every address checked; the validated address
// is pinned for the connection (custom lookup) to prevent DNS rebinding.

const BLOCKED_V4 = [
  /^0\./,
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^192\.0\.0\./,
  /^192\.0\.2\./,
  /^198\.(1[89]|51)\./,
  /^203\.0\.113\./,
  /^22[4-9]\./,
  /^23\d\./,
  /^24\d\./,
  /^25[0-5]\./,
];

/**
 * True when an IP must never be contacted (loopback, private, link-local,
 * multicast, metadata ranges, ...).
 * @param {string} ip
 * @returns {boolean}
 */
export function isBlockedAddress(ip) {
  if (net.isIPv4(ip)) return BLOCKED_V4.some((re) => re.test(ip));
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (/^fe[89ab]/.test(lower)) return true; // link-local
    if (/^f[cd]/.test(lower)) return true; // unique local
    if (lower.startsWith('ff')) return true; // multicast
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return isBlockedAddress(mapped[1]);
    return false;
  }
  return true; // not an IP we understand -> refuse
}

/**
 * Resolves a hostname and rejects it when any address is blocked.
 * @param {string} hostname
 * @returns {Promise<{ address: string, family: number }>}
 */
export async function resolveSafeAddress(hostname) {
  // Literal IPs are checked directly.
  if (net.isIP(hostname)) {
    if (isBlockedAddress(hostname)) throw new Error(`blocked address: ${hostname}`);
    return { address: hostname, family: net.isIPv6(hostname) ? 6 : 4 };
  }
  const results = await dns.lookup(hostname, { all: true });
  if (!results.length) throw new Error(`DNS lookup failed: ${hostname}`);
  for (const result of results) {
    if (isBlockedAddress(result.address)) throw new Error(`blocked address ${result.address} for ${hostname}`);
  }
  return { address: results[0].address, family: results[0].family };
}

/**
 * Performs one HTTP(S) request with SSRF validation and IP pinning.
 * @param {string} urlString
 * @param {{ method?: string, headers?: Record<string,string>, timeoutMs?: number, signal?: AbortSignal }} [options]
 * @returns {Promise<import('node:http').IncomingMessage>}
 */
export async function safeRequest(urlString, { method = 'GET', headers = {}, timeoutMs = 15000, signal } = {}) {
  const url = new URL(urlString);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`unsupported scheme: ${url.protocol}`);
  const { address, family } = await resolveSafeAddress(url.hostname);
  const mod = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request(
      url,
      {
        method,
        headers,
        signal,
        timeout: timeoutMs,
        // Pin the validated address while keeping Host/SNI intact.
        // Node may ask for all addresses (Happy Eyeballs), so support both forms.
        lookup: (_host, opts, cb) => {
          if (opts && opts.all) return cb(null, [{ address, family }]);
          return cb(null, address, family);
        },
      },
      (res) => resolve(res)
    );
    req.on('timeout', () => req.destroy(new Error('upstream timeout')));
    req.on('error', reject);
    req.end();
  });
}

/**
 * Follows redirects manually, re-validating every hop.
 * @param {string} urlString
 * @param {{ headers?: Record<string,string>, timeoutMs?: number, signal?: AbortSignal, maxRedirects?: number }} [options]
 * @returns {Promise<{ response: import('node:http').IncomingMessage, finalUrl: string }>}
 */
export async function safeFollow(urlString, { headers = {}, timeoutMs = 15000, signal, maxRedirects = 5 } = {}) {
  let current = urlString;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await safeRequest(current, { headers, timeoutMs, signal });
    const status = response.statusCode || 0;
    if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
      current = new URL(response.headers.location, current).href;
      response.resume(); // discard the redirect body
      continue;
    }
    return { response, finalUrl: current };
  }
  throw new Error('too many redirects');
}
