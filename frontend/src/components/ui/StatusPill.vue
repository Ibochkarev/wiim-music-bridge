<script setup lang="ts">
/** Small colored status label. The text carries the meaning, not only color. */
withDefaults(defineProps<{ label: string; tone?: 'ok' | 'info' | 'warning' | 'danger' | 'neutral' | 'unknown' }>(), {
  tone: 'neutral',
});
</script>

<template>
  <span class="pill" :class="tone">{{ label }}</span>
</template>

<style scoped>
.pill {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: var(--space-1);
  padding: 0.1875rem 0.625rem;
  border-radius: var(--radius-full);
  font-size: var(--text-xs);
  font-weight: 600;
  border: 1px solid transparent;
  color: var(--color-text-secondary);
  background: color-mix(in srgb, currentColor 12%, transparent);
  white-space: nowrap;
}
.pill.ok {
  color: var(--color-success);
}
.pill.info {
  color: var(--color-info);
}
.pill.warning {
  color: var(--color-warning);
}
.pill.danger {
  color: var(--color-danger);
}
.pill.unknown {
  color: var(--color-text-muted);
  border: 1px dashed var(--color-border);
  background: transparent;
}
</style>
