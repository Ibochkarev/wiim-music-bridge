<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { X } from 'lucide-vue-next';
import { usePlayer } from '../composables/usePlayer';
import { useI18n } from '../i18n';
import { formatTime } from '../utils/format';
import { transportStateKey } from '../utils/quality';
import CoverArt from '../components/ui/CoverArt.vue';
import StatusPill from '../components/ui/StatusPill.vue';

const { t } = useI18n();
const { playback, queue, isOnline, playIndex, removeFromQueue, clearQueue } = usePlayer();

const isPlayingNow = computed(() => playback.value?.transport?.state === 'PLAYING');

/** Infinite streams have no duration; 0:00 would be misleading. */
const isLive = computed(() => {
  const track = playback.value?.track;
  if (!track) return false;
  return !(Number(track.durationSec) || Number(playback.value?.durationSec) || 0);
});

// Two-step inline confirm instead of a native dialog: first click arms the
// action (with a cancel), second click clears the queue.
const clearing = ref(false);
function onClearClick(): void {
  if (!clearing.value) {
    clearing.value = true;
    return;
  }
  clearing.value = false;
  void clearQueue();
}

// Jump straight to the current track when a long queue is opened.
const scrolledToCurrent = ref(false);
watch(
  () => queue.value?.items.length,
  async (length) => {
    if (!length || scrolledToCurrent.value) return;
    scrolledToCurrent.value = true;
    await nextTick();
    document.querySelector('.row-item.current')?.scrollIntoView({ block: 'center' });
  },
  { immediate: true }
);
</script>

<template>
  <div class="stack narrow">
    <section class="card">
      <h2 class="section-title">{{ t('queue.nowOnWiim') }}</h2>
      <div v-if="playback?.track" class="now">
        <div class="now-art">
          <CoverArt :src="playback.track.cover" :alt="playback.track.title" class="now-cover" />
          <span v-if="isPlayingNow" class="now-eq" aria-hidden="true">
            <span class="eq"><i></i><i></i><i></i></span>
          </span>
        </div>
        <div class="now-meta">
          <span class="title">{{ playback.track.title || t('player.unknownTrack') }}</span>
          <span class="muted">{{ playback.track.artist }}</span>
          <span v-if="isLive" class="live-badge">{{ t('player.liveStream') }}</span>
          <span v-else class="muted small">
            {{ formatTime(playback.positionSec) }} / {{ formatTime(playback.durationSec || playback.track.durationSec) }}
          </span>
        </div>
        <StatusPill :label="t(transportStateKey(playback.transport.state))" :tone="isOnline ? 'ok' : 'warning'" />
      </div>
      <p v-else class="muted">{{ t('player.nothingPlaying') }}</p>
      <p v-if="!isOnline" class="muted small">{{ t('player.wiimOffline') }}</p>
    </section>

    <section v-if="queue?.items.length">
      <div class="row head">
        <h2 class="section-title">{{ t('queue.serverQueue') }}</h2>
        <div class="row head-actions">
          <template v-if="clearing">
            <span class="muted small">{{ t('queue.confirmClear') }}</span>
            <button type="button" class="btn sm danger" @click="onClearClick">{{ t('queue.clearQueue') }}</button>
            <button type="button" class="btn sm ghost" @click="clearing = false">{{ t('common.cancel') }}</button>
          </template>
          <button v-else type="button" class="btn sm danger" @click="onClearClick">{{ t('queue.clearQueue') }}</button>
        </div>
      </div>

      <ul class="queue">
        <li v-for="(item, index) in queue.items" :key="item.id" class="row-item" :class="{ current: index === queue.currentIndex }">
          <CoverArt :src="item.cover" :alt="item.title" class="art" />
          <div class="meta">
            <span class="title">{{ item.title }}</span>
            <span class="muted small sub-line" :title="item.artist"><span class="sub-text">{{ item.artist }}</span><span v-if="item.durationSec" class="sub-dur">&nbsp;· {{ formatTime(item.durationSec) }}</span></span>
          </div>
          <button type="button" class="btn sm" :disabled="!isOnline" @click="playIndex(index)">{{ t('queue.play') }}</button>
          <button type="button" class="btn sm ghost" :aria-label="t('common.remove')" @click="removeFromQueue(item.id)"><X :size="16" aria-hidden="true" /></button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.head {
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-3);
}
.head .section-title {
  min-width: 0;
}
.head-actions {
  gap: var(--space-2);
  flex-wrap: wrap;
  justify-content: flex-end;
}
.sub-line {
  display: flex;
  min-width: 0;
}
.sub-text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sub-dur {
  flex: 0 0 auto;
  font-variant-numeric: tabular-nums;
}
.now-meta .small {
  font-variant-numeric: tabular-nums;
}
.now {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.now-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}
.now-art {
  position: relative;
  width: 3.5rem;
  flex: 0 0 auto;
}
.now-cover {
  border-radius: var(--radius-md);
}
.now-eq {
  position: absolute;
  left: 0.25rem;
  bottom: 0.25rem;
  display: inline-flex;
  align-items: center;
  background: rgb(10 10 12 / 0.62);
  border-radius: var(--radius-sm);
  padding: 0.1875rem 0.3125rem;
  pointer-events: none;
}
.title {
  font-weight: 600;
}
.small {
  font-size: var(--text-xs);
}
.live-badge {
  align-self: flex-start;
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-danger);
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-full);
  padding: 0.0625rem 0.5rem;
}
.queue {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  width: 100%;
  max-width: 64rem;
  margin-inline: auto;
}
.row-item {
  display: grid;
  grid-template-columns: 2.5rem minmax(0, 1fr) auto auto;
  gap: var(--space-3);
  align-items: center;
  padding: var(--space-2);
  border-radius: var(--radius-md);
}
.row-item:hover {
  background: var(--color-surface-hover);
}
.row-item.current {
  background: var(--color-surface-secondary);
}
.art {
  width: 2.5rem;
}
.meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.meta .title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--text-sm);
}
</style>
