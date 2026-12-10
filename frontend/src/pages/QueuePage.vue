<script setup lang="ts">
import { usePlayer } from '../composables/usePlayer';
import { useI18n } from '../i18n';
import { formatTime } from '../utils/format';
import { transportStateKey } from '../utils/quality';
import CoverArt from '../components/ui/CoverArt.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import StatusPill from '../components/ui/StatusPill.vue';

const { t } = useI18n();
const { playback, queue, isOnline, playIndex, removeFromQueue, clearQueue } = usePlayer();

/** Destructive action: always ask first. */
function confirmClear(): void {
  if (window.confirm(t('queue.confirmClear'))) void clearQueue();
}
</script>

<template>
  <div class="stack">
    <section class="card">
      <h2 class="section-title">{{ t('queue.nowOnWiim') }}</h2>
      <div v-if="playback?.track" class="now">
        <div class="now-meta">
          <span class="title">{{ playback.track.title || t('player.unknownTrack') }}</span>
          <span class="muted">{{ playback.track.artist }}</span>
          <span class="muted small">
            {{ formatTime(playback.positionSec) }} / {{ formatTime(playback.durationSec || playback.track.durationSec) }}
          </span>
        </div>
        <StatusPill :label="t(transportStateKey(playback.transport.state))" :tone="isOnline ? 'ok' : 'warning'" />
      </div>
      <p v-else class="muted">{{ t('player.nothingPlaying') }}</p>
      <p v-if="!isOnline" class="muted small">{{ t('player.wiimOffline') }}</p>
    </section>

    <section>
      <div class="row head">
        <h2 class="section-title">{{ t('queue.serverQueue') }}</h2>
        <button type="button" class="btn sm danger" :disabled="!queue?.items.length" @click="confirmClear">{{ t('queue.clearQueue') }}</button>
      </div>

      <EmptyState v-if="!queue?.items.length" :message="t('queue.empty')" />
      <ul v-else class="queue">
        <li v-for="(item, index) in queue.items" :key="item.id" class="row-item" :class="{ current: index === queue.currentIndex }">
          <CoverArt :src="item.cover" :alt="item.title" class="art" />
          <div class="meta">
            <span class="title">{{ item.title }}</span>
            <span class="muted small">{{ item.artist }}<template v-if="item.durationSec"> · {{ formatTime(item.durationSec) }}</template></span>
          </div>
          <button type="button" class="btn sm" :disabled="!isOnline" @click="playIndex(index)">{{ t('queue.play') }}</button>
          <button type="button" class="btn sm ghost" :aria-label="t('common.remove')" @click="removeFromQueue(item.id)">✕</button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.head {
  justify-content: space-between;
  align-items: center;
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
}
.title {
  font-weight: 600;
}
.small {
  font-size: var(--text-xs);
}
.queue {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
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
