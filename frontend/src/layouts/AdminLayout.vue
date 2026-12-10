<script setup lang="ts">
import SidebarNav from '../components/layout/SidebarNav.vue';
import TopBar from '../components/layout/TopBar.vue';
import BottomTabs from '../components/layout/BottomTabs.vue';
import MiniPlayer from '../components/player/MiniPlayer.vue';
import ToastHost from '../components/ui/ToastHost.vue';
</script>

<template>
  <div class="shell">
    <aside class="sidebar" aria-label="Sections">
      <SidebarNav />
    </aside>
    <div class="main">
      <TopBar />
      <main class="content">
        <router-view />
      </main>
      <MiniPlayer />
      <BottomTabs />
    </div>
    <ToastHost />
  </div>
</template>

<style scoped>
.shell {
  display: grid;
  grid-template-columns: var(--sidebar-width) minmax(0, 1fr);
  min-height: 100vh;
}
.sidebar {
  border-right: 1px solid var(--color-border);
  background: var(--color-surface);
  position: sticky;
  top: 0;
  height: 100vh;
  overflow-y: auto;
}
.main {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-width: 0;
}
.content {
  flex: 1;
  padding: var(--space-5);
  padding-bottom: var(--space-10);
}
@media (max-width: 63.9375rem) {
  .shell {
    grid-template-columns: var(--rail-width) minmax(0, 1fr);
  }
  .sidebar :deep(.nav-link span) {
    display: none;
  }
  .sidebar :deep(.nav-link) {
    justify-content: center;
  }
}
@media (max-width: 39.9375rem) {
  .shell {
    grid-template-columns: 1fr;
  }
  .sidebar {
    display: none;
  }
  .content {
    padding: var(--space-4);
    padding-bottom: calc(var(--mini-player-height) + var(--bottom-tabs-height) + var(--space-6));
  }
}
</style>
