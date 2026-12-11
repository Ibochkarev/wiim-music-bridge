<script setup lang="ts">
import { useI18n } from '../i18n';
import SidebarNav from '../components/layout/SidebarNav.vue';
import TopBar from '../components/layout/TopBar.vue';
import BottomTabs from '../components/layout/BottomTabs.vue';
import MiniPlayer from '../components/player/MiniPlayer.vue';
import ToastHost from '../components/ui/ToastHost.vue';

const { t } = useI18n();
</script>

<template>
  <div class="shell">
    <a class="skip" href="#main">{{ t('a11y.skipToContent') }}</a>
    <aside class="sidebar" aria-label="Sections">
      <SidebarNav />
    </aside>
    <div class="main">
      <TopBar />
      <main id="main" class="content">
        <div class="page">
          <router-view v-slot="{ Component }">
            <transition name="page" mode="out-in">
              <component :is="Component" />
            </transition>
          </router-view>
        </div>
      </main>
      <MiniPlayer />
      <BottomTabs />
    </div>
    <ToastHost />
  </div>
</template>

<style scoped>
/* App shell: the content scrolls, the mini player and nav stay visible. */
.shell {
  display: grid;
  grid-template-columns: var(--sidebar-width) minmax(0, 1fr);
  height: 100dvh;
  overflow: hidden;
}
.sidebar {
  border-right: 1px solid var(--color-border);
  background: var(--color-surface);
  height: 100dvh;
  overflow-y: auto;
}
.main {
  display: flex;
  flex-direction: column;
  height: 100dvh;
  min-width: 0;
  overflow: hidden;
}
.content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  /* Keep the scrollbar gutter reserved so appearing/disappearing content
     (skeletons -> data) never shifts the page width. */
  scrollbar-gutter: stable;
  padding: var(--space-5);
  padding-bottom: var(--space-10);
}
/* Layout adapts to the viewport; very wide screens keep a readable measure. */
.page {
  width: 100%;
  max-width: 92.5rem;
  margin-inline: auto;
}
.skip {
  position: absolute;
  left: -100vw;
  top: var(--space-2);
  z-index: 100;
  background: var(--color-surface);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
}
.skip:focus {
  left: var(--space-2);
}

/* Route transition: transform + opacity only. */
.page-enter-active {
  transition: opacity 180ms var(--ease-out-expo), transform 180ms var(--ease-out-expo);
}
.page-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.page-leave-active {
  transition: opacity 100ms var(--ease-standard);
}
.page-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .page-enter-active,
  .page-leave-active {
    transition: none;
  }
  .page-enter-from,
  .page-leave-to {
    transform: none;
  }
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
/* 7" landscape and other short screens: tighter vertical rhythm. */
@media (max-height: 40rem) {
  .content {
    padding: var(--space-3) var(--space-4);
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
    padding-bottom: calc(var(--mini-player-height) + var(--bottom-tabs-height) + var(--safe-bottom) + var(--space-6));
  }
}
</style>
