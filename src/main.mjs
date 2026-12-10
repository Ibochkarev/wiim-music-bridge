/**
 * Application entrypoint: wires configuration, catalog, provider, DLNA server
 * and SSDP together, and handles graceful shutdown.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, ensureDeviceUuid, PROJECT_ROOT } from './config/config.mjs';
import { createLocalCatalog } from './catalog/local.mjs';
import { createYandexClient } from './providers/yandex/adapter-client.mjs';
import { createYandexCatalog } from './catalog/yandex.mjs';
import { createAdmin } from './admin/admin.mjs';
import { createHttpServer } from './http-server.mjs';
import { createSsdp } from './dlna/ssdp.mjs';
import { log, warn } from './utils/log.mjs';

const config = loadConfig();
const udn = `uuid:${ensureDeviceUuid(config.cacheDir)}`;

// Warn when the secrets file is readable by other users.
try {
  const envStat = fs.statSync(path.join(PROJECT_ROOT, '.env'));
  if (envStat.mode & 0o077) warn('.env is group/world accessible; run: chmod 600 .env');
} catch {}

const localCatalog = createLocalCatalog({ mediaDir: config.mediaDir });
const yandexClient = createYandexClient(config);
const yandexCatalog = createYandexCatalog({
  client: yandexClient,
  baseUrl: config.baseUrl,
  defaultQuery: config.defaultSearchQuery,
  language: config.language,
});
const admin = createAdmin({
  client: yandexClient,
  yandexCatalog,
  localCatalog,
  config,
  getRuntime: () => ({ ssdp: ssdp.stats() }),
});

const server = createHttpServer({ config, udn, localCatalog, yandexClient, yandexCatalog, admin });
const ssdp = createSsdp({
  host: config.host,
  port: config.port,
  serverName: config.serverName,
  udn,
  log,
  warn,
});

server.listen(config.port, config.bindHost, () => {
  log(`${config.friendlyName} ${config.version} listening on ${config.baseUrl} (bind ${config.bindHost})`);
  log(`Device UUID: ${udn}`);
  log(`Media dir: ${config.mediaDir}`);
  log(`Local tracks: ${localCatalog.list().map((t) => t.title).join(', ') || '(none)'}`);
  log(`Yandex Music: ${yandexClient.enabled ? 'enabled' : 'disabled (no YANDEX_MUSIC_TOKEN)'}`);
  log(`Search container query: ${JSON.stringify(yandexCatalog.lastQuery)}`);
  log(`Open: ${config.baseUrl}/`);
  ssdp.start();
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`Received ${signal}, shutting down`);
  try {
    ssdp.stop();
  } catch {}
  try {
    yandexClient.shutdown();
  } catch {}
  server.close(() => process.exit(0));
  if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
  // Fallback if close never completes.
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
