/**
 * Application entrypoint: wires configuration, catalog, provider, DLNA server,
 * WiiM controller, playback state/queue and the web API together, and handles
 * graceful shutdown.
 *
 * Two listeners are possible:
 *   HTTP  : DLNA/UPnP + media streaming (+ web UI when TLS is off)
 *   HTTPS : web UI/API/admin only (when WMB_TLS_CERT/WMB_TLS_KEY are set)
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { loadConfig, ensureDeviceUuid, PROJECT_ROOT } from './config/config.mjs';
import { createLocalCatalog } from './catalog/local.mjs';
import { createYandexClient } from './providers/yandex/adapter-client.mjs';
import { createYandexCatalog } from './catalog/yandex.mjs';
import { createLosslessCatalog } from './catalog/lossless.mjs';
import { createStationStore } from './providers/lossless/station-store.mjs';
import { createLosslessRadio } from './providers/lossless/lossless-radio.mjs';
import { createRadioRecord } from './providers/radiorecord/radio-record.mjs';
import { createRadioRecordCatalog } from './catalog/radiorecord.mjs';
import { createPromoDJ } from './providers/promodj/promodj.mjs';
import { createPromoDJCatalog } from './catalog/promodj.mjs';
import { createPodcastProvider } from './providers/podcast/podcast.mjs';
import { createPodcastCatalog } from './catalog/podcasts.mjs';
import { createProgressStore, playingYandexTrackId } from './providers/yandex/progress-store.mjs';
import { createProviderRegistry } from './providers/registry.mjs';
import { createAdmin } from './admin/admin.mjs';
import { createApi } from './api/router.mjs';
import { createRequestHandler } from './http-server.mjs';
import { createSsdp } from './dlna/ssdp.mjs';
import { createWiimController } from './wiim/controller.mjs';
import { createEventHub } from './playback/events.mjs';
import { createQueue } from './playback/queue.mjs';
import { createPlaybackState } from './playback/state.mjs';
import { createPlayer } from './playback/player.mjs';
import { describeStream } from './playback/stream-info.mjs';
import { getRecentStreams } from './streaming/diagnostics.mjs';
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

// Lossless Radio: user stations live in the data dir, curated ones in code.
const stationStore = createStationStore({ dataDir: config.dataDir, log });
const lossless = createLosslessRadio({ store: stationStore, log });
const losslessCatalog = createLosslessCatalog({ radio: lossless, baseUrl: config.baseUrl, language: config.language });
const radioRecord = createRadioRecord({ log });
const radioRecordCatalog = createRadioRecordCatalog({ provider: radioRecord, baseUrl: config.baseUrl, language: config.language });
const promoDJ = createPromoDJ({ log });
const promoDJCatalog = createPromoDJCatalog({ provider: promoDJ, baseUrl: config.baseUrl, language: config.language });
const podcasts = createPodcastProvider({ log });
const podcastCatalog = createPodcastCatalog({ provider: podcasts, baseUrl: config.baseUrl, language: config.language });
const progressStore = createProgressStore({ dataDir: config.dataDir, log });

// Provider registry: one catalog per source, shared by DLNA and the Web API.
const registry = createProviderRegistry();
registry.registerCatalog('yandex', yandexCatalog);
registry.registerCatalog('lossless', losslessCatalog);
registry.registerCatalog('radiorecord', radioRecordCatalog);
registry.registerCatalog('promodj', promoDJCatalog);
registry.registerCatalog('podcasts', podcastCatalog);
registry.registerRadioResolver('lossless', (id) => lossless.resolve(id));
registry.registerRadioResolver('radiorecord', (id) => radioRecord.resolve(id));
registry.registerRadioResolver('promodj', (id) => promoDJ.resolve(id));
registry.registerRadioResolver('podcasts', (id) => podcasts.resolve(id));

// Playback subsystem: WiiM controller + server queue + state + SSE.
const events = createEventHub();
const controller = createWiimController({ config, log, warn });
const queue = createQueue({ cacheDir: config.cacheDir, events, log });
// Assigned below once the player exists; the state manager calls it when a
// track ends naturally.
let handleTrackEnd = async () => {};
const waveFeedbackSent = new Set();
const state = createPlaybackState({
  controller, queue, events, log, pollMs: config.pollIntervalMs,
  onTrackEnd: () => handleTrackEnd(),
  describeStream: (uri) => describeStream(uri, { lossless, recentStreams: getRecentStreams }),
  // Rotor feedback only for tracks issued by a wave session; deduped here so
  // steady-state polls never spawn the adapter (the adapter dedupes again).
  onTrackEvent: (e) => {
    if (!yandexClient.isWaveTrack(e.trackId)) return;
    const key = `${e.trackId}:${e.type}`;
    if (waveFeedbackSent.has(key)) return;
    waveFeedbackSent.add(key);
    if (waveFeedbackSent.size > 500) waveFeedbackSent.delete(waveFeedbackSent.keys().next().value);
    void yandexClient.waveFeedback(e.type, e.trackId, e.playedSec);
  },
});
const player = createPlayer({ controller, queue, state, config });

// Album/audiobook progress: periodically record the current album track
// position so the album page can offer "continue" (dataDir/album-progress.json).
const progressTimer = setInterval(() => {
  try {
    const snap = state.get();
    const cur = queue.current();
    const transport = snap?.transport?.state;
    if (!cur?.albumId || !cur?.trackId) return;
    // The queue can hold a stale album while radio/podcasts play out-of-band;
    // only record when the renderer is actually playing this queue track.
    if (playingYandexTrackId(snap?.track?.uri) !== String(cur.trackId)) return;
    if (transport !== 'PLAYING' && transport !== 'PAUSED_PLAYBACK') return;
    const pos = Number(snap.positionSec || 0);
    const dur = Number(snap.durationSec || 0);
    if (pos >= 5 && (!dur || pos < dur - 10)) {
      progressStore.set(cur.albumId, { trackId: cur.trackId, positionSec: pos });
    }
  } catch {}
}, 15_000);
progressTimer.unref?.();

// Endless My Wave in the Web UI: when a wave track ends, append a fresh batch
// and continue. The rotor feedback API is not used (see docs).
let waveRefilling = false;
handleTrackEnd = async () => {
  if (waveRefilling) return;
  const item = queue.current();
  if (!item || !item.waveStation) return;
  waveRefilling = true;
  try {
    const data = await yandexClient.wave(25, item.waveStation);
    const known = new Set(queue.snapshot().items.map((i) => String(i.trackId)));
    for (const tr of data.tracks || []) {
      const id = String(tr.id);
      if (known.has(id)) continue;
      known.add(id);
      queue.add({
        trackId: id,
        title: tr.title,
        artist: tr.artist,
        album: tr.album,
        cover: tr.cover,
        durationSec: tr.duration_sec,
        waveStation: item.waveStation,
      });
    }
    const nextIndex = queue.nextIndex();
    if (nextIndex !== -1) await player.playIndex(nextIndex);
  } catch (e) {
    warn('Wave refill failed:', e.message);
  } finally {
    waveRefilling = false;
  }
};

const api = createApi({ yandexClient, yandexCatalog, lossless, stationStore, radioRecord, promoDJ, podcasts, progressStore, controller, queue, player, state, events, config });
const staticHandler = createStaticHandler({ root: path.join(PROJECT_ROOT, 'frontend', 'dist'), log, enabled: !config.uiDisabled });

const admin = createAdmin({
  client: yandexClient,
  yandexCatalog,
  config,
  getRuntime: () => ({ ssdp: ssdp.stats() }),
});

const handler = createRequestHandler({ config, udn, localCatalog, yandexClient, catalogs: registry.catalogEntries(), registry, admin, api, staticHandler });
const server = http.createServer(handler);

/** @type {import('node:https').Server|null} */
let webServer = null;
if (config.tlsEnabled) {
  try {
    webServer = https.createServer({ cert: fs.readFileSync(config.tlsCert), key: fs.readFileSync(config.tlsKey) }, handler);
  } catch (e) {
    warn(`TLS disabled: cannot read certificate/key (${e.message})`);
  }
}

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
  if (webServer) {
    webServer.listen(config.webPort, config.bindHost, () => {
      log(`Web UI (HTTPS): ${config.webUrl}/ · DLNA stays on ${config.baseUrl}`);
    });
  } else if (config.uiDisabled) {
    log(`Web UI: disabled (headless) · Admin API: ${config.baseUrl}/admin`);
  } else {
    log(`Web UI: ${config.baseUrl}/ · Admin API: ${config.baseUrl}/admin`);
  }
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
  if (webServer) {
    webServer.close();
    if (typeof webServer.closeAllConnections === 'function') webServer.closeAllConnections();
  }
  server.close(() => process.exit(0));
  if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
  // Fallback if close never completes.
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
