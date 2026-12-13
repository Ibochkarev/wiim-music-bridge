<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../services/api';
import type { LogEntry, ServerStatus } from '../types/api';
import { usePolling } from '../composables/usePolling';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import { formatTime, formatUptime, qualityFromCodec, timeAgo } from '../utils/format';
import { qualityKey, transportStateKey } from '../utils/quality';
import StatusPill from '../components/ui/StatusPill.vue';
import ErrorState from '../components/ui/ErrorState.vue';
import CoverArt from '../components/ui/CoverArt.vue';

const { t, locale } = useI18n();
const router = useRouter();
const toast = useToast();
const { playback, isOnline, devicesLoaded, discoverDevices } = usePlayer();

const status = ref<ServerStatus | null>(null);
const logs = ref<LogEntry[]>([]);
const devices = ref<any[]>([]);
const continueItems = ref<any[]>([]);

const poll = usePolling(async () => {
  const [s, l] = await Promise.all([api.status(), api.logs()]);
  status.value = s;
  logs.value = l.logs.slice(-6).reverse();
  try {
    const d = await api.devices();
    devices.value = d.devices || [];
  } catch {}
  try {
    const c = await api.continueProgress();
    continueItems.value = c.items || [];
  } catch {}
}, 10_000);

const selectedDevice = computed(() => devices.value.find((d) => d.selected) ?? null);
const deviceOffline = computed(() => devicesLoaded.value && !isOnline.value);

async function openContinue(item: any): Promise<void> {
  try {
    if (item.kind === 'album') {
      await router.push({ path: `/music/album/${item.albumId}`, query: item.title ? { title: item.title } : {} });
    } else if (item.kind === 'podcast') {
      await api.playRadio({ provider: 'podcasts', id: item.episodeId, title: item.title || undefined, positionSec: item.positionSec });
    }
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}

const lastStream = computed(() => status.value?.recentStreams?.[0] ?? null);
/** Shows only the tail of the interpreter path; the full path is in the tooltip. */
const pythonLabel = computed(() => {
  const full = status.value?.python || '';
  return full ? full.split('/').slice(-2).join('/') : '—';
});
const quality = computed(() => qualityFromCodec(lastStream.value?.codec, lastStream.value?.bitrate));
const livePlayback = computed(() => Boolean(playback.value?.track) && !(Number(playback.value?.durationSec) || Number(playback.value?.track?.durationSec) || 0));
const transportLabel = computed(() => (playback.value?.transport?.state ? t(transportStateKey(playback.value.transport.state)) : t('common.unknown')));
const playbackTone = computed(() => (playback.value?.transport?.state === 'PLAYING' ? 'ok' : playback.value?.device ? 'info' : 'unknown'));
</script>

<template>
  <div class="stack">
    <ErrorState v-if="poll.error.value" :message="friendlyError(poll.error.value, t)" :retry-label="t('common.retry')" @retry="poll.refresh()" />

    <section v-if="deviceOffline" class="card offline-banner">
      <div class="offline-text">
        <strong>{{ t('overview.deviceOffline') }}</strong>
        <span v-if="selectedDevice?.lastSeenAt" class="muted small">
          {{ t('overview.lastSeen') }}: {{ timeAgo(selectedDevice.lastSeenAt, new Date(), locale) }}
        </span>
      </div>
      <button type="button" class="btn sm" @click="discoverDevices()">{{ t('overview.rediscover') }}</button>
    </section>

    <section class="card stack">
      <div class="card-head">
        <h2 class="section-title">{{ t('overview.bridgeStatus') }}</h2>
        <StatusPill :label="status ? t('common.online') : t('common.loading')" tone="ok" />
      </div>
      <div class="grid stats">
        <div class="stat"><span class="label">{{ t('overview.version') }}</span><span class="value">{{ status?.version ?? '—' }}</span></div>
        <div class="stat"><span class="label">{{ t('overview.uptime') }}</span><span class="value">{{ status ? formatUptime(status.uptimeSec, locale) : '—' }}</span></div>
        <div class="stat"><span class="label">{{ t('overview.node') }}</span><span class="value mono">{{ status?.node ?? '—' }}</span></div>
        <div class="stat"><span class="label">{{ t('overview.python') }}</span><span class="value mono small" :title="status?.python">{{ pythonLabel }}</span></div>
      </div>
    </section>

    <div class="two">
      <section class="card">
        <h2 class="section-title">{{ t('overview.wiimDlna') }}</h2>
        <ul class="facts">
          <li><span>{{ t('overview.serverRunning') }}</span><StatusPill :label="status ? t('common.online') : t('common.loading')" tone="ok" /></li>
          <li><span>{{ t('overview.dlnaAdvertising') }}</span><StatusPill :label="status?.ssdp?.running ? t('devices.advertising') : t('devices.notAdvertising')" :tone="status?.ssdp?.running ? 'ok' : 'warning'" /></li>
          <li><span>{{ t('overview.renderer') }}</span><StatusPill :label="playback?.device?.name ?? t('player.wiimOffline')" :tone="isOnline ? 'ok' : 'warning'" /></li>
          <li><span>{{ t('overview.playback') }}</span><StatusPill :label="transportLabel" :tone="playbackTone" /></li>
        </ul>
        <p v-if="playback?.track" class="now muted">
          {{ playback.track.artist }} — {{ playback.track.title }}
          <span v-if="livePlayback"> · {{ t('player.liveShort') }}</span>
          <span v-else-if="playback.positionSec"> · {{ formatTime(playback.positionSec) }} / {{ formatTime(playback.durationSec) }}</span>
        </p>
      </section>

      <section class="card stack">
        <h2 class="section-title">{{ t('overview.musicServices') }}</h2>
        <div class="service">
          <span class="service-name">{{ t('overview.yandexMusic') }}</span>
          <StatusPill :label="status?.yandex?.enabled ? t('overview.enabled') : t('overview.disabled')" :tone="status?.yandex?.enabled ? 'ok' : 'warning'" />
        </div>
        <p class="muted small">
          {{ t('monitoring.adapter') }}: {{ status?.yandex?.activeChildren ?? 0 }} {{ t('common.active') }} · {{ status?.yandex?.cachedTracks ?? 0 }} {{ t('common.cached') }}
        </p>
        <RouterLink class="btn sm" to="/music">{{ t('overview.openService') }}</RouterLink>
      </section>
    </div>

    <section v-if="continueItems.length" class="card stack">
      <h2 class="section-title">{{ t('overview.continue') }}</h2>
      <div class="row continue-row">
        <button v-for="(item, i) in continueItems" :key="i" type="button" class="continue-card" @click="openContinue(item)">
          <CoverArt :src="item.cover" :alt="item.title || ''" class="continue-cover" />
          <span class="continue-title">{{ item.title || (item.kind === 'album' ? `${t('overview.continueAlbum')} ${item.albumId}` : t('overview.continuePodcast')) }}</span>
          <span class="muted small">{{ item.kind === 'album' ? t('overview.continueAlbum') : t('overview.continuePodcast') }} · {{ formatTime(item.positionSec) }}</span>
        </button>
      </div>
    </section>

    <div class="two">
      <section class="card stack">
        <h2 class="section-title">{{ t('overview.lastRequested') }}</h2>
        <template v-if="lastStream">
          <p class="mono small">track {{ lastStream.trackId }} · {{ lastStream.codec ?? '?' }} · HTTP {{ lastStream.status ?? '?' }}</p>
          <p class="muted small">{{ lastStream.contentType ?? '' }} {{ lastStream.range ? `· range ${lastStream.range}` : '' }}</p>
          <p class="muted small">{{ timeAgo(lastStream.at, new Date(), locale) }}</p>
        </template>
        <p v-else class="muted">{{ t('overview.noStreams') }}</p>
      </section>

      <section class="card stack">
        <h2 class="section-title">{{ t('overview.audioQuality') }}</h2>
        <StatusPill :label="t(qualityKey(quality))" :tone="quality === 'lossless_reported' ? 'ok' : 'neutral'" />
        <p class="muted small">{{ t('overview.codec') }}: {{ lastStream?.codec ?? t('common.unknown') }} · {{ t('overview.bitrate') }}: {{ lastStream?.bitrate ?? t('overview.notAvailable') }}</p>
        <p class="muted small">{{ t('overview.sampleRate') }}: {{ t('overview.notAvailable') }} ({{ t('overview.rendererNoReport') }})</p>
      </section>
    </div>

    <section class="card stack">
      <h2 class="section-title">{{ t('overview.recentActivity') }}</h2>
      <ul class="logs">
        <li v-for="(entry, i) in logs" :key="i" class="mono small">
          <span class="muted">{{ entry.at.slice(11, 19) }}</span>
          <span class="level" :class="entry.level">{{ entry.level }}</span>
          <span class="msg">{{ entry.message }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.card.stack {
  gap: var(--space-3);
}
.card.stack .section-title {
  margin-bottom: 0;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.stats {
  /* auto-fit: the four tiles share the full card width even on wide screens. */
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
}
.stat {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-surface-secondary);
}
.label {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.value {
  font-size: var(--text-lg);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.value.small,
.small {
  font-size: var(--text-xs);
}
.two {
  display: grid;
  gap: var(--space-4);
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
}
.facts {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.facts li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
}
.now {
  margin-top: var(--space-3);
}
.service {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.service-name {
  font-weight: 600;
}
.logs {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.logs li {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
}
.logs li > span:not(.msg) {
  flex: 0 0 auto;
}
.logs .msg {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}
.level {
  text-transform: uppercase;
  min-width: 3rem;
}
.level.error {
  color: var(--color-danger);
}
.level.warn {
  color: var(--color-warning);
}
.offline-banner {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  border-color: var(--color-warning);
}
.offline-text {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  flex: 1 1 auto;
  min-width: 0;
}
.continue-row {
  flex-wrap: nowrap;
  overflow-x: auto;
  padding-bottom: var(--space-2);
}
.continue-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  width: 9rem;
  flex: 0 0 auto;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  color: var(--color-text-primary);
  text-align: left;
  cursor: pointer;
}
.continue-cover {
  width: 100%;
}
.continue-title {
  font-weight: 600;
  font-size: var(--text-sm);
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
/* Log text wraps (see `.logs .msg` above): a nowrap/ellipsis rule here used
   to override the wrap and clip every long line with an ellipsis. */
</style>
