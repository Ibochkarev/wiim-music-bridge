<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ChevronUp, Pause, Play, Radio as RadioIcon, SkipBack, SkipForward } from 'lucide-vue-next';
import { usePlayer } from '../../composables/usePlayer';
import { useI18n } from '../../i18n';
import { formatTime } from '../../utils/format';
import CoverArt from '../ui/CoverArt.vue';

const router = useRouter();
const route = useRoute();
const { t } = useI18n();
// On the Now Playing page the full transport is already on screen; the mini
// bar would just duplicate it (phones keep the pill as persistent transport).
const onNowPlaying = computed(() => route.name === 'now-playing');
const { playback, currentQueueItem, isPlaying, isOnline, toggle, next, previous } = usePlayer();

const title = computed(() => playback.value?.track?.title || t('player.nothingPlaying'));
const artist = computed(() => playback.value?.track?.artist || '');
const progress = computed(() => {
  const duration = playback.value?.durationSec || playback.value?.track?.durationSec || 0;
  const position = playback.value?.positionSec || 0;
  return duration > 0 ? Math.min(100, Math.round((position / duration) * 100)) : 0;
});
const positionLabel = computed(() => formatTime(playback.value?.positionSec));
const isLive = computed(() => !(Number(playback.value?.durationSec) || Number(playback.value?.track?.durationSec) || 0));
const durationLabel = computed(() => formatTime(playback.value?.durationSec || playback.value?.track?.durationSec));
const offline = computed(() => !isOnline.value);
const deviceName = computed(() => playback.value?.device?.name ?? t('player.wiimOffline'));
</script>

<template>
  <footer class="mini" :class="{ 'on-now-playing': onNowPlaying }" aria-label="Mini player">
    <div v-if="!isLive" class="top-progress" aria-hidden="true"><span :style="{ width: progress + '%' }" /></div>
    <button type="button" class="info" :aria-label="t('player.openNowPlaying')" :title="t('player.openNowPlaying')" @click="router.push('/now-playing')">
      <CoverArt :src="currentQueueItem?.cover ?? playback?.track?.cover" :alt="playback?.track?.album || title" :icon="isLive ? RadioIcon : undefined" class="art" />
      <span class="text">
        <span class="title">{{ title }}</span>
        <span class="artist muted">{{ artist }}</span>
        <span v-if="offline" class="offline">{{ t('player.wiimOffline') }}</span>
      </span>
      <span class="text m-text">
        <span class="title">{{ deviceName }}</span>
        <span class="artist">{{ title }}{{ artist ? ` · ${artist}` : '' }}</span>
      </span>
      <ChevronUp :size="16" class="expand" aria-hidden="true" />
    </button>
    <div class="controls">
      <button type="button" class="btn icon ghost prev-btn" :disabled="offline" :aria-label="t('common.previous')" @click="previous()">
        <SkipBack :size="18" aria-hidden="true" />
      </button>
      <button type="button" class="btn icon primary" :disabled="offline" :aria-label="isPlaying ? t('common.pause') : t('common.play')" @click="toggle()">
        <Pause v-if="isPlaying" :size="18" aria-hidden="true" />
        <Play v-else :size="18" aria-hidden="true" />
      </button>
      <button type="button" class="btn icon ghost" :disabled="offline" :aria-label="t('common.next')" @click="next()">
        <SkipForward :size="18" aria-hidden="true" />
      </button>
    </div>
    <div v-if="isLive" class="progress-wrap live">
      <span class="time muted">{{ positionLabel }}</span>
      <span class="live-mini">{{ t('player.liveShort') }}</span>
    </div>
    <div v-else class="progress-wrap">
      <span class="time muted">{{ positionLabel }}</span>
      <div class="progress" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100">
        <span :style="{ width: progress + '%' }" />
      </div>
      <span class="time muted">{{ durationLabel }}</span>
    </div>
  </footer>
</template>

<style scoped>
.mini {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(8rem, 14rem);
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-2) var(--space-4);
  border-top: 1px solid var(--color-border);
  background: var(--color-surface);
  box-shadow: 0 -0.25rem 1rem rgb(0 0 0 / 0.06);
  /* Fixed height: track metadata arriving (artist line, offline badge) must
     never resize the bar and shift the content area above it. */
  height: var(--mini-player-height);
  z-index: 15;
}
/* Wide screens: the Now Playing page has its own transport (see script). */
@media (min-width: 40rem) {
  .mini.on-now-playing {
    display: none;
  }
}
.info {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  background: none;
  border: none;
  padding: var(--space-1) var(--space-2);
  margin-left: calc(-1 * var(--space-2));
  border-radius: var(--radius-md);
  text-align: left;
  min-width: 0;
  color: var(--color-text-primary);
  cursor: pointer;
  transition: background var(--motion-fast) var(--ease-standard);
}
.info:hover {
  background: var(--color-surface-hover);
}
.expand {
  color: var(--color-text-muted);
  flex: 0 0 auto;
  margin-left: auto;
}
.art {
  width: 3rem;
  flex: 0 0 3rem;
}
.text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.title {
  font-weight: 600;
  font-size: var(--text-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.artist {
  font-size: var(--text-xs);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.offline {
  font-size: var(--text-xs);
  color: var(--color-warning);
}
.top-progress {
  display: none;
}
.m-text {
  display: none;
}
.controls {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
.controls .btn {
  border-radius: 50%;
}
.progress-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.progress-wrap .progress {
  flex: 1;
}
.live-mini {
  flex: 1;
  text-align: center;
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--color-danger);
}
.progress > span {
  transition: width 400ms var(--ease-standard);
}
.time {
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}
/*
 * Phones: floating dark glass pill above the tab bar (WiiM Home pattern).
 * The desktop bar above keeps the full layout with progress and previous.
 */
@media (max-width: 39.9375rem) {
  .mini {
    position: relative;
    overflow: hidden;
    color-scheme: dark;
    grid-template-columns: minmax(0, 1fr) auto;
    /* Reserve room for the fixed tab bar so the pill floats above it. */
    margin: var(--space-2) var(--space-3) calc(var(--bottom-tabs-height) + var(--safe-bottom) + var(--space-2));
    padding: var(--space-2) var(--space-3);
    border: 1px solid rgb(255 255 255 / 0.12);
    border-radius: var(--radius-xl);
    background: rgb(22 22 27 / 0.94);
    color: #fff;
    box-shadow: 0 0.75rem 1.75rem rgb(0 0 0 / 0.35);
    backdrop-filter: blur(1rem);
    -webkit-backdrop-filter: blur(1rem);
    height: auto;
    min-height: 4rem;
  }
  .top-progress {
    display: block;
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 3px;
    background: rgb(255 255 255 / 0.18);
  }
  .top-progress span {
    display: block;
    height: 100%;
    background: #fff;
    transition: width 400ms var(--ease-standard);
  }
  .mini .art {
    border-radius: 50%;
  }
  .info {
    color: #fff;
  }
  .info:hover {
    background: rgb(255 255 255 / 0.08);
  }
  .text {
    display: none;
  }
  .m-text {
    display: flex;
  }
  .m-text .artist {
    color: rgb(255 255 255 / 0.62);
  }
  .expand {
    display: none;
  }
  .prev-btn {
    display: none;
  }
  .controls .btn.primary {
    background: #fff;
    border-color: #fff;
    color: #111114;
  }
  .controls .btn.primary:hover:not(:disabled) {
    background: #fff;
  }
  .controls .btn.ghost {
    color: #fff;
    background: transparent;
    border-color: transparent;
  }
  .controls .btn.ghost:hover:not(:disabled) {
    background: rgb(255 255 255 / 0.12);
    border-color: transparent;
  }
  .progress-wrap {
    display: none;
  }
}
</style>
