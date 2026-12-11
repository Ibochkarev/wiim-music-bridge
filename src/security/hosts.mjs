import os from 'node:os';

/**
 * Normalizes a Host header (or bare host/IP) to a bare lowercase hostname.
 * @param {*} hostHeader
 * @returns {string}
 */
export function normalizeHost(hostHeader) {
  const raw = Array.isArray(hostHeader) ? hostHeader[0] || '' : String(hostHeader || '');
  if (!raw || /[\s\\]/.test(raw)) return '';
  try {
    // Node reports IPv6 hostnames bracketed ("[::1]"); strip for comparison.
    return new URL(`http://${raw}`).hostname.toLowerCase().replace(/^\[(.*)\]$/, '$1');
  } catch {
    return '';
  }
}

/**
 * Hosts the browser-facing API/admin surface answers to: loopback, the
 * configured advertise/bind hosts, every local interface address, plus
 * explicit extras from WMB_ALLOWED_HOSTS. This is the DNS-rebinding
 * defense: an attacker domain resolving to this server fails the check
 * even though its Origin header would match its own Host header.
 * @param {any} config
 * @returns {Set<string>}
 */
export function collectAllowedHosts(config = {}) {
  const allowed = new Set(['localhost', '127.0.0.1', '::1']);
  const add = (value) => {
    const host = normalizeHost(value);
    if (host && host !== '0.0.0.0' && host !== '::') allowed.add(host);
  };
  add(config.host);
  add(config.bindHost);
  add(config.advertiseIp);
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const addr of addrs || []) add(addr.address);
  }
  for (const host of config.allowedHosts || []) add(host);
  return allowed;
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {Set<string>} allowed
 * @returns {boolean}
 */
export function isAllowedHost(req, allowed) {
  const host = normalizeHost(req.headers.host);
  return Boolean(host) && allowed.has(host);
}
