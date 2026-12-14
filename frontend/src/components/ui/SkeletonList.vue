<script setup lang="ts">
import { useI18n } from '../../i18n';

/**
 * Skeleton placeholder rows mirroring the real list layouts:
 * - `track`: TrackList row (square art, title/sub, duration, round menu).
 * - `episode`: podcasts episode row (round play button, title/sub, optional chip).
 * - `row`: catalog row with a pill action button (Radio Record podcasts,
 *   PromoDJ mixes: square art, title/sub, button).
 */
withDefaults(defineProps<{ rows?: number; variant?: 'track' | 'episode' | 'row' }>(), { rows: 6, variant: 'track' });
const { t } = useI18n();
</script>

<template>
  <span class="visually-hidden" role="status">{{ t('common.loading') }}</span>
  <div class="skeleton-list" :class="variant" aria-hidden="true">
    <div v-for="n in rows" :key="n" class="row">
      <div class="skeleton art" />
      <div class="lines">
        <div class="skeleton line title" />
        <div class="skeleton line sub" />
      </div>
      <template v-if="variant === 'track'">
        <div class="skeleton line duration" />
        <div class="skeleton menu" />
      </template>
      <div v-else-if="variant === 'row'" class="skeleton pill" />
    </div>
  </div>
</template>

<style scoped>
/* Mirrors TrackList's row geometry so the swap to real rows does not shift. */
.skeleton-list {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 64rem;
  margin-inline: auto;
}
.row {
  display: grid;
  grid-template-columns: 2.75rem minmax(0, 1fr) 2.5rem 2.25rem;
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
.menu {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
}
/* Podcasts episode row: round play button + text (no duration/menu). */
.skeleton-list.episode .row {
  grid-template-columns: 2.25rem minmax(0, 1fr) auto;
}
.skeleton-list.episode .art {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
}
.skeleton-list.episode .title {
  width: 55%;
}
/* Catalog row with a pill action button. */
.skeleton-list.row .row {
  grid-template-columns: 2.75rem minmax(0, 1fr) 5rem;
}
.skeleton-list.row .pill {
  width: 5rem;
  height: 2rem;
  border-radius: var(--radius-full);
}
@media (max-width: 30rem) {
  .skeleton-list.track .row {
    grid-template-columns: 2.5rem minmax(0, 1fr) 2.25rem;
  }
  .skeleton-list.track .duration {
    display: none;
  }
}
</style>
