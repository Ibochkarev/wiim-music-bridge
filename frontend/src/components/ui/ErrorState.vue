<script setup lang="ts">
/** Error state with retry. */
defineProps<{ message: string; retryLabel?: string }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <div class="error" role="alert">
    <p>{{ message }}</p>
    <button type="button" class="btn sm" @click="$emit('retry')">{{ retryLabel ?? 'Retry' }}</button>
  </div>
</template>

<style scoped>
.error {
  padding: var(--space-4);
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-lg);
  color: var(--color-text-primary);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}
</style>
