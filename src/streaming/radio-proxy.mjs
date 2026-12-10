import { safeFollow } from '../security/safe-url.mjs';
import { log, warn } from '../utils/log.mjs';
import { recordStream } from './diagnostics.mjs';

const IDLE_TIMEOUT_MS = 60_000;
const MAX_RECONNECTS = 4;

/** @param {number} ms */
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Headers worth forwarding from the upstream radio response. */
const FORWARD_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'icy-name', 'icy-genre', 'icy-br'];

/**
 * Serves an infinite radio stream from a provider catalog entry.
 * The URL always comes from the server-side catalog; the renderer only sends
 * a provider/item id. Audio bytes are passed through untouched (ICY metadata
 * is never requested, so no metadata blocks are interleaved).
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

  let started = false;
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
        const codec = station.codec || (mime.includes('aac') ? 'aac' : mime.includes('mpeg') ? 'mp3' : mime.includes('ogg') ? 'flac' : null);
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
          if (!res.write(chunk)) {
            response.pause();
            res.once('drain', () => response.resume());
          }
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

  try {
    res.end();
  } catch {}
}
