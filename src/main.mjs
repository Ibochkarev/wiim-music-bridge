/**
 * Application entrypoint: wires configuration, catalog, provider, DLNA server,
 * WiiM controller, playback state/queue and the web API together, and handles
 * graceful shutdown.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, ensureDeviceUuid, PROJECT_ROOT } from './config/config.mjs';
import { createLocalCatalog } from './catalog/local.mjs';
import { createYandexClient } from './providers/yandex/adapter-client.mjs';
import { createYandexCatalog } from './catalog/yandex.mjs';
import { createAdmin } from './admin/admin.mjs';
import { createApi } from './api/router.mjs';
import { createHttpServer } from './http-server.mjs';
import { createSsdp } from './dlna/ssdp.mjs';
import { createWiimController } from './wiim/controller.mjs';
import { createEventHub } from './playback/events.mjs';
import { createQueue } from './playback/queue.mjs';
import { createPlaybackState } from './playback/state.mjs';
import { createPlayer } from './playback/player.mjs';
import { createStaticHandler } from './web/static.mjs';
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
  queryFile: path.join(config.cacheDir, 'search-query.txt'),
});

// Playback subsystem: WiiM controller + server queue + state + SSE.
const events = createEventHub();
const controller = createWiimController({ config, log, warn });
const queue = createQueue({ cacheDir: config.cacheDir, events, log });
const state = createPlaybackState({ controller, queue, events, log, pollMs: config.pollIntervalMs });
const player = createPlayer({ controller, queue, state, events, config });

const api = createApi({ yandexClient, yandexCatalog, controller, queue, player, state, events, config });
const staticHandler = createStaticHandler({ root: path.join(PROJECT_ROOT, 'frontend', 'dist'), log });

const admin = createAdmin({
  client: yandexClient,
  yandexCatalog,
  config,
  getRuntime: () => ({ ssdp: ssdp.stats() }),
});

const server = createHttpServer({ config, udn, localCatalog, yandexClient, yandexCatalog, admin, api, staticHandler });
const ssdp = createSsdp({
  host: config.host,
  port: config.port,
  serverName: config.serverName,
  udn,
  log,
  warn,
});

server.listen(config.port, config.bindHost, async () => {
  log(`${config.friendlyName} ${config.version} listening on ${config.baseUrl} (bind ${config.bindHost})`);
  log(`Device UUID: ${udn}`);
  log(`Media dir: ${config.mediaDir}`);
  log(`Yandex Music: ${yandexClient.enabled ? 'enabled' : 'disabled (no YANDEX_MUSIC_TOKEN)'}`);
  log(`Web UI: ${config.baseUrl}/ · Admin API: ${config.baseUrl}/admin`);
  ssdp.start();

  try {
    await controller.start();
    const dev = controller.selected();
    if (dev) log(`WiiM device: ${dev.friendlyName} (${dev.modelName}) at ${dev.ip}`);
    else warn('WiiM device: none selected (open /devices to discover or add an IP)');
  } catch (e) {
    warn('WiiM controller start failed:', e.message);
  }
  state.start();
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`Received ${signal}, shutting down`);
  try {
    state.stop();
  } catch {}
  try {
    events.close();
  } catch {}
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
