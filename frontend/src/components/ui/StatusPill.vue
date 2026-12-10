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
  gap: var(--space-1);
  padding: 0.125rem 0.5rem;
  border-radius: var(--radius-full);
  font-size: var(--text-xs);
  font-weight: 600;
  border: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  white-space: nowrap;
}
.pill.ok {
  color: var(--color-success);
  border-color: var(--color-success);
}
.pill.info {
  color: var(--color-info);
  border-color: var(--color-info);
}
.pill.warning {
  color: var(--color-warning);
  border-color: var(--color-warning);
}
.pill.danger {
  color: var(--color-danger);
  border-color: var(--color-danger);
}
.pill.unknown {
  color: var(--color-text-muted);
  border-style: dashed;
}
</style>
