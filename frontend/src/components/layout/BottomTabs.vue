<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { House, Music, ListMusic, Speaker, Ellipsis, Disc3, Search, Activity, Settings, Radio, RadioTower, AudioLines, Podcast, Headphones } from 'lucide-vue-next';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n/en';

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const moreOpen = ref(false);

/** Bottom tabs shown on mobile. "More" opens the remaining sections. */
const tabs: Array<{ to: string; icon: any; key: MessageKey }> = [
  { to: '/', icon: House, key: 'nav.overview' },
  { to: '/music', icon: Music, key: 'nav.music' },
  { to: '/queue', icon: ListMusic, key: 'nav.queue' },
  { to: '/devices', icon: Speaker, key: 'nav.devices' },
];
const more: Array<{ to: string; icon: any; key: MessageKey }> = [
  { to: '/now-playing', icon: Disc3, key: 'nav.nowPlaying' },
  { to: '/zvuk', icon: Headphones, key: 'nav.zvuk' },
  { to: '/search', icon: Search, key: 'nav.search' },
  { to: '/lossless', icon: Radio, key: 'nav.lossless' },
  { to: '/radiorecord', icon: RadioTower, key: 'nav.radiorecord' },
  { to: '/promodj', icon: AudioLines, key: 'nav.promodj' },
  { to: '/podcasts', icon: Podcast, key: 'nav.podcasts' },
  { to: '/monitoring', icon: Activity, key: 'nav.monitoring' },
  { to: '/settings', icon: Settings, key: 'nav.settings' },
];

watch(
  () => route.fullPath,
  () => {
    moreOpen.value = false;
  }
);

/** The More sheet closes on outside click or Escape, like the row menus. */
function onDocumentClick(event: MouseEvent): void {
  if (!moreOpen.value) return;
  if (!(event.target as HTMLElement).closest('.bottom')) moreOpen.value = false;
}
function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') moreOpen.value = false;
}
onMounted(() => {
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onDocumentKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick);
  document.removeEventListener('keydown', onDocumentKeydown);
});

/** @param {string} to */
function go(to: string): void {
  moreOpen.value = false;
  router.push(to);
}
</script>

<template>
  <div class="bottom">
    <div v-if="moreOpen" class="sheet">
      <button v-for="item in more" :key="item.to" type="button" class="sheet-item" @click="go(item.to)">
        <component :is="item.icon" :size="18" aria-hidden="true" />
        {{ t(item.key) }}
      </button>
    </div>
    <nav class="tabs" aria-label="Main">
      <RouterLink v-for="tab in tabs" :key="tab.to" :to="tab.to" class="tab" active-class="active">
        <component :is="tab.icon" :size="20" aria-hidden="true" />
        <span>{{ t(tab.key) }}</span>
      </RouterLink>
      <button type="button" class="tab" :class="{ active: moreOpen }" :aria-expanded="moreOpen" @click="moreOpen = !moreOpen">
        <Ellipsis :size="20" aria-hidden="true" />
        <span>{{ t('nav.more') }}</span>
      </button>
    </nav>
  </div>
</template>

<style scoped>
.bottom {
  display: none;
}
.sheet {
  position: fixed;
  right: var(--space-3);
  bottom: calc(var(--bottom-tabs-height) + var(--safe-bottom) + var(--mini-player-height) + var(--space-2));
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  padding: var(--space-2);
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  z-index: 40;
  min-width: 10rem;
}
.sheet-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: none;
  background: transparent;
  border-radius: var(--radius-sm);
  color: var(--color-text-primary);
  text-align: left;
  min-height: 2.5rem;
}
.sheet-item:hover {
  background: var(--color-surface-hover);
}
.tabs {
  display: flex;
  border-top: 1px solid var(--color-border);
  background: var(--color-surface);
}
.tab {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.125rem;
  font-size: 0.625rem;
  color: var(--color-text-muted);
  text-decoration: none;
  border: none;
  background: transparent;
  min-height: var(--bottom-tabs-height);
}
.tab.active {
  color: var(--color-accent-text);
  font-weight: 600;
}
@media (max-width: 39.9375rem) {
  .bottom {
    display: block;
    position: fixed;
    inset: auto 0 0 0;
    z-index: 30;
  }
  .tabs {
    padding-bottom: var(--safe-bottom);
  }
}
</style>
