<script setup lang="ts">
import { Heart, ListPlus, Play } from 'lucide-vue-next';
import type { MusicItem } from '../../types/api';
import { formatTime } from '../../utils/format';
import { useI18n } from '../../i18n';
import CoverArt from '../ui/CoverArt.vue';

defineProps<{ items: MusicItem[] }>();
defineEmits<{ play: [MusicItem]; queue: [MusicItem]; like: [MusicItem] }>();

const { t } = useI18n();
</script>

<template>
  <ul class="tracks">
    <li v-for="item in items" :key="item.id" class="track">
      <CoverArt :src="item.cover" :alt="item.album || item.title" class="art" />
      <div class="meta">
        <span class="title">{{ item.title }}</span>
        <span class="sub muted">
          {{ item.artist }}
          <template v-if="item.album"> · {{ item.album }}</template>
        </span>
      </div>
      <span class="duration muted">{{ item.durationSec ? formatTime(item.durationSec) : '' }}</span>
      <div class="actions">
        <button type="button" class="btn icon ghost sm" :aria-label="t('common.playNow')" :title="t('common.playNow')" @click="$emit('play', item)">
          <Play :size="16" aria-hidden="true" />
        </button>
        <button type="button" class="btn icon ghost sm" :aria-label="t('common.addToQueue')" :title="t('common.addToQueue')" @click="$emit('queue', item)">
          <ListPlus :size="16" aria-hidden="true" />
        </button>
        <button type="button" class="btn icon ghost sm" :aria-label="t('common.like')" :title="t('common.like')" @click="$emit('like', item)">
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
.track:hover {
  background: var(--color-surface-hover);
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
</style>
