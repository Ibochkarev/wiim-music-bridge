<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Play } from 'lucide-vue-next';
import { api } from '../services/api';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { formatTime } from '../utils/format';
import EmptyState from '../components/ui/EmptyState.vue';
import ErrorState from '../components/ui/ErrorState.vue';

interface Mix {
  id: string;
  position: number | null;
  title: string;
  author: string;
  durationSec: number | null;
  styles: string[];
  lossless: boolean;
  stream: string;
}

const { t } = useI18n();
const toast = useToast();

const period = ref<'1y' | '1m'>('1y');
const mixes = ref<Mix[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref<string | null>(null);

async function load(more = false): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    const data: any = await api.promodjTop100(more ? mixes.value.length : 0, 25, period.value);
    mixes.value = more ? [...mixes.value, ...data.items] : data.items;
    total.value = data.total;
  } catch (e: any) {
    error.value = e?.message ?? 'error';
  } finally {
    loading.value = false;
  }
}

async function play(mix: Mix): Promise<void> {
  try {
    await api.playRadio({ provider: 'promodj', id: mix.id, title: mix.title, mime: 'audio/mpeg' });
    toast.success(mix.title);
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  }
}

/** Switches between the yearly and monthly Top 100. */
function selectPeriod(value: '1y' | '1m'): void {
  if (period.value === value) return;
  period.value = value;
  void load();
}

onMounted(() => load());
</script>

<template>
  <div class="stack">
    <div class="row head">
      <h2 class="section-title">{{ t('promodj.top100') }}</h2>
      <div class="row">
        <button type="button" class="btn sm" :class="{ primary: period === '1y' }" @click="selectPeriod('1y')">{{ t('promodj.year') }}</button>
        <button type="button" class="btn sm" :class="{ primary: period === '1m' }" @click="selectPeriod('1m')">{{ t('promodj.month') }}</button>
        <span class="muted small">{{ mixes.length }} / {{ total }}</span>
      </div>
    </div>

    <ErrorState v-if="error" :message="error" :retry-label="t('common.retry')" @retry="load()" />
    <EmptyState v-if="!loading && !mixes.length" :message="t('music.emptySection')" />

    <ul class="mixes">
      <li v-for="mix in mixes" :key="mix.id" class="mix">
        <span class="position muted">{{ mix.position ?? '·' }}</span>
        <div class="meta">
          <span class="title">{{ mix.title }}</span>
          <span class="muted small">
            {{ mix.author }}
            <template v-if="mix.styles.length"> · {{ mix.styles.join(', ') }}</template>
          </span>
        </div>
        <span v-if="mix.lossless" class="badge">WAV</span>
        <span class="muted small duration">{{ mix.durationSec ? formatTime(mix.durationSec) : '' }}</span>
        <button type="button" class="btn sm primary" @click="play(mix)">
          <Play :size="14" aria-hidden="true" />
          {{ t('lossless.play') }}
        </button>
      </li>
    </ul>

    <button v-if="mixes.length < total" type="button" class="btn sm load-more" :disabled="loading" @click="load(true)">
      {{ t('common.loadMore') }}
    </button>
  </div>
</template>

<style scoped>
.head {
  justify-content: space-between;
  align-items: baseline;
}
.mixes {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.mix {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr) auto auto auto;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2);
  border-radius: var(--radius-md);
}
.mix:hover {
  background: var(--color-surface-hover);
}
.position {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.title {
  font-weight: 550;
  font-size: var(--text-sm);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.badge {
  font-size: var(--text-xs);
  font-weight: 700;
  border: 1px solid var(--color-accent);
  color: var(--color-accent);
  border-radius: var(--radius-sm);
  padding: 0 0.375rem;
}
.duration {
  font-variant-numeric: tabular-nums;
}
.load-more {
  align-self: flex-start;
}
.small {
  font-size: var(--text-xs);
}
@media (max-width: 30rem) {
  .mix {
    grid-template-columns: 1.5rem minmax(0, 1fr) auto;
  }
  .duration,
  .badge {
    display: none;
  }
}
</style>
