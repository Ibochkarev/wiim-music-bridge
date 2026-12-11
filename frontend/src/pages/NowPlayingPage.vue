<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Heart, ListMusic, Pause, Play, Radio as RadioIcon, SkipBack, SkipForward, Square, Volume2, VolumeX } from 'lucide-vue-next';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { api } from '../services/api';
import { formatTime } from '../utils/format';
import { transportStateKey } from '../utils/quality';
import type { MusicItem } from '../types/api';
import CoverArt from '../components/ui/CoverArt.vue';
import StatusPill from '../components/ui/StatusPill.vue';

const router = useRouter();
const { t } = useI18n();
const toast = useToast();
const { playback, currentQueueItem, isPlaying, isOnline, toggle, next, previous, stop, seek, volume, mute, queue } = usePlayer();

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
const currentTrackId = computed(() => {
  const match = /\/yandex\/stream\/([^/?#]+)/.exec(playback.value?.track?.uri || '');
  return match ? decodeURIComponent(match[1]) : null;
});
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
const remaining = computed(() => Math.max(0, duration.value - position.value));

// What the server knows about the stream quality (the renderer reports none).
const streamParts = computed(() => {
  const info = playback.value?.streamInfo;
  if (!info) return [];
  const parts = [];
  if (info.codec) parts.push(String(info.codec).toUpperCase());
  if (info.sampleRate) {
    const khz = info.sampleRate / 1000;
    parts.push(`${info.bitDepth || '?'}/${Number.isInteger(khz) ? khz : khz.toFixed(1)}`);
  }
  if (info.bitrateKbps) parts.push(`${info.bitrateKbps} kbps`);
  return parts;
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
  const trackId = currentQueueItem.value?.trackId;
  if (!trackId) return;
  try {
    await api.likeTrack(trackId);
    toast.success(t('common.like'));
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  }
}
</script>

<template>
  <div class="stack player">
    <div v-if="coverSrc" class="ambient" :style="{ backgroundImage: 'url(' + coverSrc + ')' }" aria-hidden="true" />

    <!-- One panel: artwork, metadata, progress and transport, as in Tidal/Yandex. -->
    <section class="card player-card">
      <div class="layout">
        <div class="art-panel">
          <CoverArt :src="coverSrc" :alt="album || title" :icon="live && !coverSrc ? RadioIcon : undefined" class="art" />
        </div>

        <div class="info-panel">
          <div class="meta">
            <h2 class="title">{{ title }}</h2>
            <p class="artist muted">{{ artist }}</p>
            <p v-if="showAlbum" class="album muted small">{{ album }}</p>
            <div class="row pills" :title="streamMime">
              <StatusPill :label="t(transportStateKey(playback?.transport?.state))" :tone="isOnline ? 'ok' : 'warning'" />
              <StatusPill :label="playback?.device?.name ?? t('player.wiimOffline')" :tone="isOnline ? 'info' : 'warning'" />
              <StatusPill v-for="part in streamParts" :key="part" :label="part" tone="neutral" />
              <StatusPill v-if="!streamParts.length" :label="t('quality.unknown')" tone="unknown" />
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
              <span>{{ formatTime(position) }}</span>
              <span>-{{ formatTime(remaining) }}</span>
            </div>
          </div>
          <div v-else class="row live">
            <span class="live-badge">LIVE</span>
          </div>

          <div class="row transport">
            <button type="button" class="btn icon ghost" :disabled="!isOnline" :aria-label="t('common.previous')" @click="previous()">
              <SkipBack :size="20" aria-hidden="true" />
            </button>
            <button type="button" class="btn icon primary big" :disabled="!isOnline" :aria-label="isPlaying ? t('common.pause') : t('common.play')" @click="toggle()">
              <Pause v-if="isPlaying" :size="22" aria-hidden="true" />
              <Play v-else :size="22" aria-hidden="true" />
            </button>
            <button type="button" class="btn icon ghost" :disabled="!isOnline" :aria-label="t('common.stop')" @click="stop()">
              <Square :size="18" aria-hidden="true" />
            </button>
            <button type="button" class="btn icon ghost" :disabled="!isOnline" :aria-label="t('common.next')" @click="next()">
              <SkipForward :size="20" aria-hidden="true" />
            </button>
          </div>

          <div class="row utility">
            <button type="button" class="btn icon ghost" :aria-label="t('common.like')" :disabled="!currentQueueItem" @click="likeCurrent">
              <Heart :size="18" aria-hidden="true" />
            </button>
            <button type="button" class="btn icon ghost" :aria-label="t('nav.queue')" @click="router.push('/queue')">
              <ListMusic :size="18" aria-hidden="true" />
            </button>
            <span class="spacer" />
            <button type="button" class="btn icon ghost" :aria-label="playback?.muted ? t('player.unmute') : t('player.mute')" :disabled="!isOnline" @click="mute(!playback?.muted)">
              <VolumeX v-if="playback?.muted" :size="18" aria-hidden="true" />
              <Volume2 v-else :size="18" aria-hidden="true" />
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
            <span class="muted small vol-value">{{ playback?.volume ?? '—' }}</span>
          </div>

          <p v-if="upNext && !live" class="muted small up-next">{{ t('player.upNext') }}: {{ upNext.title }} · {{ upNext.artist }}</p>
        </div>
      </div>
    </section>

    <section v-if="upcoming.length" class="card stack queue-preview">
      <div class="card-head">
        <h2 class="section-title">{{ t('queue.serverQueue') }}</h2>
        <RouterLink class="btn sm ghost" to="/queue">{{ t('nav.queue') }}</RouterLink>
      </div>
      <ul class="up-list">
        <li v-for="(item, i) in upcoming" :key="item.id">
          <span class="muted small up-index">{{ i + 1 }}</span>
          <span class="ellipsis">{{ item.title }} · {{ item.artist }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.player {
  max-width: 62rem;
  margin: 0 auto;
}
/* Ambient cover glow behind the player (fixed, so no scroll repaint cost). */
.ambient {
  position: fixed;
  inset: -20%;
  z-index: -1;
  background-size: cover;
  background-position: center;
  filter: blur(5rem) saturate(1.2);
  opacity: 0.18;
  pointer-events: none;
}
.player-card {
  padding: var(--space-6);
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-6);
  align-items: start;
}
.art-panel {
  width: min(100%, 18rem);
  margin-inline: auto;
}
.art {
  width: 100%;
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-md);
}
.info-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  min-width: 0;
}
.meta {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.title {
  font-size: var(--text-2xl);
  line-height: 1.2;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}
.artist {
  font-size: var(--text-md);
}
.small {
  font-size: var(--text-xs);
}
.pills {
  flex-wrap: wrap;
}
.pills:first-of-type {
  margin-top: var(--space-1);
}
.timeline .range {
  width: 100%;
}
.range {
  appearance: none;
  -webkit-appearance: none;
  height: 2rem;
  background: linear-gradient(to right, var(--color-accent) var(--fill, 0%), var(--color-surface-secondary) var(--fill, 0%)) center / 100% 0.25rem no-repeat;
  border-radius: var(--radius-full);
  cursor: pointer;
}
.range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 1rem;
  height: 1rem;
  border-radius: 50%;
  background: var(--color-accent);
  border: 2px solid var(--color-surface);
  box-shadow: var(--shadow-sm);
}
.range::-moz-range-thumb {
  width: 1rem;
  height: 1rem;
  border-radius: 50%;
  background: var(--color-accent);
  border: 2px solid var(--color-surface);
}
.range:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.times {
  justify-content: space-between;
  font-variant-numeric: tabular-nums;
}
.live {
  justify-content: flex-start;
  gap: var(--space-2);
}
.live-badge {
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--color-danger);
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-full);
  padding: 0.0625rem 0.5rem;
}
.transport {
  justify-content: center;
  gap: var(--space-4);
}
/* Music-player convention: round transport controls. */
.transport .btn,
.utility .btn {
  border-radius: 50%;
}
.big {
  min-width: 3.5rem;
  min-height: 3.5rem;
}
.utility {
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}
.utility .spacer {
  flex: 1;
}
.range.volume {
  width: 8rem;
}
.vol-value {
  min-width: 2ch;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.up-next {
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.queue-preview {
  gap: var(--space-2);
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.card-head .section-title {
  margin-bottom: 0;
}
.up-list {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.up-list li {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
}
.up-index {
  min-width: 1ch;
  text-align: right;
}
.ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Artwork beside the controls when there is room (Tidal/Yandex pattern). */
@media (min-width: 50rem) {
  .layout {
    grid-template-columns: minmax(0, 20rem) minmax(0, 1fr);
    gap: var(--space-8);
  }
  .art-panel {
    width: 100%;
  }
  .art {
    border-radius: var(--radius-xl);
  }
}

/* Phones: keep artwork below the Tidal-style large block so transport stays reachable. */
@media (max-width: 49.9375rem) {
  .player-card {
    padding: var(--space-4);
  }
  .layout {
    gap: var(--space-4);
  }
  .art-panel {
    width: min(100%, 14rem);
  }
  .info-panel {
    gap: var(--space-4);
  }
}

/* Short screens: compact rhythm so the player fits without scrolling. */
@media (max-height: 40rem) {
  .player {
    gap: var(--space-2);
  }
  .player-card {
    padding: var(--space-3);
  }
  .info-panel {
    gap: var(--space-2);
  }
  .big {
    min-width: 3rem;
    min-height: 3rem;
  }
  .title {
    font-size: var(--text-lg);
  }
}
@media (max-height: 40rem) and (min-width: 50rem) {
  .layout {
    grid-template-columns: minmax(0, 10rem) minmax(0, 1fr);
    gap: var(--space-4);
  }
  .art-panel {
    width: 100%;
  }
}
</style>
