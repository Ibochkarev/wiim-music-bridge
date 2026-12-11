<script setup lang="ts">
import { computed, ref, watch, type Component } from 'vue';

/** Album art with a deterministic fallback (initials). */
const props = defineProps<{ src?: string | null; alt?: string; icon?: Component; eager?: boolean }>();

// External cover URLs can expire or 404; never show a broken image icon.
const failed = ref(false);
watch(
  () => props.src,
  () => {
    failed.value = false;
  }
);
const showImage = computed(() => Boolean(props.src) && !failed.value);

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
    <img v-if="showImage" :src="src!" :alt="alt || ''" :loading="eager ? 'eager' : 'lazy'" decoding="async" referrerpolicy="no-referrer" @error="failed = true" />
    <span v-else class="fallback" aria-hidden="true">
      <component :is="icon" v-if="icon" />
      <template v-else>{{ initials }}</template>
    </span>
  </div>
</template>

<style scoped>
.cover {
  container-type: inline-size;
  aspect-ratio: 1;
  width: 100%;
  border-radius: var(--radius-md);
  overflow: hidden;
  background: radial-gradient(120% 120% at 30% 20%, var(--color-surface-hover), var(--color-surface-secondary));
  display: grid;
  place-items: center;
}
.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.fallback {
  font-size: max(var(--text-lg), 18cqmin);
  font-weight: 650;
  line-height: 1;
  color: var(--color-text-muted);
}
.fallback :deep(svg) {
  width: 1.4em;
  height: 1.4em;
}
</style>
