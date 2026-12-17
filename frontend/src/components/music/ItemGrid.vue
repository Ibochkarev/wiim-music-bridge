<script setup lang="ts">
import { computed } from 'vue';
import type { MusicItem } from '../../types/api';
import { ProviderId } from '../../types/enums';
import CoverArt from '../ui/CoverArt.vue';
import { tPlural, useI18n } from '../../i18n';

const props = defineProps<{ items: MusicItem[]; scroll?: boolean }>();
const { t } = useI18n();

/** Subtitle under the title; empty for artists (no blank line in the card). */
function subText(item: MusicItem): string {
  if (item.artist) return item.artist;
  if (item.trackCount != null) return tPlural('music.trackCount', item.trackCount);
  return '';
}

/** Detail route per provider+kind; unknown kinds fall back to the provider root. */
const detailRoutes: Record<string, (item: MusicItem) => string> = {
  [`${ProviderId.Yandex}:album`]: (i) => `/music/album/${i.albumId}`,
  [`${ProviderId.Yandex}:artist`]: (i) => `/music/artist/${i.artistId}`,
  [`${ProviderId.Yandex}:playlist`]: (i) => `/music/playlist/${i.owner}/${i.playlistKind}`,
  [`${ProviderId.Zvuk}:album`]: (i) => `/zvuk/album/${i.albumId}`,
  [`${ProviderId.Zvuk}:artist`]: (i) => `/zvuk/artist/${i.artistId}`,
  [`${ProviderId.Zvuk}:playlist`]: (i) => `/zvuk/playlist/${i.playlistId}`,
};

/** Builds the detail route; the title is passed along so the header can show it. */
function linkFor(item: MusicItem): string {
  const provider = item.provider || ProviderId.Yandex;
  const route = detailRoutes[`${provider}:${item.kind}`];
  if (route) return `${route(item)}?title=${encodeURIComponent(item.title)}`;
  return provider === ProviderId.Zvuk ? '/zvuk' : '/music';
}

const visible = computed(() => props.items.filter((i) => i.kind !== 'track'));
</script>

<template>
  <div class="grid" :class="{ hscroll: scroll, 'scroll-fade': scroll }">
    <RouterLink
      v-for="(item, index) in visible"
      :key="item.id"
      :to="linkFor(item)"
      class="card item stagger-item"
      :style="{ '--i': Math.min(index, 14) }"
    >
      <CoverArt :src="item.cover" :alt="item.title" />
      <span class="title" :title="item.title">{{ item.title }}</span>
      <span v-if="subText(item)" class="sub muted">{{ subText(item) }}</span>
    </RouterLink>
  </div>
</template>

<style scoped>
.item {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  color: var(--color-text-primary);
  padding: var(--space-3);
}
.grid.hscroll {
  display: flex;
  overflow-x: auto;
  gap: var(--space-3);
  padding-bottom: var(--space-2);
  scroll-snap-type: x proximity;
}
.grid.hscroll .item {
  flex: 0 0 9rem;
  scroll-snap-align: start;
}
.item {
  transition: background var(--motion-fast) var(--ease-standard), transform var(--motion-fast) var(--ease-standard);
}
.item :deep(.cover) {
  border-radius: var(--radius-lg);
}
.item:hover {
  text-decoration: none;
  background: var(--color-surface-hover);
  transform: translateY(-2px);
}
.item:active {
  transform: translateY(0);
}
.title {
  font-weight: 600;
  font-size: var(--text-sm);
  line-height: 1.35;
  min-height: 2.7em;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.sub {
  font-size: var(--text-xs);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
