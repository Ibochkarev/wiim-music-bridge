import { log, warn } from '../utils/log.mjs';
import { isAllowedUpstreamUrl } from './upstream.mjs';
import { recordStream } from './diagnostics.mjs';

const UPSTREAM_HEADER_TIMEOUT_MS = 20_000;
const UPSTREAM_READ_TIMEOUT_MS = 30_000;
const MAX_URL_REFRESHES = 1;

/**
 * Signed-URL refresh counters, surfaced in Monitoring (URL expiry health).
 * @returns {{ refreshAttempts: number, refreshSuccess: number, lastRefreshAt: string|null }}
 */
export function createStreamMetrics() {
  return { refreshAttempts: 0, refreshSuccess: 0, lastRefreshAt: null };
}

/**
 * Returns a function that snapshots a metrics object for the admin API.
 * @param {{ refreshAttempts: number, refreshSuccess: number, lastRefreshAt: string|null }} metrics
 * @returns {() => { refreshAttempts: number, refreshSuccess: number, lastRefreshAt: string|null }}
 */
export function metricsSnapshotter(metrics) {
  return () => ({ ...metrics });
}

/**
 * Reads one chunk from a web stream, aborting on timeout.
 * @param {ReadableStreamDefaultReader<Uint8Array>} reader
 * @param {number} ms
 * @param {AbortController} controller
 * @returns {Promise<ReadableStreamReadResult<Uint8Array>>}
 */
function readWithTimeout(reader, ms, controller) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try {
        controller.abort();
      } catch {}
      reject(new Error('upstream read timeout'));
    }, ms);
    reader.read().then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

/**
 * Waits for a drain event, but resolves on connection close too.
 * Both listeners are removed, so repeated backpressure does not leak them.
 * @param {import('node:http').ServerResponse} res
 * @returns {Promise<void>}
 */
function waitDrainOrClose(res) {
  return new Promise((resolve) => {
    const done = () => {
      res.off('drain', done);
      res.off('close', done);
      resolve();
    };
    res.once('drain', done);
    res.once('close', done);
  });
}

/**
 * Proxies a resolved provider stream to the renderer without transcoding.
 * Range/HEAD are forwarded upstream; the upstream connection is aborted when
 * the renderer disconnects (skip/stop). Expired signed URLs are refreshed once.
 *
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} urlPath
 * @param {{
 *   pattern: RegExp,
 *   client: any,
 *   serverName: string,
 *   metrics: { refreshAttempts: number, refreshSuccess: number, lastRefreshAt: string|null },
 *   logTag: string,
 *   allowedSuffixes: string[],
 * }} deps
 */
export async function serveProviderStream(req, res, urlPath, { pattern, client, serverName, metrics, logTag, allowedSuffixes }) {
  const m = pattern.exec(urlPath);
  if (!m) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('not found');
  }
  const trackId = decodeURIComponent(m[1]);
  // Only provider track IDs are accepted; the proxy never fetches arbitrary URLs.
  if (!/^[A-Za-z0-9:_-]{1,64}$/.test(trackId)) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('bad track id');
  }
  log(`[${logTag}] ${req.method} track=${trackId} range=${JSON.stringify(req.headers.range || '')} ua=${JSON.stringify(req.headers['user-agent'] || '')}`);

  const controller = new AbortController();
  let aborted = false;
  res.on('close', () => {
    aborted = true;
    try {
      controller.abort();
    } catch {}
  });

  try {
    let { promise: resolvePromise, release } = client.resolve(trackId);
    res.on('close', release);
    let info = await resolvePromise;
    release();
    if (aborted) return;
    if (!info.direct_url) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('no direct url');
    }

    /** @type {Record<string, string>} */
    const requestHeaders = {};
    if (req.headers.range) requestHeaders.Range = req.headers.range;
    if (req.headers['user-agent']) requestHeaders['User-Agent'] = req.headers['user-agent'];

    let upstream;
    let refreshed = false;
    for (let attempt = 0; ; attempt++) {
      const headerTimer = setTimeout(() => {
        try {
          controller.abort();
        } catch {}
      }, UPSTREAM_HEADER_TIMEOUT_MS);
      try {
        upstream = await fetch(info.direct_url, {
          method: req.method === 'HEAD' ? 'HEAD' : 'GET',
          headers: requestHeaders,
          redirect: 'follow',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(headerTimer);
      }

      if (!isAllowedUpstreamUrl(upstream.url, allowedSuffixes)) {
        let host = 'unknown';
        try {
          host = new URL(upstream.url).host;
        } catch {}
        warn(`[${logTag}] blocked upstream host ${host}`);
        try {
          await upstream.body?.cancel();
        } catch {}
        res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('upstream not allowed');
      }

      if ((upstream.status === 401 || upstream.status === 403) && attempt < MAX_URL_REFRESHES) {
        refreshed = true;
        metrics.refreshAttempts += 1;
        metrics.lastRefreshAt = new Date().toISOString();
        log(`[${logTag}] upstream ${upstream.status} for track=${trackId}, refreshing signed URL`);
        try {
          await upstream.body?.cancel();
        } catch {}
        client.invalidate(trackId);
        ({ promise: resolvePromise, release } = client.resolve(trackId));
        res.on('close', release);
        info = await resolvePromise;
        release();
        if (aborted) return;
        continue;
      }
      break;
    }
    if (refreshed && upstream.status < 400) metrics.refreshSuccess += 1;

    const u = new URL(upstream.url);
    log(`[${logTag}] resolved track=${trackId} codec=${info.codec || '?'} bitrate=${info.bitrate_in_kbps || '?'} host=${u.host} status=${upstream.status}`);

    const hop = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag'];
    for (const h of hop) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    if (!res.getHeader('Accept-Ranges')) res.setHeader('Accept-Ranges', 'bytes');
    {
      const ct = String(res.getHeader('Content-Type') || '').toLowerCase();
      const codec = (info.codec || '').toLowerCase();
      const mapped = codec.startsWith('flac')
        ? codec.includes('mp4')
          ? 'audio/mp4'
          : 'audio/flac'
        : codec === 'mp3'
          ? 'audio/mpeg'
          : codec.startsWith('aac')
            ? 'audio/aac'
            : '';
      if (mapped && (!ct || ct.includes('octet-stream'))) res.setHeader('Content-Type', mapped);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('ContentFeatures.DLNA.ORG', '*');
    res.setHeader('transferMode.dlna.org', 'Streaming');
    res.setHeader('Server', serverName);
    res.writeHead(upstream.status);
    recordStream({
      trackId,
      codec: info.codec || null,
      bitrate: info.bitrate_in_kbps ?? null,
      status: upstream.status,
      contentType: String(res.getHeader('Content-Type') || ''),
      range: req.headers.range || '',
    });

    if (req.method === 'HEAD' || !upstream.body) return res.end();

    const reader = upstream.body.getReader();
    try {
      while (!aborted) {
        const { done, value } = await readWithTimeout(reader, UPSTREAM_READ_TIMEOUT_MS, controller);
        if (done) break;
        if (!res.write(Buffer.from(value))) await waitDrainOrClose(res);
      }
    } finally {
      if (!aborted) res.end();
    }
  } catch (e) {
    if (aborted) return;
    warn(`${logTag} stream error`, e.message);
    recordStream({ trackId, error: e.message });
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('stream resolve/proxy error');
    } else {
      try {
        res.destroy();
      } catch {}
    }
  }
}
