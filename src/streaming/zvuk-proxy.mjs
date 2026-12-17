import { createStreamMetrics, serveProviderStream } from './provider-proxy.mjs';

const ZVUK_SUFFIXES = ['zvuk.com'];
const metrics = createStreamMetrics();

/** @returns {{ refreshAttempts: number, refreshSuccess: number, lastRefreshAt: string|null }} */
export function getZvukStreamMetrics() {
  return { ...metrics };
}

/**
 * Proxies a resolved Zvuk stream without transcoding. Zvuk serves FLAC inside
 * an MP4 container (audio/mp4) and MP3 as audio/mpeg; both are passed through.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} urlPath
 * @param {{ client: any, serverName: string }} deps
 */
export async function serveZvukStream(req, res, urlPath, { client, serverName }) {
  return serveProviderStream(req, res, urlPath, {
    pattern: /^\/zvuk\/stream\/([^/?#]+?)(?:\.(?:mp3|flac|m4a|aac|mp4))?$/i,
    client,
    serverName,
    metrics,
    logTag: 'ZVK',
    allowedSuffixes: ZVUK_SUFFIXES,
  });
}
