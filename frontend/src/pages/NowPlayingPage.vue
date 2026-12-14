<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  Heart,
  ListMusic,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Radio as RadioIcon,
  SkipBack,
  SkipForward,
  Speaker,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-vue-next';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { api } from '../services/api';
import { formatTime } from '../utils/format';
import type { MusicItem } from '../types/api';
import CoverArt from '../components/ui/CoverArt.vue';

const router = useRouter();
const { t } = useI18n();
const toast = useToast();
const { playback, currentQueueItem, currentTrackId, isPlaying, isOnline, sleepEndsAt, toggle, next, previous, stop, seek, volume, mute, setSleep, cancelSleep, queue } = usePlayer();

// Local position while dragging; synced from the renderer otherwise.
const position = ref(0);
watch(
  () => playback.value?.positionSec,
  (value) => {
    position.value = value ?? 0;
  },
  { immediate: true }
);

const duration = computed(() => playback.value?.durationSec || playback.value?.track?.durationSec || 0);
const progress = computed(() => (duration.value > 0 ? Math.min(100, (position.value / duration.value) * 100) : 0));
// The renderer may not expose a cover/title for tracks started from WiiM Home:
// enrich from the provider by track id (metadata only, no stream resolve).
// `currentTrackId` comes from usePlayer (queue item or parsed stream URI).
const providerTrack = ref<MusicItem | null>(null);
watch(
  currentTrackId,
  async (id) => {
    providerTrack.value = null;
    if (!id) return;
    try {
      providerTrack.value = (await api.trackInfo(id)).track;
    } catch {}
  },
  { immediate: true }
);
const coverSrc = computed(() => currentQueueItem.value?.cover ?? playback.value?.track?.cover ?? providerTrack.value?.cover ?? null);
const live = computed(() => Boolean(playback.value?.track) && duration.value <= 0);
const title = computed(() => playback.value?.track?.title || providerTrack.value?.title || t('player.nothingPlaying'));
const artist = computed(() => playback.value?.track?.artist || providerTrack.value?.artist || (live.value ? t('player.liveStream') : ''));
const album = computed(() => playback.value?.track?.album || providerTrack.value?.album || '');
const showAlbum = computed(() => Boolean(album.value) && album.value.toLowerCase() !== title.value.toLowerCase());
const subtitle = computed(() => [artist.value, showAlbum.value ? album.value : ''].filter(Boolean).join(' · '));
const remaining = computed(() => Math.max(0, duration.value - position.value));

// Sleep timer preset chosen on this page (minutes; 0 = off). The authoritative
// end time comes from the server (sleepEndsAt); the remaining time derives from it.
const sleepPreset = ref(0);
const sleepRemainingSec = computed(() => {
  if (!sleepEndsAt.value) return 0;
  return Math.max(0, Math.round((new Date(sleepEndsAt.value).getTime() - Date.now()) / 1000));
});
function applySleep(minutes: number): void {
  sleepPreset.value = minutes;
  if (minutes === 0) void cancelSleep();
  else void setSleep(minutes);
}

/** Clock with zero-padded minutes, as on the WiiM Home player ("00:00", "-03:32"). */
function clock(sec: number): string {
  const total = Math.max(0, Math.floor(Number(sec) || 0));
  if (total >= 3600) return formatTime(total);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// What the server knows about the stream quality (the renderer reports none).
// Honest values only: no codec/bitrate is invented from the MIME type.
const qualityLabel = computed(() => {
  const info = playback.value?.streamInfo;
  if (!info) return '';
  const parts: string[] = [];
  if (info.bitrateKbps) parts.push(`${info.bitrateKbps} kbps`);
  if (info.sampleRate) {
    const khz = info.sampleRate / 1000;
    parts.push(`${info.bitDepth || '?'}‑bit/${Number.isInteger(khz) ? khz : khz.toFixed(1)} kHz`);
  }
  if (parts.length) return parts.join(' | ');
  return info.codec ? String(info.codec).toUpperCase() : '';
});
const streamMime = computed(() => playback.value?.streamInfo?.mime || '');

const upNext = computed(() => {
  const q = queue.value;
  if (!q) return null;
  const index = q.currentIndex + 1;
  return index < q.items.length ? q.items[index] : null;
});

/** The next few tracks; the preview card is hidden when there are none. */
const upcoming = computed(() => {
  const q = queue.value;
  if (!q) return [];
  return q.items.slice(q.currentIndex + 1, q.currentIndex + 4);
});

/** Seek is sent on change (not on every input event). */
function onSeek(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  position.value = value;
  void seek(value);
}

function onVolume(event: Event): void {
  void volume(Number((event.target as HTMLInputElement).value));
}

async function likeCurrent(): Promise<void> {
  const trackId = currentTrackId.value;
  if (!trackId) return;
  try {
    await api.likeTrack(trackId);
    toast.success(t('common.like'));
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  }
}

// Overflow ("...") menu next to the title.
const menuOpen = ref(false);
function closeMenu(): void {
  menuOpen.value = false;
}
function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') closeMenu();
}
onMounted(() => {
  document.addEventListener('click', closeMenu);
  document.addEventListener('keydown', onDocumentKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', closeMenu);
  document.removeEventListener('keydown', onDocumentKeydown);
});

async function menuLike(): Promise<void> {
  menuOpen.value = false;
  await likeCurrent();
}
function menuStop(): void {
  menuOpen.value = false;
  void stop();
}
</script>

<template>
  <div class="player">
    <div v-if="coverSrc" class="ambient" :style="{ backgroundImage: 'url(' + coverSrc + ')' }" aria-hidden="true" />
    <div class="shade" aria-hidden="true" />

    <!-- WiiM Home-style stage: artwork, quality pill, metadata, timeline, transport. -->
    <section class="stage">
      <CoverArt :src="coverSrc" :alt="album || title" :icon="live && !coverSrc ? RadioIcon : undefined" eager class="art" />

      <div class="quality-row">
        <span v-if="qualityLabel && !live" class="quality-pill" :title="streamMime">{{ qualityLabel }}</span>
        <span v-else-if="live" class="live-pill">{{ t('player.liveShort') }}</span>
        <span v-else class="unknown-pill">{{ t('quality.unknown') }}</span>
      </div>

      <div class="meta-row">
        <div class="meta-text">
          <h2 class="title">{{ title }}</h2>
          <p v-if="subtitle" class="subtitle muted">{{ subtitle }}</p>
        </div>
        <div class="menu-wrap">
          <button
            type="button"
            class="btn icon ghost menu-btn"
            :aria-label="t('common.actions')"
            aria-haspopup="menu"
            :aria-expanded="menuOpen"
            @click.stop="menuOpen = !menuOpen"
          >
            <MoreHorizontal :size="20" aria-hidden="true" />
          </button>
          <div v-if="menuOpen" class="menu" role="menu" @click.stop>
            <button type="button" role="menuitem" :disabled="!currentTrackId" @click="menuLike">
              <Heart :size="15" aria-hidden="true" /> {{ t('common.like') }}
            </button>
            <button type="button" role="menuitem" @click="menuOpen = false; router.push('/queue')">
              <ListMusic :size="15" aria-hidden="true" /> {{ t('nav.queue') }}
            </button>
            <button type="button" role="menuitem" :disabled="!isOnline" @click="menuStop">
              <Square :size="13" fill="currentColor" aria-hidden="true" /> {{ t('common.stop') }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="duration > 0" class="timeline">
        <input
          class="range"
          type="range"
          min="0"
          :max="Math.max(duration, 1)"
          step="1"
          :value="position"
          :aria-label="t('player.seek')"
          :disabled="!isOnline || !duration"
          :style="{ '--fill': progress + '%' }"
          @change="onSeek"
        />
        <div class="row times muted small">
          <span>{{ clock(position) }}</span>
          <span>-{{ clock(remaining) }}</span>
        </div>
      </div>

      <div class="row transport">
        <button type="button" class="btn icon ghost round" :aria-label="t('common.like')" :disabled="!currentTrackId" @click="likeCurrent">
          <Heart :size="20" aria-hidden="true" />
        </button>
        <button type="button" class="btn icon ghost round" :disabled="!isOnline" :aria-label="t('common.previous')" @click="previous()">
          <SkipBack :size="22" fill="currentColor" aria-hidden="true" />
        </button>
        <button type="button" class="btn big-play" :disabled="!isOnline" :aria-label="isPlaying ? t('common.pause') : t('common.play')" @click="toggle()">
          <Pause v-if="isPlaying" :size="28" fill="currentColor" aria-hidden="true" />
          <Play v-else :size="28" fill="currentColor" aria-hidden="true" />
        </button>
        <button type="button" class="btn icon ghost round" :disabled="!isOnline" :aria-label="t('common.next')" @click="next()">
          <SkipForward :size="22" fill="currentColor" aria-hidden="true" />
        </button>
        <button type="button" class="btn icon ghost round" :disabled="!isOnline" :aria-label="t('common.stop')" @click="stop()">
          <Square :size="17" fill="currentColor" aria-hidden="true" />
        </button>
      </div>

      <div class="row volume-row">
        <button type="button" class="btn icon ghost round sm-btn" :aria-label="playback?.muted ? t('player.unmute') : t('player.mute')" :disabled="!isOnline" @click="mute(!playback?.muted)">
          <VolumeX v-if="playback?.muted" :size="19" aria-hidden="true" />
          <Volume2 v-else :size="19" aria-hidden="true" />
        </button>
        <input
          class="range volume"
          type="range"
          min="0"
          max="100"
          step="1"
          :value="playback?.volume ?? 0"
          :style="{ '--fill': (playback?.volume ?? 0) + '%' }"
          :aria-label="t('player.volume')"
          :disabled="!isOnline"
          @change="onVolume"
        />
        <span class="vol-value">{{ playback?.volume ?? '—' }}</span>
        <button type="button" class="btn icon ghost round sm-btn" :aria-label="t('nav.queue')" @click="router.push('/queue')">
          <ListMusic :size="19" aria-hidden="true" />
        </button>
      </div>

      <p v-if="upNext && !live" class="up-next">{{ t('player.upNext') }}: {{ upNext.title }} · {{ upNext.artist }}</p>

      <div class="row sleep-row">
        <span class="muted small sleep-label">
          <Moon :size="14" aria-hidden="true" /> {{ t('player.sleepTimer') }}<span v-if="sleepEndsAt"> · {{ clock(sleepRemainingSec) }}</span>
        </span>
        <button
          v-for="m in [0, 5, 15, 30, 60]"
          :key="m"
          type="button"
          class="btn sm sleep-btn"
          :class="{ primary: m === 0 ? !sleepEndsAt : sleepPreset === m && !!sleepEndsAt }"
          @click="applySleep(m)"
        >
          {{ m === 0 ? t('player.sleepOff') : `${m}m` }}
        </button>
      </div>

      <div class="device-bar">
        <RouterLink to="/devices" class="device-pill">
          <Speaker :size="17" aria-hidden="true" />
          <span class="device-name">{{ playback?.device?.name ?? t('player.wiimOffline') }}</span>
        </RouterLink>
        <button type="button" class="btn icon ghost round bar-btn" :disabled="!isOnline" :aria-label="playback?.muted ? t('player.unmute') : t('player.mute')" @click="mute(!playback?.muted)">
          <VolumeX v-if="playback?.muted" :size="19" aria-hidden="true" />
          <Volume2 v-else :size="19" aria-hidden="true" />
        </button>
      </div>
    </section>

    <section v-if="upcoming.length" class="queue-preview">
      <div class="card-head">
        <h2 class="section-title">{{ t('queue.serverQueue') }}</h2>
        <RouterLink class="btn sm ghost" to="/queue">{{ t('nav.queue') }}</RouterLink>
      </div>
      <ol class="up-list">
        <li v-for="(item, i) in upcoming" :key="item.id">
          <span class="up-index">{{ i + 1 }}</span>
          <span class="ellipsis">{{ item.title }} · {{ item.artist }}</span>
        </li>
      </ol>
    </section>
  </div>
</template>

<style scoped>
/* The player is always dark and immersive (WiiM Home pattern), in both app themes. */
.player {
  position: relative;
  color-scheme: dark;
  color: #fff;
  max-width: 30rem;
  margin: 0 auto;
  background: #0b0b0d;
  border-radius: var(--radius-xl);
  padding: var(--space-5) var(--space-4);
  overflow: hidden;
  isolation: isolate;
  --p-muted: rgb(255 255 255 / 0.62);
  --p-faint: rgb(255 255 255 / 0.38);
  --p-glass: rgb(255 255 255 / 0.1);
  --p-line: rgb(255 255 255 / 0.16);
  --p-quality-bg: var(--color-quality-bg);
  --p-quality-text: var(--color-quality-text);
  --p-track: rgb(255 255 255 / 0.28);
}
/* Ambient cover glow inside the dark sheet (absolute: no scroll repaint cost). */
.ambient {
  position: absolute;
  inset: -22%;
  z-index: -2;
  background-size: cover;
  background-position: center;
  filter: blur(4rem) saturate(1.35);
  opacity: 0.55;
  pointer-events: none;
}
.shade {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(180deg, rgb(8 8 10 / 0.34), rgb(8 8 10 / 0.52) 45%, rgb(8 8 10 / 0.84));
  pointer-events: none;
}
.stage {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding-top: var(--space-2);
}
.art {
  width: min(100%, 21rem);
  margin-inline: auto;
  border-radius: var(--radius-xl);
  box-shadow: 0 1.5rem 3rem rgb(0 0 0 / 0.5);
  grid-area: art;
}
.quality-row {
  display: flex;
  justify-content: center;
  grid-area: quality;
}
.timeline {
  grid-area: timeline;
}
.transport {
  grid-area: transport;
}
.volume-row {
  grid-area: volume;
}
.up-next {
  grid-area: upnext;
}
.device-bar {
  grid-area: devicebar;
}
.quality-pill {
  background: var(--p-quality-bg);
  color: var(--p-quality-text);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.01em;
  padding: 0.3125rem 0.875rem;
  border-radius: var(--radius-full);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.live-pill {
  color: #ff8a8a;
  border: 1px solid rgb(255 107 107 / 0.55);
  background: rgb(255 90 90 / 0.14);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.1em;
  padding: 0.3125rem 0.75rem;
  border-radius: var(--radius-full);
}
.unknown-pill {
  color: var(--p-muted);
  border: 1px dashed var(--p-line);
  background: rgb(255 255 255 / 0.06);
  font-size: var(--text-xs);
  font-weight: 600;
  padding: 0.3125rem 0.75rem;
  border-radius: var(--radius-full);
}
.meta-row {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  grid-area: meta;
}
.meta-text {
  min-width: 0;
  flex: 1;
}
.title {
  font-size: var(--text-2xl);
  line-height: 1.2;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}
.subtitle {
  font-size: var(--text-md);
  margin-top: var(--space-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.muted {
  color: var(--p-muted);
}
.small {
  font-size: var(--text-xs);
}
.menu-wrap {
  position: relative;
  flex: 0 0 auto;
}
.menu-btn {
  margin-top: -0.25rem;
}
.menu {
  position: absolute;
  right: 0;
  top: calc(100% + var(--space-1));
  z-index: 30;
  min-width: 11rem;
  padding: var(--space-1);
  background: #1d1d22;
  border: 1px solid var(--p-line);
  border-radius: var(--radius-lg);
  transform-origin: top right;
  animation: menu-pop 140ms var(--ease-out-expo);
  box-shadow: 0 0.75rem 2rem rgb(0 0 0 / 0.5);
  display: flex;
  flex-direction: column;
}
.menu button {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: none;
  background: none;
  border-radius: var(--radius-sm);
  text-align: left;
  font-size: var(--text-sm);
  color: #fff;
  min-height: 2.25rem;
  cursor: pointer;
}
.menu button:hover:not(:disabled) {
  background: rgb(255 255 255 / 0.1);
}
.menu button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
@keyframes menu-pop {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(-4px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
.timeline .range {
  width: 100%;
}
.range {
  appearance: none;
  -webkit-appearance: none;
  height: 2rem;
  background: linear-gradient(to right, #fff var(--fill, 0%), var(--p-track) var(--fill, 0%)) center / 100% 0.1875rem no-repeat;
  border-radius: var(--radius-full);
  cursor: pointer;
}
.range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 0.8125rem;
  height: 0.8125rem;
  border-radius: 50%;
  background: #fff;
  border: none;
  box-shadow: 0 0.125rem 0.5rem rgb(0 0 0 / 0.5);
}
.range::-moz-range-thumb {
  width: 0.8125rem;
  height: 0.8125rem;
  border-radius: 50%;
  background: #fff;
  border: none;
  box-shadow: 0 0.125rem 0.5rem rgb(0 0 0 / 0.5);
}
.range:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.times {
  justify-content: space-between;
  font-variant-numeric: tabular-nums;
  margin-top: calc(-1 * var(--space-2));
}
/* White-on-dark overrides for the shared button looks inside the player. */
.player .btn.ghost {
  color: #fff;
  background: transparent;
  border-color: transparent;
}
.player .btn.ghost:hover:not(:disabled) {
  background: rgb(255 255 255 / 0.12);
  border-color: transparent;
}
.player .btn.round {
  border-radius: 50%;
}
.player .btn:disabled {
  opacity: 0.35;
}
.transport {
  align-items: center;
  justify-content: space-between;
  flex-wrap: nowrap;
}
.big-play {
  width: 4.5rem;
  height: 4.5rem;
  min-width: 4.5rem;
  border-radius: 50%;
  border: none;
  background: #fff;
  color: #111114;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  box-shadow: 0 1rem 2.5rem rgb(0 0 0 / 0.45);
  transition: transform var(--motion-fast) var(--ease-standard), opacity var(--motion-fast) var(--ease-standard);
}
.big-play:hover:not(:disabled) {
  transform: scale(1.04);
  background: #fff;
}
.big-play:active:not(:disabled) {
  transform: scale(0.96);
}
.big-play:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.volume-row {
  align-items: center;
  gap: var(--space-3);
}
.sm-btn {
  min-width: 2.5rem;
  min-height: 2.5rem;
}
@media (pointer: coarse) {
  .sm-btn {
    min-width: 2.75rem;
    min-height: 2.75rem;
  }
  .range {
    height: 2.75rem;
  }
  .range::-webkit-slider-thumb,
  .range::-moz-range-thumb {
    width: 1.125rem;
    height: 1.125rem;
  }
}
.range.volume {
  flex: 1;
  min-width: 0;
}
.vol-value {
  min-width: 2ch;
  text-align: right;
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  color: var(--p-muted);
}
.up-next {
  text-align: center;
  font-size: var(--text-xs);
  color: var(--p-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.device-bar {
  display: flex;
  gap: var(--space-2);
  align-items: stretch;
  background: rgb(20 20 24 / 0.55);
  border: 1px solid var(--p-line);
  border-radius: var(--radius-full);
  padding: 0.375rem;
  backdrop-filter: blur(1rem);
  -webkit-backdrop-filter: blur(1rem);
}
.device-pill {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  background: var(--p-glass);
  border-radius: var(--radius-full);
  color: #fff;
  text-decoration: none;
  font-size: var(--text-sm);
  font-weight: 600;
  padding: 0 var(--space-3);
  min-height: 2.75rem;
  transition: background var(--motion-fast) var(--ease-standard);
}
.device-pill:hover {
  background: rgb(255 255 255 / 0.16);
}
.device-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bar-btn {
  width: 2.75rem;
  height: 2.75rem;
  background: var(--p-glass);
  flex: 0 0 auto;
}
.queue-preview {
  margin-top: var(--space-8);
  background: rgb(16 16 20 / 0.55);
  border: 1px solid var(--p-line);
  border-radius: var(--radius-xl);
  padding: var(--space-5);
  backdrop-filter: blur(1rem);
  -webkit-backdrop-filter: blur(1rem);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.queue-preview .section-title {
  margin-bottom: 0;
  color: #fff;
}
.up-list {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  font-size: var(--text-sm);
}
.up-list li {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
}
.up-index {
  color: var(--p-faint);
  font-size: var(--text-xs);
  min-width: 1ch;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Phones: artwork sized by width; transport stays reachable. */
@media (max-width: 39.9375rem) {
  .player {
    padding: var(--space-4) var(--space-3);
  }
  .stage {
    gap: var(--space-3);
  }
  .art {
    width: min(100%, 14rem);
  }
  .title {
    font-size: var(--text-xl);
  }
  /* Duplicated by the queue preview card below on phones. */
  .up-next {
    display: none;
  }
}

/*
 * Wide but short screens (desktop windows, 800x480 dashboards): artwork left,
 * controls right — the vertical stack cannot fit the height otherwise.
 */
@media (min-width: 50rem) and (max-height: 54rem) {
  .player {
    max-width: 58rem;
  }
  .stage {
    display: grid;
    grid-template-columns: 15rem minmax(0, 1fr);
    grid-template-areas:
      'art meta'
      'art timeline'
      'art transport'
      'art volume'
      'art sleep'
      'quality devicebar';
    column-gap: var(--space-8);
    row-gap: var(--space-3);
    align-items: center;
  }
  .art {
    width: 100%;
  }
  .up-next {
    display: none;
  }
  .transport {
    justify-content: flex-start;
    gap: var(--space-6);
  }
}

/*
 * Large desktop screens: two-column stage (artwork left, controls right)
 * scaled up, instead of the 30rem phone-width column.
 */
@media (min-width: 64rem) and (min-height: 54.0625rem) {
  .player {
    max-width: 76rem;
    padding: var(--space-8);
  }
  .stage {
    display: grid;
    grid-template-columns: minmax(0, 30rem) minmax(0, 1fr);
    grid-template-areas:
      'art quality'
      'art meta'
      'art timeline'
      'art transport'
      'art volume'
      'art sleep'
      'art upnext'
      'art devicebar';
    column-gap: var(--space-10);
    row-gap: var(--space-4);
    align-content: center;
    align-items: center;
    min-height: 34rem;
    padding-top: 0;
  }
  .art {
    width: 100%;
    max-width: 30rem;
  }
  .quality-row {
    justify-content: flex-start;
  }
  .quality-row,
  .meta-row,
  .timeline,
  .transport,
  .volume-row,
  .sleep-row,
  .up-next,
  .device-bar {
    max-width: 40rem;
  }
  .title {
    font-size: 2.25rem;
  }
  .transport {
    justify-content: flex-start;
    gap: var(--space-6);
  }
}

/* Very short screens: compact rhythm so the player fits without scrolling. */
@media (max-height: 40rem) {
  .sleep-row {
    display: none;
  }
  .art {
    width: min(100%, 8rem);
  }
  .big-play {
    width: 3.25rem;
    height: 3.25rem;
    min-width: 3.25rem;
  }
  .title {
    font-size: var(--text-lg);
  }
}
/* Short narrow screens (small phones): tighten further so transport stays visible. */
@media (max-height: 40rem) and (max-width: 49.9375rem) {
  .player {
    padding: var(--space-3);
  }
  .stage {
    gap: var(--space-2);
    padding-top: 0;
  }
  .art {
    width: min(100%, 6.5rem);
  }
  .device-pill {
    min-height: 2.5rem;
  }
  .bar-btn {
    width: 2.5rem;
    height: 2.5rem;
  }
}
.sleep-row {
  grid-area: sleep;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.sleep-label {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}
.sleep-btn {
  flex: 0 0 auto;
}
</style>
