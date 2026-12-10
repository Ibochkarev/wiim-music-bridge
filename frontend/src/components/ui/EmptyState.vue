<script setup lang="ts">
/** Empty state with an optional hint. */
defineProps<{ message: string; hint?: string }>();
</script>

<template>
  <div class="empty">
    <p class="message">{{ message }}</p>
    <p v-if="hint" class="muted hint">{{ hint }}</p>
    <slot />
  </div>
</template>

<style scoped>
.empty {
  padding: var(--space-8) var(--space-4);
  text-align: center;
  border: 1px dashed var(--color-border);
  border-radius: var(--radius-lg);
  color: var(--color-text-secondary);
}
.message {
  font-weight: 600;
}
.hint {
  margin-top: var(--space-1);
  font-size: var(--text-sm);
}
</style>
