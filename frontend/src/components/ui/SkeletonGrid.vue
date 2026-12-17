<script setup lang="ts">
import { useI18n } from '../../i18n';

/**
 * Skeleton placeholder cards matching the item grid layout.
 * `scroll` mirrors ItemGrid's horizontal scroller (fixed-width cards).
 */
withDefaults(defineProps<{ cards?: number; scroll?: boolean }>(), { cards: 8, scroll: false });
const { t } = useI18n();
</script>

<template>
  <span class="visually-hidden" role="status">{{ t('common.loading') }}</span>
  <div class="skeleton-grid" :class="{ hscroll: scroll }" aria-hidden="true">
    <div v-for="n in cards" :key="n" class="card">
      <div class="skeleton cover" />
      <div class="title-lines">
        <div class="skeleton line" />
        <div class="skeleton line short" />
      </div>
      <div class="skeleton line sub" />
    </div>
  </div>
</template>

<style scoped>
/* Mirrors .grid in global.css so cards keep their size when data arrives. */
.skeleton-grid {
  display: grid;
  gap: var(--space-4);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 10rem), 1fr));
}
.skeleton-grid.hscroll {
  display: flex;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  gap: var(--space-3);
  padding-bottom: var(--space-2);
}
.skeleton-grid.hscroll::-webkit-scrollbar {
  display: none;
}
.skeleton-grid.hscroll .card {
  flex: 0 0 9rem;
}
.card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
}
.cover {
  aspect-ratio: 1;
  width: 100%;
}
.line {
  height: 0.75rem;
}
/* ItemGrid titles reserve two text lines; mirror that block height. */
.title-lines {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  min-height: 2.7em;
}
.title-lines .short {
  width: 55%;
}
.sub {
  width: 45%;
  height: 0.625rem;
}
</style>
