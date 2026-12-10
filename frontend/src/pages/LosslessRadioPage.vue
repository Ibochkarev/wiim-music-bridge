<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { Heart, Play, Plus, RefreshCw, Trash2 } from 'lucide-vue-next';
import { api } from '../services/api';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import CoverArt from '../components/ui/CoverArt.vue';
import StatusPill from '../components/ui/StatusPill.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import ErrorState from '../components/ui/ErrorState.vue';

interface LosslessStation {
  id: string;
  name: string;
  genre: string | null;
  url: string;
  logo: string | null;
  source: string;
  favorite: boolean;
  quality: string;
  probe: any;
  wiim: string;
  checkedAt: string | null;
  stream: string;
}

const { t } = useI18n();
const toast = useToast();

const summary = ref<any>(null);
const stations = ref<LosslessStation[]>([]);
const category = ref('');
const loading = ref(false);
const error = ref<string | null>(null);
const form = ref({ name: '', url: '', genre: '' });
const adding = ref(false);

// Category chips are derived from the loaded catalog (server-side categories).
const categories = computed(() => {
  const out: Array<{ key: string; label: string }> = [{ key: '', label: t('lossless.all') }];
  const quality = new Set<string>();
  const genres = new Set<string>();
  for (const s of stations.value) {
    const r = Number(s.probe?.sampleRate || 0);
    const b = Number(s.probe?.bitDepth || 0);
    if (r) quality.add(b >= 24 && r >= 48000 ? 'hi-res-48' : b >= 16 ? 'cd-quality' : '');
    if (s.genre) genres.add(s.genre);
    if (s.favorite) {
      // favorites chip is added once below
    }
  }
  if (stations.value.some((s) => s.favorite) || category.value === 'favorites') out.push({ key: 'favorites', label: t('lossless.favorites') });
  for (const q of quality) if (q) out.push({ key: q, label: q === 'hi-res-48' ? 'Hi-Res' : 'CD' });
  for (const g of genres) out.push({ key: g, label: g });
  return out;
});

async function load(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    const [sum, list] = await Promise.all([api.losslessSummary(), api.losslessStations(category.value)]);
    summary.value = sum;
    stations.value = list.items;
  } catch (e: any) {
    error.value = e?.message ?? 'error';
  } finally {
    loading.value = false;
  }
}

function resolution(station: LosslessStation): string {
  const rate = Number(station.probe?.sampleRate || 0);
  const bits = Number(station.probe?.bitDepth || 0);
  return rate ? `${bits || '?'}/${Math.round(rate / 1000)}` : '—';
}

async function add(): Promise<void> {
  if (!form.value.url.trim() || !form.value.name.trim()) return;
  adding.value = true;
  try {
    const res: any = await api.addLosslessStation(form.value);
    form.value = { name: '', url: '', genre: '' };
    if (res.probeError) toast.warning(res.probeError.message);
    else toast.success(t('lossless.probeOk', { codec: res.station?.probe?.codec ?? '?', resolution: resolution(res.station) }));
    await load();
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  } finally {
    adding.value = false;
  }
}

async function validate(id: string): Promise<void> {
  try {
    const res: any = await api.validateLosslessStation(id);
    toast.success(t('lossless.probeOk', { codec: res.station?.probe?.codec ?? '?', resolution: resolution(res.station) }));
    await load();
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  }
}

async function favorite(station: LosslessStation): Promise<void> {
  try {
    await api.favoriteLosslessStation(station.id, !station.favorite);
    await load();
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  }
}

async function play(station: LosslessStation): Promise<void> {
  try {
    await api.playRadio({ provider: 'lossless', id: station.id, title: station.name, mime: station.probe?.mime || 'audio/mpeg', cover: station.logo });
    toast.success(station.name);
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  }
}

async function remove(station: LosslessStation): Promise<void> {
  if (!window.confirm(t('lossless.confirmRemove'))) return;
  try {
    await api.removeLosslessStation(station.id);
    await load();
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  }
}

function selectCategory(key: string): void {
  category.value = key;
  void load();
}

onMounted(load);
</script>

<template>
  <div class="stack">
    <section class="card summary">
      <div class="metric">
        <span class="label">{{ t('lossless.topQuality') }}</span>
        <span class="value big">{{ summary?.bestText ?? '—' }}</span>
      </div>
      <div class="metric">
        <span class="label">{{ t('lossless.losslessCount', { count: summary?.lossless ?? 0 }) }}</span>
        <span class="value">{{ t('lossless.stationsCount', { count: summary?.stations ?? 0 }) }}</span>
      </div>
      <p class="muted small note">{{ t('lossless.note') }}</p>
    </section>

    <form class="card add-form" @submit.prevent="add">
      <h2 class="section-title">{{ t('lossless.addStation') }}</h2>
      <div class="row">
        <input id="lossless-url" name="lossless-url" v-model="form.url" class="input grow" type="url" :placeholder="t('lossless.url')" required />
        <input id="lossless-name" name="lossless-name" v-model="form.name" class="input" :placeholder="t('lossless.name')" required />
        <input id="lossless-genre" name="lossless-genre" v-model="form.genre" class="input small-input" :placeholder="t('lossless.genre')" />
        <button type="submit" class="btn sm primary" :disabled="adding || !form.url.trim() || !form.name.trim()">
          <Plus :size="16" aria-hidden="true" />
          {{ adding ? '…' : t('common.add') }}
        </button>
      </div>
    </form>

    <div class="row chips">
      <button v-for="c in categories" :key="c.key" type="button" class="btn sm" :class="{ primary: category === c.key }" @click="selectCategory(c.key)">
        {{ c.label }}
      </button>
    </div>

    <ErrorState v-if="error" :message="error" :retry-label="t('common.retry')" @retry="load" />
    <EmptyState v-if="!loading && !stations.length" :message="t('music.emptySection')" />

    <div class="grid">
      <article v-for="station in stations" :key="station.id" class="card station">
        <CoverArt :src="station.logo" :alt="station.name" />
        <div class="station-meta">
          <span class="name">{{ station.name }}</span>
          <span class="muted small">{{ station.genre || '—' }}</span>
          <div class="row badges">
            <StatusPill :label="resolution(station)" :tone="station.quality === 'lossless-verified' ? 'ok' : 'neutral'" />
            <StatusPill :label="station.wiim === 'compatible' ? t('lossless.wiimCompatible') : station.wiim === 'incompatible' ? t('lossless.wiimIncompatible') : t('lossless.wiimUnverified')" :tone="station.wiim === 'compatible' ? 'ok' : station.wiim === 'incompatible' ? 'danger' : 'unknown'" />
            <StatusPill v-if="station.source === 'curated'" :label="t('lossless.curated')" tone="info" />
          </div>
        </div>
        <div class="row station-actions">
          <button type="button" class="btn sm primary" @click="play(station)">
            <Play :size="14" aria-hidden="true" />
            {{ t('lossless.play') }}
          </button>
          <button type="button" class="btn sm icon ghost" :aria-label="station.favorite ? t('lossless.unfavorite') : t('lossless.favorite')" @click="favorite(station)">
            <Heart :size="16" :fill="station.favorite ? 'currentColor' : 'none'" aria-hidden="true" />
          </button>
          <button type="button" class="btn sm icon ghost" :aria-label="t('lossless.validate')" @click="validate(station.id)">
            <RefreshCw :size="16" aria-hidden="true" />
          </button>
          <button v-if="station.source === 'user'" type="button" class="btn sm icon ghost" :aria-label="t('common.remove')" @click="remove(station)">
            <Trash2 :size="16" aria-hidden="true" />
          </button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  align-items: center;
  gap: var(--space-4);
}
.metric {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.label {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.value {
  font-weight: 600;
}
.value.big {
  font-size: var(--text-2xl);
}
.note {
  grid-column: 1 / -1;
}
.add-form .row {
  flex-wrap: nowrap;
}
.grow {
  flex: 1;
  min-width: 8rem;
}
.small-input {
  max-width: 8rem;
}
.chips {
  gap: var(--space-2);
  flex-wrap: wrap;
}
.station {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.station-meta {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}
.name {
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.badges {
  gap: var(--space-1);
}
.station-actions {
  gap: var(--space-1);
}
.small {
  font-size: var(--text-xs);
}
@media (max-width: 39.9375rem) {
  .add-form .row {
    flex-wrap: wrap;
  }
}
</style>
