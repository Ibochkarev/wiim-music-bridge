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
import { createZvukClient } from './providers/zvuk/client.mjs';
import { createZvukCatalog } from './catalog/zvuk.mjs';
import { createLosslessCatalog } from './catalog/lossless.mjs';
import { createStationStore } from './providers/lossless/station-store.mjs';
import { createLosslessRadio } from './providers/lossless/lossless-radio.mjs';
import { createRadioRecord } from './providers/radiorecord/radio-record.mjs';
import { createRadioRecordCatalog } from './catalog/radiorecord.mjs';
import { createPromoDJ } from './providers/promodj/promodj.mjs';
import { createPromoDJCatalog } from './catalog/promodj.mjs';
import { createPodcastProvider } from './providers/podcast/podcast.mjs';
import { createFeedStore } from './providers/podcast/feed-store.mjs';
import { createPodcastCatalog } from './catalog/podcasts.mjs';
import { createProgressStore, playingTrackId, playingPodcastEpisodeId } from './playback/progress-store.mjs';
import { parseStreamUri } from './playback/stream-uri.mjs';
import { getYandexStreamMetrics } from './streaming/yandex-proxy.mjs';
import { getZvukStreamMetrics } from './streaming/zvuk-proxy.mjs';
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
const zvukClient = createZvukClient(config);
const zvukCatalog = createZvukCatalog({
  client: zvukClient,
  baseUrl: config.baseUrl,
  language: config.language,
  queryFile: path.join(config.cacheDir, 'zvuk-search-query.txt'),
});

// Lossless Radio: user stations live in the data dir, curated ones in code.
const stationStore = createStationStore({ dataDir: config.dataDir, log });
const lossless = createLosslessRadio({ store: stationStore, log });
const losslessCatalog = createLosslessCatalog({ radio: lossless, baseUrl: config.baseUrl, language: config.language });
const radioRecord = createRadioRecord({ log });
const radioRecordCatalog = createRadioRecordCatalog({ provider: radioRecord, baseUrl: config.baseUrl, language: config.language });
const promoDJ = createPromoDJ({ log });
const promoDJCatalog = createPromoDJCatalog({ provider: promoDJ, baseUrl: config.baseUrl, language: config.language });
const feedStore = createFeedStore({ dataDir: config.dataDir, log });
const podcasts = createPodcastProvider({ log, extraFeeds: () => feedStore.list() });
const podcastCatalog = createPodcastCatalog({ provider: podcasts, baseUrl: config.baseUrl, language: config.language });
const progressStore = createProgressStore({ dataDir: config.dataDir, log });
const podcastProgressStore = createProgressStore({ dataDir: config.dataDir, log, fileName: 'podcast-progress.json' });

// Provider registry: one catalog per source, shared by DLNA and the Web API.
const registry = createProviderRegistry();
registry.registerCatalog('yandex', yandexCatalog);
registry.registerCatalog('zvuk', zvukCatalog);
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
/** @type {(info?: { kind: string, id: string|null }) => Promise<void>} */
let handleTrackEnd = async () => {};
const waveFeedbackSent = new Set();
const waveFeedbackClients = { yandex: yandexClient, zvuk: zvukClient };
const state = createPlaybackState({
  controller, queue, events, log, pollMs: config.pollIntervalMs,
  onTrackEnd: (info) => handleTrackEnd(info),
  describeStream: (uri) => describeStream(uri, { lossless, recentStreams: getRecentStreams }),
  // Rotor feedback only for tracks issued by a wave session; deduped here so
  // steady-state polls never spawn the adapter (the adapter dedupes again).
  onTrackEvent: (e) => {
    const provider = e.provider === 'zvuk' ? 'zvuk' : 'yandex';
    const client = waveFeedbackClients[provider];
    if (!client.isWaveTrack(e.trackId)) return;
    const key = `${provider}:${e.trackId}:${e.type}`;
    if (waveFeedbackSent.has(key)) return;
    waveFeedbackSent.add(key);
    if (waveFeedbackSent.size > 500) waveFeedbackSent.delete(waveFeedbackSent.keys().next().value);
    void client.waveFeedback(e.type, e.trackId, e.playedSec);
  },
});
const player = createPlayer({ controller, queue, state, config });

// Album/audiobook + podcast episode progress: periodically record the
// current position so album pages and the Overview shelf can offer
// "continue" (dataDir/album-progress.json, podcast-progress.json).
const progressTimer = setInterval(() => {
  try {
    const snap = state.get();
    const transport = snap?.transport?.state;
    if (transport !== 'PLAYING' && transport !== 'PAUSED_PLAYBACK') return;
    const pos = Number(snap.positionSec || 0);
    const dur = Number(snap.durationSec || 0);
    if (pos < 5 || (dur && pos >= dur - 10)) return;
    // Podcast episodes play out-of-band via the radio proxy; match by URI.
    const podcastId = playingPodcastEpisodeId(snap?.track?.uri);
    if (podcastId) {
      podcastProgressStore.set(podcastId, {
        trackId: podcastId,
        positionSec: pos,
        title: snap.track?.title || undefined,
        cover: snap.track?.cover || undefined,
        showId: podcastId.split(':')[0],
      });
      return;
    }
    const cur = queue.current();
    if (!cur?.albumId || !cur?.trackId) return;
    // The queue can hold a stale album while radio/podcasts play out-of-band;
    // only record when the renderer is actually playing this queue track from
    // the same provider. The album-progress store is Yandex-only (its keys are
    // bare album ids), so Zvuk playback is not written into it.
    const playing = parseStreamUri(snap?.track?.uri);
    if (!playing || playing.provider !== 'yandex' || playing.trackId !== String(cur.trackId)) return;
    progressStore.set(cur.albumId, {
      trackId: cur.trackId,
      positionSec: pos,
      title: snap.track?.title || undefined,
      cover: snap.track?.cover || undefined,
    });
  } catch {}
}, 15_000);
progressTimer.unref?.();

// Next-track prefetch: warm the signed URL of the upcoming track shortly
// before the current one ends (less gap, fewer expired URLs).
let prefetchKey = null;
let prefetchCount = 0;
const prefetchTimer = setInterval(() => {
  try {
    const snap = state.get();
    if (snap?.transport?.state !== 'PLAYING') return;
    const cur = queue.current();
    if (!cur?.trackId) return;
    const playing = parseStreamUri(snap?.track?.uri);
    if (!playing || playing.trackId !== String(cur.trackId) || playing.provider !== (cur.provider || 'yandex')) return;
    const dur = Number(snap.durationSec || 0);
    const pos = Number(snap.positionSec || 0);
    if (!dur || dur < 45 || dur - pos > 35) return;
    const nextIndex = queue.nextIndex();
    if (nextIndex === -1) return;
    const nextItem = queue.snapshot().items[nextIndex];
    if (!nextItem?.trackId) return;
    const nextProvider = nextItem.provider || 'yandex';
    const providerClient = nextProvider === 'zvuk' ? zvukClient : yandexClient;
    if (!providerClient?.enabled) return;
    const key = `${cur.provider || 'yandex'}:${cur.trackId}->${nextProvider}:${nextItem.trackId}`;
    if (prefetchKey === key) return;
    prefetchKey = key;
    const { promise, release } = providerClient.resolve(String(nextItem.trackId));
    log(`[PREFETCH] warming next ${nextProvider} track ${nextItem.trackId}`);
    promise
      .then(() => {
        prefetchCount += 1;
      })
      .catch(() => {})
      .finally(() => {
        try {
          release();
        } catch {}
      });
  } catch {}
}, 5_000);
prefetchTimer.unref?.();

// Endless My Wave in the Web UI: when a wave track ends, append a fresh batch
// and continue. The rotor feedback API is not used (see docs).
let waveRefilling = false;
let podcastAdvancing = false;
/** Plays the next episode of the same podcast show after a natural end. */
async function podcastAutoNext(episodeId) {
  if (podcastAdvancing) return;
  podcastAdvancing = true;
  try {
    const showId = String(episodeId).split(':')[0];
    const eps = await podcasts.episodes(showId);
    const idx = eps.findIndex((e) => e.id === episodeId);
    const nextEp = idx >= 0 ? eps[idx + 1] : null;
    if (nextEp) {
      log(`[PODCAST] auto-next: ${nextEp.title}`);
      await player.playRadio({ providerId: 'podcasts', itemId: nextEp.id, title: nextEp.title, mime: nextEp.mime });
    }
  } catch (e) {
    warn('Podcast auto-next failed:', e.message);
  } finally {
    podcastAdvancing = false;
  }
}
handleTrackEnd = async (info) => {
  if (info?.kind === 'podcast') {
    await podcastAutoNext(info.id);
    return;
  }
  if (waveRefilling) return;
  const item = queue.current();
  if (item?.provider === 'zvuk' && item.zvukWave) {
    waveRefilling = true;
    try {
      const ctx = item.zvukWave;
      const data = ctx.kind === 'radio'
        ? await zvukClient.radio(ctx.type, ctx.id, { session: ctx.session, limit: 10 })
        : await zvukClient.wave({ genres: ctx.genre ? [ctx.genre] : [], limit: 10 });
      const known = new Set(queue.snapshot().items.map((i) => `${i.provider || 'yandex'}:${i.trackId}`));
      for (const tr of data.tracks || []) {
        const key = `zvuk:${tr.track_id}`;
        if (known.has(key)) continue;
        known.add(key);
        queue.add({
          provider: 'zvuk',
          trackId: tr.track_id,
          title: tr.title,
          artist: tr.artist,
          album: tr.album,
          cover: tr.cover,
          durationSec: tr.duration_sec,
          zvukWave: { ...ctx, session: data.session },
        });
      }
      const nextIndex = queue.nextIndex();
      if (nextIndex !== -1) await player.playIndex(nextIndex);
    } catch (e) {
      warn('Zvuk wave refill failed:', e.message);
    } finally {
      waveRefilling = false;
    }
    return;
  }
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

const api = createApi({
  yandexClient,
  yandexCatalog,
  zvukClient,
  lossless,
  stationStore,
  radioRecord,
  promoDJ,
  podcasts,
  podcastFeedStore: feedStore,
  progressStore,
  podcastProgressStore,
  controller,
  queue,
  player,
  state,
  events,
  config,
});
const staticHandler = createStaticHandler({ root: path.join(PROJECT_ROOT, 'frontend', 'dist'), log, enabled: !config.uiDisabled });

const admin = createAdmin({
  client: yandexClient,
  yandexCatalog,
  zvukClient,
  config,
  getRuntime: () => ({
    ssdp: ssdp.stats(),
    yandexStreamRefresh: { ...getYandexStreamMetrics(), prefetches: prefetchCount },
    zvukStreamRefresh: getZvukStreamMetrics(),
  }),
});

const handler = createRequestHandler({ config, udn, localCatalog, yandexClient, zvukClient, catalogs: registry.catalogEntries(), registry, admin, api, staticHandler });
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
  log(`Zvuk: ${zvukClient.enabled ? `enabled (quality ${zvukClient.quality})` : 'disabled (no ZVUK_TOKEN)'}`);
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
  try {
    zvukClient.shutdown();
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
