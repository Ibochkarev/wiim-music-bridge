import { safeFollow } from '../security/safe-url.mjs';
import { log, warn } from '../utils/log.mjs';
import { recordStream } from './diagnostics.mjs';

const IDLE_TIMEOUT_MS = 60_000;
const MAX_RECONNECTS = 4;

/** @param {number} ms */
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * FIFO byte buffer decoupling the upstream reader from the renderer writer.
 * The writer holds a cushion of bytes back so short upstream stalls and
 * reconnect gaps drain the buffer instead of reaching the renderer.
 */
export class ChunkBuffer {
  constructor() {
    /** @type {Buffer[]} */
    this.chunks = [];
    this.bytes = 0;
    this.ended = false;
    /** @type {Array<(value: unknown) => void>} */
    this.waiters = [];
  }

  /** @param {Buffer} chunk */
  push(chunk) {
    this.chunks.push(chunk);
    this.bytes += chunk.length;
    this.notify();
  }

  end() {
    this.ended = true;
    this.notify();
  }

  notify() {
    const waiters = this.waiters;
    this.waiters = [];
    for (const resolve of waiters) resolve();
  }

  /**
   * Resolves once at least n bytes are buffered (or the buffer ended).
   * @param {number} n
   */
  async waitForBytes(n) {
    while (this.bytes < n && !this.ended) {
      await new Promise((resolve) => this.waiters.push(resolve));
    }
  }

  /** @returns {Buffer|null} Oldest buffered chunk, or null when empty. */
  shiftNow() {
    const chunk = this.chunks.shift();
    if (!chunk) return null;
    this.bytes -= chunk.length;
    return chunk;
  }
}

/**
 * Cushion size for the jitter buffer: ~2.5 seconds of audio at the station's
 * estimated stream rate, clamped. Range requests (seekable finite files)
 * bypass the cushion so seeking stays instant.
 *
 * @param {{ sampleRate?: number|null, bitDepth?: number|null }} station
 * @param {boolean} hasRange
 * @returns {number}
 */
export function jitterTargetBytes(station, hasRange) {
  if (hasRange) return 0;
  const rate = Number(station?.sampleRate || 0);
  const bits = Number(station?.bitDepth || 0);
  const estBytesPerSec = rate && bits ? rate * Math.ceil(bits / 8) * 2 * 0.6 : 160_000;
  return Math.max(256_000, Math.min(2_000_000, Math.round(estBytesPerSec * 2.5)));
}

/** Headers worth forwarding from the upstream radio response. */
const FORWARD_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'icy-name', 'icy-genre', 'icy-br'];

/**
 * Serves an infinite radio stream from a provider catalog entry.
 * The URL always comes from the server-side catalog; the renderer only sends
 * a provider/item id. Audio bytes are passed through untouched (ICY metadata
 * is never requested, so no metadata blocks are interleaved). A jitter
 * buffer between the reconnecting reader and the renderer absorbs short
 * upstream stalls so reconnect gaps do not reach the device.
 *
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} providerId
 * @param {string} itemId
 * @param {{ registry: any, serverName: string }} deps
 */
export async function serveRadioStream(req, res, providerId, itemId, { registry, serverName }) {
  let station;
  try {
    station = await registry.resolveRadio(providerId, itemId);
  } catch (e) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('station not found');
  }

  log(`[RADIO] ${req.method} ${providerId}/${itemId} "${station.title}" ua=${JSON.stringify(req.headers['user-agent'] || '')}`);

  const controller = new AbortController();
  let clientClosed = false;
  res.on('close', () => {
    clientClosed = true;
    try {
      controller.abort();
    } catch {}
  });

  /** @type {Record<string, string>} */
  const forwarded = { 'User-Agent': 'WiiM-Music-Bridge' };
  if (req.headers.range) forwarded.Range = String(req.headers.range);

  const buffer = new ChunkBuffer();
  let started = false;

  /** Upstream reader: reconnects and pushes chunks into the jitter buffer. */
  async function pump() {
    let reconnects = 0;
    while (!clientClosed) {
      try {
        const { response } = await safeFollow(station.url, { headers: forwarded, timeoutMs: 15_000, signal: controller.signal });

        if (!started) {
          /** @type {Record<string, string|number>} */
          const headers = {};
          for (const name of FORWARD_HEADERS) {
            const value = response.headers[name];
            if (value !== undefined) headers[name] = Array.isArray(value) ? value.join(', ') : value;
          }
          headers.Server = serverName;
          headers['ContentFeatures.DLNA.ORG'] = '*';
          headers['transferMode.dlna.org'] = 'Streaming';
          res.writeHead(response.statusCode || 200, headers);
          const mime = String(headers['content-type'] || '');
          const codec = station.codec || (mime.includes('aac') ? 'aac' : mime.includes('mpeg') ? 'mp3' : null);
          const aacBitrate = Number((/(\d+)\.aacp/.exec(station.url) || [])[1] || 0);
          recordStream({
            trackId: `${providerId}:${itemId}`,
            codec,
            mime,
            sampleRate: station.sampleRate ?? null,
            bitDepth: station.bitDepth ?? null,
            bitrate: aacBitrate || null,
            url: station.url,
            status: response.statusCode || 200,
          });
          started = true;
        }

        if (req.method === 'HEAD') {
          response.destroy();
          break;
        }

        await new Promise((resolve) => {
          /** @type {NodeJS.Timeout|null} */
          let idle = null;
          const resetIdle = () => {
            if (idle) clearTimeout(idle);
            idle = setTimeout(() => {
              response.destroy();
              resolve(undefined);
            }, IDLE_TIMEOUT_MS);
          };
          resetIdle();
          response.on('data', (chunk) => {
            resetIdle();
            buffer.push(chunk);
          });
          const finish = () => {
            if (idle) clearTimeout(idle);
            resolve(undefined);
          };
          response.on('end', finish);
          response.on('close', finish);
          response.on('error', finish);
          res.on('close', () => {
            response.destroy();
            finish();
          });
        });
      } catch (e) {
        if (clientClosed) break;
        warn(`[RADIO] ${providerId}/${itemId} upstream error: ${e.message}`);
      }

      if (clientClosed) break;
      // Finite resources (podcast episodes, mixes) must not replay on reconnect.
      if (station.infinite === false) break;
      reconnects++;
      if (reconnects > MAX_RECONNECTS) break;
      log(`[RADIO] reconnecting ${providerId}/${itemId} (${reconnects}/${MAX_RECONNECTS})`);
      await sleep(500 * reconnects);
    }
    buffer.end();
  }

  const pumpPromise = pump();

  if (req.method === 'HEAD') {
    await pumpPromise;
  } else {
    const target = jitterTargetBytes(station, Boolean(req.headers.range));
    // Keep roughly `target` bytes buffered ahead of the renderer so upstream
    // stalls drain the buffer, not the device. The wait always suspends until
    // at least one byte (or the cushion) is available — with a Range request
    // (target=0) the loop must still never spin on an empty buffer.
    while (!clientClosed) {
      const want = buffer.ended ? 1 : Math.max(1, target);
      await buffer.waitForBytes(want);
      const chunk = buffer.shiftNow();
      if (!chunk) {
        if (buffer.ended) break;
        continue;
      }
      if (!res.write(chunk)) {
        await new Promise((resolve) => {
          const done = () => {
            res.off('drain', done);
            res.off('close', done);
            resolve(undefined);
          };
          res.once('drain', done);
          res.once('close', done);
        });
      }
    }
    await pumpPromise;
  }

  try {
    res.end();
  } catch {}
}
