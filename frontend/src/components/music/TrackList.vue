<script setup lang="ts">
import { computed } from 'vue';
import { Heart, ListPlus, Play } from 'lucide-vue-next';
import type { MusicItem } from '../../types/api';
import { formatTime } from '../../utils/format';
import { useI18n } from '../../i18n';
import { usePlayer } from '../../composables/usePlayer';
import CoverArt from '../ui/CoverArt.vue';

defineProps<{ items: MusicItem[] }>();
defineEmits<{ play: [MusicItem]; queue: [MusicItem]; like: [MusicItem] }>();

const { t } = useI18n();
const { playback } = usePlayer();
const isPlaying = computed(() => playback.value?.transport?.state === 'PLAYING');

/** Track id currently loaded on the renderer, parsed from its stream URI. */
const currentTrackId = computed(() => {
  const match = /\/yandex\/stream\/([^/?#]+)/.exec(playback.value?.track?.uri || '');
  return match ? decodeURIComponent(match[1]) : null;
});

/** @param {MusicItem} item */
function isCurrent(item: MusicItem): boolean {
  return Boolean(item.trackId && currentTrackId.value && String(item.trackId) === currentTrackId.value);
}
</script>

<template>
  <ul class="tracks">
    <li
      v-for="(item, index) in items"
      :key="item.id"
      class="track stagger-item"
      :class="{ playing: isCurrent(item) }"
      :style="{ '--i': Math.min(index, 14) }"
      @click="$emit('play', item)"
    >
      <CoverArt :src="item.cover" :alt="item.album || item.title" class="art" />
      <div class="meta">
        <span class="title">{{ item.title }}</span>
        <span class="sub muted">
          {{ item.artist }}
          <template v-if="item.album"> · {{ item.album }}</template>
        </span>
      </div>
      <span v-if="isCurrent(item)" class="playing-mark" :aria-label="t('queue.nowOnWiim')">
        <span class="eq" :class="{ paused: !isPlaying }" aria-hidden="true"><i></i><i></i><i></i></span>
      </span>
      <span class="duration muted">{{ item.durationSec ? formatTime(item.durationSec) : '' }}</span>
      <div class="actions">
        <button type="button" class="btn icon ghost sm" :aria-label="t('common.playNow')" :title="t('common.playNow')" @click.stop="$emit('play', item)">
          <Play :size="16" aria-hidden="true" />
        </button>
        <button type="button" class="btn icon ghost sm" :aria-label="t('common.addToQueue')" :title="t('common.addToQueue')" @click.stop="$emit('queue', item)">
          <ListPlus :size="16" aria-hidden="true" />
        </button>
        <button type="button" class="btn icon ghost sm" :aria-label="t('common.like')" :title="t('common.like')" @click.stop="$emit('like', item)">
          <Heart :size="16" aria-hidden="true" />
        </button>
      </div>
    </li>
  </ul>
</template>

<style scoped>
.tracks {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
}
.track {
  display: grid;
  grid-template-columns: 2.75rem minmax(0, 1fr) auto auto;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2);
  border-radius: var(--radius-md);
}
.track {
  cursor: pointer;
}
.track:hover {
  background: var(--color-surface-hover);
}
.track:active {
  background: var(--color-surface-secondary);
}
.track.playing {
  background: var(--color-surface-secondary);
}
.track.playing .title {
  color: var(--color-accent);
}
.playing-mark {
  color: var(--color-accent);
  display: inline-flex;
}
.art {
  width: 2.75rem;
}
.meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.title {
  font-weight: 550;
  font-size: var(--text-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sub {
  font-size: var(--text-xs);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.duration {
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}
.actions {
  display: flex;
  gap: var(--space-1);
}
@media (max-width: 30rem) {
  .track {
    grid-template-columns: 2.5rem minmax(0, 1fr) auto;
  }
  .duration {
    display: none;
  }
  .actions .btn {
    min-width: 2.5rem;
    min-height: 2.5rem;
  }
}
</style>
