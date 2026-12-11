<script setup lang="ts">
import { useI18n } from '../../i18n';

/** Skeleton placeholder rows matching the track-list layout. */
withDefaults(defineProps<{ rows?: number }>(), { rows: 6 });
const { t } = useI18n();
</script>

<template>
  <span class="visually-hidden" role="status">{{ t('common.loading') }}</span>
  <div class="skeleton-list" aria-hidden="true">
    <div v-for="n in rows" :key="n" class="row">
      <div class="skeleton art" />
      <div class="lines">
        <div class="skeleton line title" />
        <div class="skeleton line sub" />
      </div>
      <div class="skeleton line duration" />
    </div>
  </div>
</template>

<style scoped>
.skeleton-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.row {
  display: grid;
  grid-template-columns: 2.75rem minmax(0, 1fr) 2.5rem;
  gap: var(--space-3);
  align-items: center;
  padding: var(--space-2);
}
.art {
  width: 2.75rem;
  height: 2.75rem;
}
.lines {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.line {
  height: 0.75rem;
}
.title {
  width: 45%;
}
.sub {
  width: 65%;
  height: 0.625rem;
}
.duration {
  width: 2rem;
  height: 0.625rem;
}
</style>
