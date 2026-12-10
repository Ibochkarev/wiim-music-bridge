<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import AdminLayout from './layouts/AdminLayout.vue';
import { usePlayer } from './composables/usePlayer';

// One SSE connection for the whole app; layout pages read the shared state.
const player = usePlayer();

onMounted(async () => {
  player.connect();
  await player.refreshAll();
});

onBeforeUnmount(() => player.disconnect());
</script>

<template>
  <AdminLayout />
</template>
