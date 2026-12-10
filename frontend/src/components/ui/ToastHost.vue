<script setup lang="ts">
import { useToast } from '../../composables/useToast';

const { toasts, dismiss } = useToast();
</script>

<template>
  <div class="toast-host" aria-live="polite" aria-atomic="false">
    <button v-for="t in toasts" :key="t.id" type="button" class="toast" :class="t.kind" @click="dismiss(t.id)">
      {{ t.message }}
    </button>
  </div>
</template>

<style scoped>
.toast-host {
  position: fixed;
  right: var(--space-4);
  bottom: calc(var(--mini-player-height) + var(--space-4));
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  z-index: 50;
  max-width: 22rem;
}
.toast {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-md);
  font-size: var(--text-sm);
  text-align: left;
  color: var(--color-text-primary);
}
.toast.error {
  border-color: var(--color-danger);
}
.toast.success {
  border-color: var(--color-success);
}
.toast.warning {
  border-color: var(--color-warning);
}
</style>
