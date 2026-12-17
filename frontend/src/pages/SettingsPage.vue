<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Monitor, Moon, Sun } from 'lucide-vue-next';
import { api } from '../services/api';
import type { ServerStatus } from '../types/api';
import { useTheme } from '../composables/useTheme';
import { useI18n } from '../i18n';
import { Language, Theme } from '../types/enums';

const { t, locale, setLanguage } = useI18n();
const { mode, setTheme } = useTheme();
const status = ref<ServerStatus | null>(null);

// Theme options are shown as preview tiles (icon + label).
const themes = [
  { value: Theme.System, key: 'settings.theme.system' as const, icon: Monitor },
  { value: Theme.Light, key: 'settings.theme.light' as const, icon: Sun },
  { value: Theme.Dark, key: 'settings.theme.dark' as const, icon: Moon },
];

onMounted(async () => {
  try {
    status.value = await api.status();
  } catch {
    status.value = null;
  }
});
</script>

<template>
  <div class="stack settings-stack">
    <section class="card stack">
      <h2 class="section-title">{{ t('settings.appearance') }}</h2>

      <div class="field">
        <span class="field-label">{{ t('settings.theme') }}</span>
        <div class="theme-options" role="group" :aria-label="t('settings.theme')">
          <button
            v-for="item in themes"
            :key="item.value"
            type="button"
            class="theme-option"
            :class="{ active: mode === item.value }"
            :aria-pressed="mode === item.value"
            @click="setTheme(item.value)"
          >
            <component :is="item.icon" :size="18" aria-hidden="true" />
            <span>{{ t(item.key) }}</span>
          </button>
        </div>
      </div>

      <div class="field">
        <span class="field-label">{{ t('settings.language') }}</span>
        <div class="segmented" role="group" :aria-label="t('settings.language')">
          <button type="button" class="seg" :class="{ active: locale === Language.En }" :aria-pressed="locale === Language.En" @click="setLanguage(Language.En)">English</button>
          <button type="button" class="seg" :class="{ active: locale === Language.Ru }" :aria-pressed="locale === Language.Ru" @click="setLanguage(Language.Ru)">Русский</button>
        </div>
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">{{ t('settings.server') }}</h2>
      <dl class="info">
        <dt>{{ t('settings.friendlyName') }}</dt><dd>{{ status?.friendlyName ?? '—' }}</dd>
        <dt>{{ t('settings.baseUrl') }}</dt><dd class="mono">{{ status?.baseUrl ?? '—' }}</dd>
        <dt>{{ t('overview.version') }}</dt><dd>{{ status?.version ?? '—' }}</dd>
      </dl>
      <p class="muted small">{{ t('settings.readOnlyHint') }}</p>
    </section>

    <section class="card">
      <h2 class="section-title">{{ t('settings.providers') }}</h2>
      <dl class="info">
        <dt>{{ t('settings.zvuk') }}</dt>
        <dd>{{ status?.zvuk?.enabled ? t('settings.authEnabled') : status ? t('zvuk.disabled') : '—' }}</dd>
        <dt>{{ t('settings.account') }}</dt>
        <dd>{{ status?.zvuk?.account || t('zvuk.title') }}</dd>
        <dt>{{ t('settings.quality') }}</dt>
        <dd class="mono">{{ status?.zvuk?.quality ?? '—' }}</dd>
      </dl>
    </section>

    <section class="card">
      <h2 class="section-title">{{ t('settings.security') }}</h2>
      <dl class="info">
        <dt>{{ t('settings.basicAuth') }}</dt>
        <dd>{{ status?.adminAuth ? t('settings.authEnabled') : t('settings.authDisabled') }}</dd>
      </dl>
    </section>

    <section class="card">
      <h2 class="section-title">{{ t('settings.diagnostics') }}</h2>
      <dl class="info">
        <dt>{{ t('overview.node') }}</dt><dd class="mono">{{ status?.node ?? '—' }}</dd>
        <dt>{{ t('overview.python') }}</dt><dd class="mono">{{ status?.python ?? '—' }}</dd>
        <dt>{{ t('settings.mediaDir') }}</dt><dd class="mono">{{ status?.mediaDir ?? '—' }}</dd>
        <dt>{{ t('settings.searchCaps') }}</dt><dd class="mono">{{ status?.language ?? '—' }}</dd>
        <dt>{{ t('settings.adminEndpoints') }}</dt>
        <dd class="mono">/admin · /admin/api/status · /admin/api/logs · /api/events</dd>
      </dl>
    </section>
  </div>
</template>

<style scoped>
/* Settings measure: forms/diagnostics read better narrower than the page cap. */
.settings-stack {
  max-width: 64rem;
  margin-inline: auto;
  width: 100%;
}
.setting + .setting {
  border-top: 1px solid var(--color-border);
}
.card.stack {
  gap: var(--space-4);
}
.card.stack .section-title {
  margin-bottom: 0;
}
.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.field-label {
  font-weight: 600;
  font-size: var(--text-sm);
}
.theme-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
}
.theme-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-3) var(--space-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  min-height: 3.5rem;
  transition: border-color var(--motion-fast) var(--ease-standard), background var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard);
}
.theme-option:hover {
  background: var(--color-surface-hover);
}
.theme-option.active {
  border-color: var(--color-accent);
  color: var(--color-accent-text);
  background: var(--color-surface-secondary);
}
.setting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: var(--space-2) 0;
}
.label {
  font-weight: 600;
}
.segmented {
  display: inline-flex;
  align-self: flex-start;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.seg {
  border: none;
  background: var(--color-surface);
  padding: 0.375rem 0.875rem;
  min-height: 2.5rem;
  color: var(--color-text-secondary);
}
.seg + .seg {
  border-left: 1px solid var(--color-border);
}
.seg.active {
  background: var(--color-accent);
  color: var(--color-accent-contrast);
}
@media (pointer: coarse) {
  .seg {
    min-height: 2.75rem;
  }
}
.info {
  display: grid;
  grid-template-columns: minmax(8rem, max-content) 1fr;
  gap: var(--space-2) var(--space-4);
  margin-bottom: var(--space-3);
}
.info dt {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}
.info dd {
  word-break: break-word;
}
.small {
  font-size: var(--text-xs);
}
/* Long paths need the full row width on phones instead of mid-word breaks. */
@media (max-width: 39.9375rem) {
  .info {
    grid-template-columns: 1fr;
    gap: var(--space-1) var(--space-4);
  }
}
</style>
