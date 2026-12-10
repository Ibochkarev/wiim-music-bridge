<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Pause, Play, SkipBack, SkipForward, Square, Volume2, VolumeX } from 'lucide-vue-next';
import { usePlayer } from '../composables/usePlayer';
import { useI18n } from '../i18n';
import { formatTime } from '../utils/format';
import CoverArt from '../components/ui/CoverArt.vue';
import StatusPill from '../components/ui/StatusPill.vue';

const { t } = useI18n();
const { playback, currentQueueItem, isPlaying, isOnline, toggle, next, previous, stop, seek, volume, mute } = usePlayer();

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
const title = computed(() => playback.value?.track?.title || t('player.nothingPlaying'));
const artist = computed(() => playback.value?.track?.artist || '');
const album = computed(() => playback.value?.track?.album || '');

/** Seek is sent on change (not on every input event). */
function onSeek(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  position.value = value;
  void seek(value);
}

function onVolume(event: Event): void {
  void volume(Number((event.target as HTMLInputElement).value));
}
</script>

<template>
  <div class="stack player">
    <section class="card hero">
      <CoverArt :src="currentQueueItem?.cover" :alt="album || title" class="cover" />
      <div class="hero-meta">
        <h2 class="title">{{ title }}</h2>
        <p class="artist muted">{{ artist }}</p>
        <p v-if="album" class="album muted small">{{ album }}</p>
        <div class="row pills">
          <StatusPill :label="playback?.transport?.state ?? 'UNKNOWN'" :tone="isOnline ? 'ok' : 'warning'" />
          <StatusPill :label="playback?.device?.name ?? t('player.wiimOffline')" :tone="isOnline ? 'info' : 'warning'" />
        </div>
      </div>
    </section>

    <section class="card controls">
      <input class="range" type="range" min="0" :max="Math.max(duration, 1)" step="1" :value="position" :aria-label="t('common.play')" :disabled="!isOnline || !duration" @change="onSeek" />
      <div class="row times muted small">
        <span>{{ formatTime(position) }}</span>
        <span>{{ formatTime(duration) }}</span>
      </div>
      <div class="row buttons">
        <button type="button" class="btn icon ghost" :disabled="!isOnline" :aria-label="t('common.previous')" @click="previous()"><SkipBack :size="20" aria-hidden="true" /></button>
        <button type="button" class="btn icon primary big" :disabled="!isOnline" :aria-label="isPlaying ? t('common.pause') : t('common.play')" @click="toggle()">
          <Pause v-if="isPlaying" :size="22" aria-hidden="true" />
          <Play v-else :size="22" aria-hidden="true" />
        </button>
        <button type="button" class="btn icon ghost" :disabled="!isOnline" :aria-label="t('common.stop')" @click="stop()"><Square :size="18" aria-hidden="true" /></button>
        <button type="button" class="btn icon ghost" :disabled="!isOnline" :aria-label="t('common.next')" @click="next()"><SkipForward :size="20" aria-hidden="true" /></button>
      </div>
      <div class="row volume">
        <button type="button" class="btn icon ghost" :aria-label="playback?.muted ? t('player.unmute') : t('player.mute')" :disabled="!isOnline" @click="mute(!playback?.muted)">
          <VolumeX v-if="playback?.muted" :size="18" aria-hidden="true" />
          <Volume2 v-else :size="18" aria-hidden="true" />
        </button>
        <input class="range" type="range" min="0" max="100" step="1" :value="playback?.volume ?? 0" :aria-label="t('player.volume')" :disabled="!isOnline" @change="onVolume" />
        <span class="muted small">{{ playback?.volume ?? '—' }}</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.player {
  max-width: 44rem;
  margin: 0 auto;
}
.hero {
  display: flex;
  gap: var(--space-5);
  align-items: center;
  flex-wrap: wrap;
}
.cover {
  width: min(16rem, 45vw);
  flex: 0 0 auto;
}
.hero-meta {
  flex: 1;
  min-width: 12rem;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.title {
  font-size: var(--text-xl);
}
.artist {
  font-size: var(--text-lg);
}
.small {
  font-size: var(--text-xs);
}
.pills {
  margin-top: var(--space-2);
}
.controls {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.range {
  width: 100%;
  accent-color: var(--color-accent);
}
.times {
  justify-content: space-between;
}
.buttons {
  justify-content: center;
  gap: var(--space-3);
}
.big {
  min-width: 3.25rem;
  min-height: 3.25rem;
}
.volume {
  justify-content: center;
}
.volume .range {
  max-width: 18rem;
}
</style>
