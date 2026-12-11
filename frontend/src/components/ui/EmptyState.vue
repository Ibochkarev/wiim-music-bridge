<script setup lang="ts">
import { Inbox } from 'lucide-vue-next';

/** Empty state with an optional hint. */
defineProps<{ message: string; hint?: string }>();
</script>

<template>
  <div class="empty">
    <span class="icon" aria-hidden="true"><Inbox :size="24" :stroke-width="1.5" /></span>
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
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
}
.icon {
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: var(--radius-md);
  background: var(--color-surface-secondary);
  color: var(--color-text-muted);
}
.message {
  font-weight: 600;
}
.hint {
  font-size: var(--text-sm);
  max-width: 32rem;
}
</style>
