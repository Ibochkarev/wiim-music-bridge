<script setup lang="ts">
import { useI18n } from '../../i18n';

/** Skeleton placeholder cards matching the item grid layout. */
withDefaults(defineProps<{ cards?: number }>(), { cards: 8 });
const { t } = useI18n();
</script>

<template>
  <span class="visually-hidden" role="status">{{ t('common.loading') }}</span>
  <div class="skeleton-grid" aria-hidden="true">
    <div v-for="n in cards" :key="n" class="card">
      <div class="skeleton cover" />
      <div class="skeleton line title" />
      <div class="skeleton line sub" />
    </div>
  </div>
</template>

<style scoped>
.skeleton-grid {
  display: grid;
  gap: var(--space-4);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 10rem), 1fr));
}
.card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.cover {
  aspect-ratio: 1;
  width: 100%;
}
.line {
  height: 0.75rem;
}
.title {
  width: 70%;
}
.sub {
  width: 45%;
  height: 0.625rem;
}
</style>
