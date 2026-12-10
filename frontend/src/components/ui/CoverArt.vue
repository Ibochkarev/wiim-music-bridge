<script setup lang="ts">
import { computed } from 'vue';

/** Album art with a deterministic fallback (initials). */
const props = defineProps<{ src?: string | null; alt?: string }>();

const initials = computed(() =>
  (props.alt || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
);
</script>

<template>
  <div class="cover">
    <img v-if="src" :src="src" :alt="alt || ''" loading="lazy" referrerpolicy="no-referrer" />
    <span v-else class="fallback" aria-hidden="true">{{ initials }}</span>
  </div>
</template>

<style scoped>
.cover {
  aspect-ratio: 1;
  width: 100%;
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--color-surface-secondary);
  display: grid;
  place-items: center;
}
.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.fallback {
  font-size: var(--text-lg);
  font-weight: 650;
  color: var(--color-text-muted);
}
</style>
