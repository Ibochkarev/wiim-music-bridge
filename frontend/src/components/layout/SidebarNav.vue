<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { House, Music, Search, ListMusic, Speaker, Activity, Settings } from 'lucide-vue-next';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n/en';

const { t } = useI18n();

/** Primary navigation, shared by the desktop sidebar. */
const items: Array<{ to: string; icon: any; key: MessageKey }> = [
  { to: '/', icon: House, key: 'nav.overview' },
  { to: '/music', icon: Music, key: 'nav.music' },
  { to: '/search', icon: Search, key: 'nav.search' },
  { to: '/queue', icon: ListMusic, key: 'nav.queue' },
  { to: '/devices', icon: Speaker, key: 'nav.devices' },
  { to: '/monitoring', icon: Activity, key: 'nav.monitoring' },
  { to: '/settings', icon: Settings, key: 'nav.settings' },
];
</script>

<template>
  <nav class="nav" aria-label="Main">
    <RouterLink v-for="item in items" :key="item.to" :to="item.to" class="nav-link" active-class="active">
      <component :is="item.icon" :size="18" aria-hidden="true" />
      <span>{{ t(item.key) }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.nav {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-3);
}
.nav-link {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
  font-weight: 500;
  min-height: 2.5rem;
}
.nav-link:hover {
  background: var(--color-surface-hover);
  text-decoration: none;
}
.nav-link.active {
  background: var(--color-surface-secondary);
  color: var(--color-text-primary);
}
</style>
