<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { Play } from 'lucide-vue-next';
import { api } from '../services/api';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import { formatTime } from '../utils/format';
import CoverArt from '../components/ui/CoverArt.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import SkeletonList from '../components/ui/SkeletonList.vue';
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
// Covers are fetched lazily when a row becomes visible (one request per mix).
const covers = ref<Record<string, string | null>>({});
let observer: IntersectionObserver | null = null;
const loading = ref(false);
const error = ref<string | null>(null);

async function load(more = false): Promise<void> {
  loading.value = true;
  if (!more) error.value = null;
  try {
    const data: any = await api.promodjTop100(more ? mixes.value.length : 0, 25, period.value);
    mixes.value = more ? [...mixes.value, ...data.items] : data.items;
    total.value = data.total;
    void nextTick(observeCovers);
  } catch (e: any) {
    if (more) toast.error(friendlyError(e, t));
    else error.value = e?.message ?? 'error';
  } finally {
    loading.value = false;
  }
}

async function play(mix: Mix): Promise<void> {
  try {
    const details: any = covers.value[mix.id] !== undefined ? { mix: { cover: covers.value[mix.id] } } : await api.promodjMix(mix.id);
    await api.playRadio({ provider: 'promodj', id: mix.id, title: mix.title, mime: 'audio/mpeg', cover: details.mix?.cover ?? undefined });
    toast.success(mix.title);
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}

/** Switches between the yearly and monthly Top 100. */
function selectPeriod(value: '1y' | '1m'): void {
  if (period.value === value) return;
  period.value = value;
  void load();
}

/**
 * Observes cover placeholders and loads each mix cover once when visible.
 */
function observeCovers(): void {
  document.querySelectorAll<HTMLElement>('[data-cover-id]').forEach((el) => {
    if (el.dataset.observed) return;
    el.dataset.observed = '1';
    observer?.observe(el);
  });
}

onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        const id = el.dataset.coverId;
        observer?.unobserve(el);
        if (!id || covers.value[id] !== undefined) continue;
        covers.value[id] = null;
        api.promodjMix(id)
          .then((data: any) => {
            covers.value[id] = data.mix?.cover ?? null;
          })
          .catch(() => {});
      }
    },
    { rootMargin: '120px' }
  );
  void load();
});

onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <div class="stack narrow">
    <div class="row head">
      <h2 class="section-title">{{ t('promodj.top100') }}</h2>
      <div class="row">
        <button type="button" class="btn sm" :aria-pressed="period === '1y'" :class="{ primary: period === '1y' }" @click="selectPeriod('1y')">{{ t('promodj.year') }}</button>
        <button type="button" class="btn sm" :aria-pressed="period === '1m'" :class="{ primary: period === '1m' }" @click="selectPeriod('1m')">{{ t('promodj.month') }}</button>
        <span v-if="total" class="muted small">{{ mixes.length }} / {{ total }}</span>
      </div>
    </div>

    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="load()" />
    <SkeletonList v-if="loading" variant="row" :rows="8" />
    <EmptyState v-else-if="!mixes.length && !error" :message="t('music.emptySection')" />

    <ul class="mixes">
      <li v-for="mix in mixes" :key="mix.id" class="mix">
        <span class="position muted">{{ mix.position ?? '·' }}</span>
        <div class="mix-cover" :data-cover-id="mix.id">
          <CoverArt :src="covers[mix.id]" :alt="mix.title" />
        </div>
        <div class="meta">
          <span class="title" :title="mix.title">{{ mix.title }}</span>
          <span class="muted small sub-line">
            {{ mix.author }}<span v-if="mix.styles.length" class="styles"> · {{ mix.styles.join(', ') }}</span><span v-if="mix.durationSec" class="dur-inline"> · {{ formatTime(mix.durationSec) }}</span>
          </span>
        </div>
        <span v-if="mix.lossless" class="badge">WAV</span><span v-else class="badge placeholder" aria-hidden="true">WAV</span>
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
  width: 100%;
  max-width: 64rem;
  margin-inline: auto;
}
.mix {
  display: grid;
  grid-template-columns: 2rem 2.75rem minmax(0, 1fr) auto auto auto;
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
.mix-cover {
  width: 2.75rem;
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
  color: var(--color-accent-text);
  border-radius: var(--radius-sm);
  padding: 0 0.375rem;
  min-width: 2.5rem;
  text-align: center;
}
.badge.placeholder {
  visibility: hidden;
}
.dur-inline {
  display: none;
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
    grid-template-columns: 1.5rem 2.5rem minmax(0, 1fr) auto;
  }
  .duration,
  .badge {
    display: none;
  }
  .title {
    white-space: normal;
    line-height: 1.35;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
  .styles {
    display: none;
  }
  .dur-inline {
    display: inline;
  }
  .sub-line {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
