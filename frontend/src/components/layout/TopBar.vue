<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { Moon, Sun } from 'lucide-vue-next';
import { useI18n } from '../../i18n';
import { useTheme } from '../../composables/useTheme';
import { usePlayer } from '../../composables/usePlayer';
import { Theme } from '../../types/enums';

const route = useRoute();
const { t } = useI18n();
const { resolved, setTheme } = useTheme();
const { playback, isOnline } = usePlayer();

const title = computed(() => (route.meta.titleKey ? t(route.meta.titleKey) : t('app.title')));

/** Switches between light and dark; "system" stays the default until clicked. */
function toggleTheme(): void {
  setTheme(resolved.value === Theme.Dark ? Theme.Light : Theme.Dark);
}
</script>

<template>
  <header class="topbar">
    <h1 class="title">{{ title }}</h1>
    <div class="actions">
      <span v-if="playback?.device" class="device-chip" :class="{ offline: !isOnline }">
        {{ playback.device.name }}
      </span>
      <button type="button" class="btn icon ghost" :aria-label="t('settings.theme')" @click="toggleTheme">
        <Sun v-if="resolved === Theme.Dark" :size="18" aria-hidden="true" />
        <Moon v-else :size="18" aria-hidden="true" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-5);
  border-bottom: 1px solid var(--color-border);
  background: var(--color-background);
  min-height: var(--topbar-height);
  position: sticky;
  top: 0;
  z-index: 10;
}
.title {
  font-size: var(--text-2xl);
  line-height: 1.15;
  letter-spacing: -0.02em;
}
.actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.device-chip {
  font-size: var(--text-xs);
  font-weight: 600;
  padding: 0.25rem 0.625rem;
  border-radius: var(--radius-full);
  background: var(--color-surface-secondary);
  color: var(--color-text-secondary);
  max-width: 12rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.device-chip.offline {
  background: color-mix(in srgb, var(--color-warning) 14%, transparent);
  color: var(--color-warning);
}
/* On phones the chip duplicates the mini player and squeezes the title. */
@media (max-width: 39.9375rem) {
  .title {
    font-size: var(--text-xl);
  }
  .device-chip {
    display: none;
  }
}
</style>
