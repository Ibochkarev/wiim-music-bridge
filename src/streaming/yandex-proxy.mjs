import { createStreamMetrics, serveProviderStream } from './provider-proxy.mjs';

const YANDEX_SUFFIXES = ['yandex.net', 'yandex.ru', 'yandex.com'];
const metrics = createStreamMetrics();

/** @returns {{ refreshAttempts: number, refreshSuccess: number, lastRefreshAt: string|null }} */
export function getYandexStreamMetrics() {
  return { ...metrics };
}

/**
 * Proxies a resolved Yandex Music stream without transcoding.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} urlPath
 * @param {{ client: any, serverName: string }} deps
 */
export async function serveYandexStream(req, res, urlPath, { client, serverName }) {
  return serveProviderStream(req, res, urlPath, {
    pattern: /^\/yandex\/stream\/([^/?#]+?)(?:\.(?:mp3|flac|m4a|aac))?$/i,
    client,
    serverName,
    metrics,
    logTag: 'YAX',
    allowedSuffixes: YANDEX_SUFFIXES,
  });
}
