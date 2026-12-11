<script setup lang="ts">
import { computed, ref } from 'vue';
import { api } from '../services/api';
import type { ServerStatus } from '../types/api';
import { usePolling } from '../composables/usePolling';
import { usePlayer } from '../composables/usePlayer';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import { timeAgo } from '../utils/format';
import StatusPill from '../components/ui/StatusPill.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import ErrorState from '../components/ui/ErrorState.vue';

const { t, locale } = useI18n();
const { devices, devicesLoaded, discoverDevices, addDevice, selectDevice } = usePlayer();

const status = ref<ServerStatus | null>(null);
const ip = ref('');
const adding = ref(false);

/** Basic IPv4 validation before hitting the API. */
const ipValid = computed(() => {
  const parts = ip.value.trim().split('.');
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
});
const poll = usePolling(async () => {
  status.value = await api.status();
}, 10_000);

async function onAdd(): Promise<void> {
  const value = ip.value.trim();
  if (!ipValid.value || adding.value) return;
  adding.value = true;
  try {
    await addDevice(value);
    ip.value = '';
  } finally {
    adding.value = false;
  }
}
</script>

<template>
  <div class="stack">
    <ErrorState v-if="poll.error.value" :message="friendlyError(poll.error.value, t)" :retry-label="t('common.retry')" @retry="poll.refresh()" />

    <section class="card">
      <h2 class="section-title">{{ t('devices.dlnaServer') }}</h2>
      <ul class="facts">
        <li><span>{{ t('devices.name') }}</span><span class="mono">{{ status?.friendlyName ?? '—' }}</span></li>
        <li><span>{{ t('devices.http') }}</span><span class="mono">{{ status?.baseUrl ?? '—' }}</span></li>
        <li>
          <span>{{ t('devices.ssdp') }}</span>
          <StatusPill :label="status?.ssdp?.running ? t('devices.advertising') : t('devices.notAdvertising')" :tone="status?.ssdp?.running ? 'ok' : 'warning'" />
        </li>
        <li><span>{{ t('devices.ssdpLastNotify') }}</span><span class="mono small" :title="status?.ssdp?.lastNotifyAt ?? ''">{{ status?.ssdp?.lastNotifyAt ? timeAgo(status.ssdp.lastNotifyAt, new Date(), locale) : '—' }}</span></li>
      </ul>
    </section>

    <section>
      <div class="row head">
        <h2 class="section-title">{{ t('devices.wiimDevices') }}</h2>
        <button type="button" class="btn sm" @click="discoverDevices()">{{ t('common.discover') }}</button>
      </div>

      <form class="row add" @submit.prevent="onAdd">
        <label class="visually-hidden" for="device-ip">IP</label>
        <input
          id="device-ip"
          v-model="ip"
          class="input"
          :placeholder="t('devices.ipPlaceholder')"
          inputmode="numeric"
          :aria-invalid="ip.length > 0 && !ipValid"
          aria-describedby="device-ip-hint"
        />
        <button type="submit" class="btn sm" :disabled="!ipValid || adding">
          {{ adding ? '…' : t('devices.addIp') }}
        </button>
      </form>
      <p v-if="ip.length > 0 && !ipValid" id="device-ip-hint" class="muted small form-hint" role="alert">
        {{ t('devices.invalidIp') }}
      </p>

      <ul v-if="!devicesLoaded" class="devices" aria-hidden="true">
        <li v-for="n in 2" :key="n" class="card device skeleton-device">
          <div class="device-meta">
            <div class="skeleton line" />
            <div class="skeleton line short" />
          </div>
        </li>
      </ul>
      <EmptyState v-else-if="!devices.length && !poll.error.value" :message="t('devices.noDevices')" />
      <ul v-else class="devices">
        <li v-for="device in devices" :key="device.id" class="card device">
          <div class="device-meta">
            <span class="name">
              <span class="dot" :class="{ online: device.online }" aria-hidden="true" />
              {{ device.name }}
            </span>
            <span class="muted small">{{ device.model }} · {{ device.ip }}</span>
            <span class="muted small mono">{{ device.id }}</span>
          </div>
          <StatusPill v-if="device.selected" :label="t('common.selected')" tone="ok" />
          <button v-else type="button" class="btn sm" @click="selectDevice(device.id)">{{ t('common.select') }}</button>
        </li>
      </ul>
    </section>

    <section class="card">
      <details>
        <summary>{{ t('devices.advanced') }}</summary>
        <ul class="facts mono small">
          <li><span>device.xml</span><span>{{ status?.baseUrl }}/device.xml</span></li>
          <li><span>ContentDirectory</span><span>{{ status?.baseUrl }}/contentdirectory/control</span></li>
          <li><span>{{ t('devices.sse') }}</span><span>{{ status?.baseUrl }}/api/events</span></li>
        </ul>
      </details>
    </section>
  </div>
</template>

<style scoped>
.facts {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.facts li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
}
/* Long mono URLs (device.xml, ContentDirectory, …) must wrap inside the
   card on narrow screens instead of overflowing the viewport. */
.facts li > span:last-child {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  text-align: right;
}
.head {
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-3);
}
details .facts {
  margin-top: var(--space-3);
}
.add {
  margin-bottom: var(--space-3);
}
.form-hint {
  color: var(--color-danger);
  margin-bottom: var(--space-3);
}
.add .input {
  max-width: 16rem;
}
summary {
  cursor: pointer;
  padding: var(--space-3) 0;
  border-radius: var(--radius-sm);
}
summary:hover {
  color: var(--color-accent-text);
}
.devices {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.device {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.skeleton-device {
  min-height: 4.5rem;
}
.skeleton-device .line {
  height: 0.75rem;
  width: 10rem;
}
.skeleton-device .line.short {
  width: 6rem;
  height: 0.625rem;
}
.device-meta {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}
.name {
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--radius-full);
  background: var(--color-text-muted);
}
.dot.online {
  background: var(--color-success);
}
.small {
  font-size: var(--text-xs);
}
</style>
