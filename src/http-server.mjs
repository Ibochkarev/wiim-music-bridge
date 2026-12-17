import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { deviceDescriptionXml, contentDirectoryScpd, connectionManagerScpd } from './dlna/device.mjs';
import {
  cmProtocolInfoResponse,
  cmCurrentIdsResponse,
  cmCurrentConnResponse,
} from './dlna/connection-manager.mjs';
import { createContentDirectory } from './dlna/content-directory.mjs';
import { parseSoapArgs } from './dlna/soap.mjs';
import { serveMedia } from './streaming/media.mjs';
import { serveYandexStream } from './streaming/yandex-proxy.mjs';
import { serveZvukStream } from './streaming/zvuk-proxy.mjs';
import { serveRadioStream } from './streaming/radio-proxy.mjs';
import { createCsrfGuard } from './security/csrf.mjs';
import { collectAllowedHosts, isAllowedHost } from './security/hosts.mjs';
import { log, warn } from './utils/log.mjs';

/**
 * Builds the HTTP server with DLNA, streaming and admin routes.
 * @param {{ config: any, udn: string, localCatalog: any, yandexClient: any, zvukClient?: any, catalogs: Array<[string, any]>, registry: any, admin: any, api: any, staticHandler?: any }} deps
 * @returns {import('node:http').Server}
 */
export function createHttpServer(deps) {
  return http.createServer(createRequestHandler(deps));
}

/**
 * Builds the request handler shared by the HTTP (DLNA) and optional HTTPS
 * (web UI) servers.
 * @param {{ config: any, udn: string, localCatalog: any, yandexClient: any, zvukClient?: any, catalogs: Array<[string, any]>, registry: any, admin: any, api: any, staticHandler?: any }} deps
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<any>}
 */
export function createRequestHandler({ config, udn, localCatalog, yandexClient, zvukClient, catalogs, registry, admin, api, staticHandler }) {
  const allowedHosts = collectAllowedHosts(config);
  const csrf = createCsrfGuard();
  const contentDirectory = createContentDirectory({
    catalogs,
    friendlyName: config.friendlyName,
    searchCaps: config.searchCaps,
  });

  function sendXml(res, status, body) {
    res.writeHead(status, {
      'Content-Type': 'text/xml; charset="utf-8"',
      'Content-Length': Buffer.byteLength(body),
      Ext: '',
      Server: config.serverName,
      'Cache-Control': 'no-cache',
    });
    res.end(body);
  }

  function sendText(res, status, text) {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', Server: config.serverName });
    res.end(text);
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let data = '';
      req.setEncoding('utf8');
      req.on('data', (c) => {
        data += c;
        if (data.length > 2_000_000) {
          reject(new Error('body too large'));
          req.destroy();
        }
      });
      req.on('end', () => resolve(data));
      req.on('error', reject);
    });
  }

  /**
   * Constant-time string comparison for credentials.
   * @param {string} a
   * @param {string} b
   * @returns {boolean}
   */
  function safeEqual(a, b) {
    const ba = Buffer.from(String(a));
    const bb = Buffer.from(String(b));
    if (ba.length !== bb.length) return false;
    return timingSafeEqual(ba, bb);
  }

  /**
   * HTTP Basic auth for admin endpoints. Returns true when the request may
   * proceed (also when no admin password is configured).
   * @param {import('node:http').IncomingMessage} req
   * @returns {boolean}
   */
  function isAuthorized(req) {
    if (!config.adminPassword) return true;
    const header = headerValue(req.headers.authorization);
    if (!header.startsWith('Basic ')) return false;
    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx === -1) return false;
    const user = decoded.slice(0, idx);
    const pass = decoded.slice(idx + 1);
    return safeEqual(user, config.adminUser) && safeEqual(pass, config.adminPassword);
  }

  /**
   * Endpoints that must stay reachable without admin credentials: DLNA,
   * streaming and the health probe.
   * @param {string} pathname
   * @returns {boolean}
   */
  function isPublicPath(pathname) {
    return (
      pathname === '/healthz' ||
      pathname === '/device.xml' ||
      pathname === '/contentdirectory.xml' ||
      pathname === '/connectionmanager.xml' ||
      pathname === '/contentdirectory/control' ||
      pathname === '/connectionmanager/control' ||
      pathname === '/contentdirectory/event' ||
      pathname === '/connectionmanager/event' ||
      pathname.startsWith('/media/') ||
      pathname.startsWith('/yandex/stream/') ||
      pathname.startsWith('/zvuk/stream/') ||
      pathname.startsWith('/stream/')
    );
  }

  /** @type {Map<string, { count: number, resetAt: number }>} */
  const rateBuckets = new Map();
  const RATE_WINDOW_MS = 60_000;

  /**
   * Sliding-window rate limit per client IP (protected endpoints only).
   * @param {string} ip
   * @returns {{ limited: boolean, retryAfterSec: number }}
   */
  function checkRateLimit(ip) {
    const nowMs = Date.now();
    let bucket = rateBuckets.get(ip);
    if (!bucket || bucket.resetAt <= nowMs) {
      bucket = { count: 0, resetAt: nowMs + RATE_WINDOW_MS };
      rateBuckets.set(ip, bucket);
    }
    bucket.count++;
    if (rateBuckets.size > 1000) {
      for (const [key, value] of rateBuckets) if (value.resetAt <= nowMs) rateBuckets.delete(key);
    }
    return {
      limited: bucket.count > (config.rateLimitPerMin || 120),
      retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - nowMs) / 1000)),
    };
  }

  /**
   * Rejects cross-site state-changing requests (CSRF).
   * @param {import('node:http').IncomingMessage} req
   * @returns {boolean}
   */
  function isSameOriginRequest(req) {
    const origin = headerValue(req.headers.origin);
    if (origin) {
      try {
        return new URL(origin).host === headerValue(req.headers.host);
      } catch {
        return false;
      }
    }
    const site = headerValue(req.headers['sec-fetch-site']);
    return !site || site === 'same-origin' || site === 'none';
  }

  /**
   * Node header values may be arrays; SOAP needs a single string.
   * @param {string|string[]|undefined} v
   * @returns {string}
   */
  function headerValue(v) {
    return Array.isArray(v) ? v[0] || '' : v || '';
  }

  /**
   * Action name from the SOAPACTION header, with a body-based fallback.
   * Matching substrings in the body is unreliable (e.g. GetSearchCapabilities
   * contains "Search"), so the header is preferred.
   * @param {string} soapAction
   * @param {string} body
   * @returns {string}
   */
  function actionName(soapAction, body) {
    const m = /#([A-Za-z0-9]+)\s*"?\s*$/.exec(soapAction || '');
    if (m) return m[1];
    const names = ['GetSearchCapabilities', 'GetSortCapabilities', 'GetSystemUpdateID', 'GetCurrentConnectionIDs', 'GetCurrentConnectionInfo', 'GetProtocolInfo', 'Browse', 'Search'];
    return names.find((n) => body.includes(n)) || '';
  }

  async function handleSoapControl(kind, body, soapAction = '') {
    const args = parseSoapArgs(body);
    const action = actionName(soapAction, body);
    if (kind === 'cd') {
      if (action === 'Browse') return await contentDirectory.browse(args);
      if (action === 'Search') return await contentDirectory.search(args);
      if (action === 'GetSearchCapabilities') return contentDirectory.searchCaps();
      if (action === 'GetSortCapabilities') return contentDirectory.sortCaps();
      if (action === 'GetSystemUpdateID') return contentDirectory.systemUpdateId();
    }
    if (kind === 'cm') {
      if (action === 'GetProtocolInfo') return cmProtocolInfoResponse();
      if (action === 'GetCurrentConnectionIDs') return cmCurrentIdsResponse();
      if (action === 'GetCurrentConnectionInfo') return cmCurrentConnResponse();
    }
    warn('Unknown SOAP action, returning fault-safe response');
    return (
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">` +
      `<s:Body><u:Error xmlns:u="urn:schemas-upnp-org:control-1-0"><errorCode>401</errorCode><errorDescription>Invalid Action</errorDescription></u:Error></s:Body></s:Envelope>`
    );
  }

  return async (req, res) => {
    const url = new URL(req.url || '/', config.baseUrl);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    log(`[HTTP] ${req.method} ${url.pathname} from=${req.socket.remoteAddress} ua=${JSON.stringify(req.headers['user-agent'] || '')}`);
    // With TLS enabled, browsers are pushed to HTTPS while DLNA/streaming
    // endpoints (WiiM) stay on plain HTTP.
    if (config.tlsEnabled && !(/** @type {any} */ (req.socket).encrypted) && !isPublicPath(url.pathname)) {
      res.writeHead(302, { Location: `https://${config.host}:${config.webPort}${req.url || '/'}` });
      return res.end();
    }
    try {
      if (req.method === 'GET' && url.pathname === '/device.xml') {
        return sendXml(res, 200, deviceDescriptionXml({ friendlyName: config.friendlyName, udn, version: config.version }));
      }
      if (req.method === 'GET' && url.pathname === '/contentdirectory.xml') {
        return sendXml(res, 200, contentDirectoryScpd());
      }
      if (req.method === 'GET' && url.pathname === '/connectionmanager.xml') {
        return sendXml(res, 200, connectionManagerScpd());
      }
      if (req.method === 'POST' && url.pathname === '/contentdirectory/control') {
        const body = await readBody(req);
        log(`[SOAP] action=${req.headers['soapaction'] || ''}`);
        return sendXml(res, 200, await handleSoapControl('cd', body, headerValue(req.headers['soapaction'])));
      }
      if (req.method === 'POST' && url.pathname === '/connectionmanager/control') {
        const body = await readBody(req);
        log(`[SOAP] action=${req.headers['soapaction'] || ''}`);
        return sendXml(res, 200, await handleSoapControl('cm', body, headerValue(req.headers['soapaction'])));
      }
      if ((req.method === 'SUBSCRIBE' || req.method === 'UNSUBSCRIBE') && url.pathname.endsWith('/event')) {
        res.writeHead(200, { SID: `uuid:${randomUUID()}`, TIMEOUT: 'Second-1800', Server: config.serverName });
        return res.end();
      }
      if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/media/')) {
        return serveMedia(req, res, url.pathname, { localCatalog, serverName: config.serverName });
      }
      if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/yandex/stream/')) {
        return await serveYandexStream(req, res, url.pathname, { client: yandexClient, serverName: config.serverName });
      }
      if (zvukClient && (req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/zvuk/stream/')) {
        return await serveZvukStream(req, res, url.pathname, { client: zvukClient, serverName: config.serverName });
      }
      const radioMatch = /^\/stream\/([a-z0-9-]+)\/([^/]+)$/.exec(url.pathname);
      if ((req.method === 'GET' || req.method === 'HEAD') && radioMatch) {
        return await serveRadioStream(req, res, radioMatch[1], decodeURIComponent(radioMatch[2]), { registry, serverName: config.serverName });
      }
      if (req.method === 'GET' && url.pathname === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: true, version: config.version }));
      }

      if (!isPublicPath(url.pathname)) {
        // DNS-rebinding defense: the Host must be one of ours (loopback, LAN
        // interface addresses, configured hostnames). An attacker domain
        // resolving here has Origin == Host, so the origin check below
        // alone would wave it through.
        if (!isAllowedHost(req, allowedHosts)) {
          return sendText(res, 403, 'host not allowed');
        }
        const rate = checkRateLimit(req.socket.remoteAddress || 'unknown');
        if (rate.limited) {
          res.writeHead(429, { 'Retry-After': String(rate.retryAfterSec), 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('too many requests');
        }
        if (!isAuthorized(req)) {
          res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="WiiM Music Bridge"' });
          return res.end('unauthorized');
        }
        if (req.method === 'GET' && url.pathname === '/api/csrf-token') {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', Server: config.serverName });
          return res.end(JSON.stringify({ ok: true, token: csrf.token }));
        }
        if (['POST', 'PUT', 'DELETE'].includes(req.method || '')) {
          // Token first (cross-origin pages cannot read it or set the
          // header), origin check second as defense in depth.
          if (!csrf.isValid(headerValue(req.headers['x-csrf-token']))) {
            return sendText(res, 403, 'invalid csrf token');
          }
          if (!isSameOriginRequest(req)) {
            return sendText(res, 403, 'cross-origin request rejected');
          }
        }
      }

      if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
        if (await admin.handle(req, res, url)) return;
      }
      if (url.pathname.startsWith('/api/')) {
        if (await api.handle(req, res, url)) return;
      }
      if (staticHandler && staticHandler.handle(req, res, url)) return;
      sendText(res, 404, 'not found');
    } catch (e) {
      warn('HTTP error', e.message);
      if (!res.headersSent) sendText(res, 500, 'internal error');
      else {
        try {
          res.destroy();
        } catch {}
      }
    }
  };
}
