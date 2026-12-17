<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { api } from '../services/api';
import type { LogEntry, RecentStream, ServerStatus } from '../types/api';
import { usePolling } from '../composables/usePolling';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import { formatUptime, timeAgo } from '../utils/format';
import ErrorState from '../components/ui/ErrorState.vue';
import EmptyState from '../components/ui/EmptyState.vue';

const { t, locale } = useI18n();
const toast = useToast();
const status = ref<ServerStatus | null>(null);
const logs = ref<LogEntry[]>([]);
const level = ref('all');
const text = ref('');
const autoscroll = ref(true);
const logsEl = ref<HTMLElement | null>(null);

const poll = usePolling(async () => {
  const [s, l] = await Promise.all([api.status(), api.logs()]);
  status.value = s;
  logs.value = l.logs;
  if (autoscroll.value) {
    await nextTick();
    const el = logsEl.value;
    if (el) el.scrollTop = el.scrollHeight;
  }
}, 5_000);

/** Compact resolution, e.g. "16/44.1" or "24/48". */
function resolution(s: RecentStream): string {
  const khz = Number(s.sampleRate) / 1000;
  const rate = Number.isInteger(khz) ? String(khz) : khz.toFixed(1);
  return `${s.bitDepth ?? '?'}/${rate}`;
}

const levels = computed(() => ['all', ...new Set(logs.value.map((l) => l.level))]);
const filtered = computed(() =>
  logs.value.filter(
    (e) => (level.value === 'all' || e.level === level.value) && (!text.value || e.message.toLowerCase().includes(text.value.toLowerCase()))
  )
);

// Two-step inline confirm (same pattern as Queue): arm first, then clear.
const clearingLogs = ref(false);
async function onClearClick(): Promise<void> {
  if (!clearingLogs.value) {
    clearingLogs.value = true;
    return;
  }
  clearingLogs.value = false;
  try {
    await api.clearLogs();
    await poll.refresh();
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}
</script>

<template>
  <div class="stack">
    <ErrorState v-if="poll.error.value" :message="`${t('monitoring.staleData')}: ${friendlyError(poll.error.value, t)}`" :retry-label="t('common.retry')" @retry="poll.refresh()" />

    <section class="card metrics">
      <div class="metric"><span class="label">{{ t('overview.uptime') }}</span><span class="value">{{ status ? formatUptime(status.uptimeSec, locale) : '—' }}</span></div>
      <div class="metric"><span class="label">{{ t('overview.node') }}</span><span class="value mono">{{ status?.node ?? '—' }}</span></div>
      <div class="metric"><span class="label">SSDP</span><span class="value">{{ status?.ssdp?.running ? t('common.running') : t('common.stopped') }}</span></div>
      <div class="metric"><span class="label">{{ t('monitoring.adapter') }}</span><span class="value">{{ status?.yandex?.activeChildren ?? 0 }} {{ t('common.active') }}</span></div>
      <div class="metric"><span class="label">{{ t('monitoring.streamRefresh') }}</span><span class="value">{{ status?.yandexStreamRefresh ? `${status.yandexStreamRefresh.refreshSuccess}/${status.yandexStreamRefresh.refreshAttempts}` : '—' }}</span></div>
      <div class="metric"><span class="label">{{ t('monitoring.prefetches') }}</span><span class="value">{{ status?.yandexStreamRefresh?.prefetches ?? 0 }}</span></div>
      <template v-if="status?.zvuk?.enabled">
        <div class="metric"><span class="label">{{ t('monitoring.zvukTracks') }}</span><span class="value">{{ status.zvuk.cachedTracks ?? 0 }}/{{ status.zvuk.inflightTracks ?? 0 }}</span></div>
        <div class="metric"><span class="label">{{ t('monitoring.zvukRefresh') }}</span><span class="value">{{ status.zvukStreamRefresh ? `${status.zvukStreamRefresh.refreshSuccess}/${status.zvukStreamRefresh.refreshAttempts}` : '—' }}</span></div>
      </template>
    </section>

    <section class="card">
      <h2 class="section-title">{{ t('monitoring.streams') }}</h2>
      <EmptyState v-if="!status?.recentStreams?.length && !poll.error.value" :message="t('overview.noStreams')" />
      <div v-else-if="status" class="streams">
        <div class="stream head-row" aria-hidden="true">
          <span>{{ t('monitoring.time') }}</span><span>{{ t('monitoring.track') }}</span><span>{{ t('monitoring.codec') }}</span><span>{{ t('monitoring.bitrate') }}</span><span>{{ t('monitoring.http') }}</span><span>{{ t('monitoring.range') }}</span>
        </div>
        <div v-for="(s, i) in status.recentStreams" :key="i" class="stream">
          <span class="muted">{{ timeAgo(s.at, new Date(), locale) }}</span>
          <span class="mono">{{ s.trackId }}</span>
          <span>{{ s.codec ?? (s.error ? 'error' : '?') }}<span v-if="s.sampleRate" class="res">&nbsp;{{ resolution(s) }}</span></span>
          <span>{{ s.bitrate ?? '—' }}</span>
          <span>{{ s.status ?? s.error ?? '?' }}</span>
          <span class="mono range">{{ s.range || '—' }}</span>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="row head">
        <h2 class="section-title">{{ t('monitoring.logs') }}</h2>
        <div class="row controls">
          <select id="log-level" name="log-level" v-model="level" class="input select" :aria-label="t('monitoring.allLevels')">
            <option v-for="l in levels" :key="l" :value="l">{{ l === 'all' ? t('monitoring.allLevels') : l }}</option>
          </select>
          <label class="visually-hidden" for="log-filter">{{ t('monitoring.filterLogs') }}</label>
          <input id="log-filter" name="log-filter" v-model="text" class="input filter" :placeholder="t('monitoring.filterLogs')" />
          <label class="row autoscroll">
            <input v-model="autoscroll" type="checkbox" />
            {{ t('monitoring.autoscroll') }}
          </label>
          <template v-if="clearingLogs">
            <span class="muted small">{{ t('monitoring.confirmClearLogs') }}</span>
            <button type="button" class="btn sm danger" @click="onClearClick">{{ t('monitoring.clearLogs') }}</button>
            <button type="button" class="btn sm ghost" @click="clearingLogs = false">{{ t('common.cancel') }}</button>
          </template>
          <button v-else type="button" class="btn sm danger" @click="onClearClick">{{ t('monitoring.clearLogs') }}</button>
        </div>
      </div>
      <div ref="logsEl" class="logbox" role="log" aria-live="polite">
        <p v-if="!filtered.length" class="muted">{{ t('monitoring.noLogs') }}</p>
        <div v-for="(entry, i) in filtered" :key="i" class="logline mono">
          <span class="muted">{{ entry.at.slice(11, 19) }}</span>
          <span class="lvl" :class="entry.level">{{ entry.level }}</span>
          <span class="msg">{{ entry.message }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
  gap: var(--space-3);
}
.metric {
  display: flex;
  flex-direction: column;
}
.label {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  text-transform: uppercase;
}
.value {
  font-weight: 600;
}
.streams {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  font-size: var(--text-sm);
}
.stream {
  display: grid;
  /* Columns shrink on medium screens instead of overflowing the card. */
  grid-template-columns: minmax(4rem, 6rem) minmax(3.5rem, 8rem) minmax(4.5rem, 9rem) minmax(3rem, 5rem) minmax(2.5rem, 4rem) minmax(3rem, 1fr);
  gap: var(--space-2);
  padding: var(--space-1) 0;
  border-bottom: 1px solid var(--color-border);
}
.stream > * {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.head-row {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  text-transform: uppercase;
}
.res {
  color: var(--color-text-muted);
}
.range {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.head {
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-3);
}
.controls {
  gap: var(--space-2);
}
.select {
  width: 8rem;
  appearance: none;
  padding-right: 2rem;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 0.75rem center;
}
.filter {
  width: 12rem;
}
.autoscroll {
  font-size: var(--text-sm);
  gap: var(--space-1);
}
.logbox {
  background: var(--color-surface-secondary);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  height: 20rem;
  overflow-y: auto;
  overflow-x: hidden;
  font-size: var(--text-xs);
}
.logline {
  display: flex;
  gap: var(--space-2);
  padding: 0.125rem 0;
  align-items: baseline;
  min-width: 0;
}
.lvl {
  min-width: 3rem;
  flex: 0 0 auto;
  text-transform: uppercase;
}
.lvl.error {
  color: var(--color-danger);
}
.lvl.warn {
  color: var(--color-warning);
}
.msg {
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
}
@media (max-width: 39.9375rem) {
  .stream {
    grid-template-columns: 1fr 1fr;
  }
  /* Six labels in two columns only confuse; values are self-describing. */
  .head-row {
    display: none;
  }
  .range {
    grid-column: span 2;
  }
  .controls {
    flex-wrap: wrap;
  }
  .select {
    flex: 0 1 8.5rem;
    width: auto;
  }
  .filter {
    flex: 1 1 9rem;
    width: auto;
    min-width: 0;
  }
}
</style>
