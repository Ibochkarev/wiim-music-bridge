<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { Heart, Pencil, Play, Plus, RefreshCw, Trash2, X } from 'lucide-vue-next';
import { api } from '../services/api';
import { useToast } from '../composables/useToast';
import { tPlural, useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import type { MessageKey } from '../i18n/en';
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

interface Category {
  id: string;
  kind: string;
  count: number;
}

const { t, locale } = useI18n();
const toast = useToast();

// Category ids come from the backend; labels live in i18n.
const CATEGORY_KEYS: Record<string, MessageKey> = {
  'hi-res-192': 'lossless.q192',
  'hi-res-96': 'lossless.q96',
  'hi-res-48': 'lossless.q48',
  'lossless-24': 'lossless.q24',
  'lossless-other': 'lossless.qother',
  'cd-quality': 'lossless.qcd',
  jazz: 'lossless.gJazz',
  classical: 'lossless.gClassical',
  trance: 'lossless.gTrance',
  dance: 'lossless.gDance',
  electronic: 'lossless.gElectronic',
  'rock-pop': 'lossless.gRockPop',
  favorites: 'lossless.favorites',
};

const summary = ref<any>(null);
const categories = ref<Category[]>([]);
const stations = ref<LosslessStation[]>([]);
const category = ref('');
const loading = ref(false);
const error = ref<string | null>(null);

const form = ref({ name: '', url: '', genre: '' });
const formError = ref<string | null>(null);
const adding = ref(false);

const editingId = ref<string | null>(null);
const editForm = ref({ name: '', genre: '', url: '' });
const stationErrors = ref<Record<string, string>>({});

const categoryLabel = (entry: Category): string => t(CATEGORY_KEYS[entry.id] ?? 'lossless.all');

/** Curated genres are stored in English; show them in the UI language. */
const GENRE_LABELS_RU: Record<string, string> = {
  'Rock / Pop': 'Рок / Поп',
  Eclectic: 'Эклектика',
  'Ambient / Chill': 'Эмбиент / Чилл',
  World: 'Мировая музыка',
  Jazz: 'Джаз',
  Classical: 'Классика',
  Electronic: 'Электроника',
  Ambient: 'Эмбиент',
};

function genreLabel(genre: string | null): string {
  if (!genre) return t('common.unknown');
  return locale.value === 'ru' ? GENRE_LABELS_RU[genre] ?? genre : genre;
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    const [sum, cats, list] = await Promise.all([api.losslessSummary(), api.losslessCategories(), api.losslessStations(category.value)]);
    summary.value = sum;
    categories.value = cats.categories;
    stations.value = list.items;
  } catch (e: any) {
    error.value = e?.message ?? 'error';
  } finally {
    loading.value = false;
  }
}

/** Resolution label, or an explicit "unknown" instead of a dash. */
function resolution(station: LosslessStation): string {
  const khz = Number(station.probe?.sampleRate || 0) / 1000;
  const bits = Number(station.probe?.bitDepth || 0);
  if (!khz) return t('quality.unknown');
  const rate = Number.isInteger(khz) ? String(khz) : khz.toFixed(1);
  return `${bits || '?'}/${rate}`;
}

function wiimTone(station: LosslessStation): 'ok' | 'danger' | 'unknown' {
  if (station.wiim === 'compatible') return 'ok';
  if (station.wiim === 'incompatible') return 'danger';
  return 'unknown';
}

function wiimLabel(station: LosslessStation): string {
  if (station.wiim === 'compatible') return t('lossless.wiimCompatible');
  if (station.wiim === 'incompatible') return t('lossless.wiimIncompatible');
  return t('lossless.wiimUnverified');
}

async function add(): Promise<void> {
  if (!form.value.url.trim() || !form.value.name.trim()) return;
  adding.value = true;
  formError.value = null;
  try {
    const res: any = await api.addLosslessStation(form.value);
    form.value = { name: '', url: '', genre: '' };
    if (res.probeError) formError.value = `${t('lossless.probeError')}: ${friendlyError(res.probeError?.message ?? res.probeError, t)}`;
    else toast.success(t('lossless.probeOk', { codec: res.station?.probe?.codec ?? '?', resolution: resolution(res.station) }));
    await load();
  } catch (e: any) {
    formError.value = friendlyError(e, t);
  } finally {
    adding.value = false;
  }
}

async function validate(id: string): Promise<void> {
  delete stationErrors.value[id];
  try {
    const res: any = await api.validateLosslessStation(id);
    toast.success(t('lossless.probeOk', { codec: res.station?.probe?.codec ?? '?', resolution: resolution(res.station) }));
    await load();
  } catch (e: any) {
    stationErrors.value = { ...stationErrors.value, [id]: friendlyError(e, t) };
  }
}

async function favorite(station: LosslessStation): Promise<void> {
  try {
    await api.favoriteLosslessStation(station.id, !station.favorite);
    await load();
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}

async function play(station: LosslessStation): Promise<void> {
  try {
    await api.playRadio({ provider: 'lossless', id: station.id, title: station.name, mime: station.probe?.mime || 'audio/mpeg', cover: station.logo });
    toast.success(station.name);
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}

/** Inline two-step confirm (same pattern as Queue/Monitoring), no native dialog. */
const confirmRemoveId = ref<string | null>(null);

async function remove(station: LosslessStation): Promise<void> {
  if (confirmRemoveId.value !== station.id) {
    confirmRemoveId.value = station.id;
    return;
  }
  confirmRemoveId.value = null;
  try {
    await api.removeLosslessStation(station.id);
    await load();
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}

function startEdit(station: LosslessStation): void {
  editingId.value = station.id;
  editForm.value = { name: station.name, genre: station.genre ?? '', url: station.url };
}

async function saveEdit(id: string): Promise<void> {
  try {
    await api.updateLosslessStation(id, editForm.value);
    editingId.value = null;
    await load();
  } catch (e: any) {
    stationErrors.value = { ...stationErrors.value, [id]: friendlyError(e, t) };
  }
}

function selectCategory(key: string): void {
  category.value = key;
  void load();
}

const activeCategory = computed(() => categories.value.find((c) => c.id === category.value) ?? null);

onMounted(load);
</script>

<template>
  <div class="stack">
    <section class="card summary">
      <div class="metric">
        <span class="label">{{ t('lossless.topQuality') }}</span>
        <span class="value big">{{ summary?.bestText ?? t('quality.unknown') }}</span>
      </div>
      <div class="metric">
        <span class="label">{{ tPlural('lossless.losslessCount', summary?.lossless ?? 0) }}</span>
        <span class="value">{{ tPlural('lossless.stationsCount', summary?.stations ?? 0) }}</span>
      </div>
      <p class="muted small note">{{ t('lossless.note') }}</p>
    </section>

    <form class="card add-form" @submit.prevent="add">
      <h2 class="section-title">{{ t('lossless.addStation') }}</h2>
      <div class="row">
        <label class="visually-hidden" for="lossless-url">{{ t('lossless.url') }}</label>
        <input id="lossless-url" name="lossless-url" v-model="form.url" class="input grow" type="url" :placeholder="t('lossless.url')" required />
        <label class="visually-hidden" for="lossless-name">{{ t('lossless.name') }}</label>
        <input id="lossless-name" name="lossless-name" v-model="form.name" class="input" :placeholder="t('lossless.name')" required />
        <label class="visually-hidden" for="lossless-genre">{{ t('lossless.genre') }}</label>
        <input id="lossless-genre" name="lossless-genre" v-model="form.genre" class="input small-input" :placeholder="t('lossless.genre')" />
        <button type="submit" class="btn sm primary" :disabled="adding || !form.url.trim() || !form.name.trim()">
          <Plus :size="16" aria-hidden="true" />
          {{ adding ? '…' : t('common.add') }}
        </button>
      </div>
      <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
    </form>

    <div class="row chips">
      <button type="button" class="btn sm" :class="{ primary: category === '' }" @click="selectCategory('')">
        {{ t('lossless.all') }}
      </button>
      <button v-for="entry in categories" :key="entry.id" type="button" class="btn sm" :class="{ primary: category === entry.id }" @click="selectCategory(entry.id)">
        {{ categoryLabel(entry) }}
        <span class="count">{{ entry.count }}</span>
      </button>
    </div>

    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="load" />
    <!-- Station-shaped skeletons: same card anatomy (cover, meta, badges, actions). -->
    <div v-if="loading" class="grid stations-grid" aria-hidden="true">
      <div v-for="n in 4" :key="n" class="card station skeleton-station">
        <div class="skeleton cover" />
        <div class="station-meta">
          <div class="skeleton line sk-name" />
          <div class="skeleton line sk-genre" />
          <div class="row badges">
            <div class="skeleton pill" />
            <div class="skeleton pill short" />
          </div>
        </div>
        <div class="skeleton line actions" />
      </div>
    </div>
    <EmptyState
      v-else-if="!stations.length && !error"
      :message="activeCategory ? t('music.emptySection') : t('lossless.all')"
      :hint="t('lossless.emptyHint')"
    />

    <div class="grid stations-grid">
      <article v-for="station in stations" :key="station.id" class="card station">
        <CoverArt :src="station.logo" :alt="station.name" />
        <div class="station-meta">
          <span class="name">{{ station.name }}</span>
          <span class="muted small">{{ genreLabel(station.genre) }}</span>
          <div class="row badges">
            <StatusPill :label="resolution(station)" :tone="station.quality === 'lossless-verified' ? 'ok' : 'neutral'" />
            <StatusPill :label="wiimLabel(station)" :tone="wiimTone(station)" />
            <StatusPill v-if="station.source === 'curated'" :label="t('lossless.curated')" tone="info" />
          </div>
          <p v-if="stationErrors[station.id]" class="form-error" role="alert">{{ stationErrors[station.id] }}</p>
        </div>

        <form v-if="editingId === station.id" class="edit-form" @submit.prevent="saveEdit(station.id)">
          <label class="visually-hidden" :for="`edit-name-${station.id}`">{{ t('lossless.name') }}</label>
          <input :id="`edit-name-${station.id}`" v-model="editForm.name" class="input" :placeholder="t('lossless.name')" required />
          <label class="visually-hidden" :for="`edit-genre-${station.id}`">{{ t('lossless.genre') }}</label>
          <input :id="`edit-genre-${station.id}`" v-model="editForm.genre" class="input" :placeholder="t('lossless.genre')" />
          <label class="visually-hidden" :for="`edit-url-${station.id}`">{{ t('lossless.url') }}</label>
          <input :id="`edit-url-${station.id}`" v-model="editForm.url" class="input" type="url" :placeholder="t('lossless.url')" required />
          <div class="row">
            <button type="submit" class="btn sm primary">{{ t('lossless.save') }}</button>
            <button type="button" class="btn sm ghost" :aria-label="t('common.cancel')" @click="editingId = null"><X :size="14" aria-hidden="true" /></button>
          </div>
        </form>

        <div v-if="confirmRemoveId === station.id" class="row station-actions confirm-remove">
          <span class="muted small">{{ t('lossless.confirmRemove') }}</span>
          <button type="button" class="btn sm danger" @click="remove(station)">{{ t('common.remove') }}</button>
          <button type="button" class="btn sm ghost" @click="confirmRemoveId = null">{{ t('common.cancel') }}</button>
        </div>
        <div v-else class="row station-actions">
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
          <button v-if="station.source === 'user'" type="button" class="btn sm icon ghost" :aria-label="t('lossless.edit')" @click="startEdit(station)">
            <Pencil :size="16" aria-hidden="true" />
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
/* Two explicit columns: with auto-fit the full-width `.note` row kept every
   empty track alive, squeezing both metrics into narrow first columns. */
.summary {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
  gap: var(--space-4);
}
@media (max-width: 26rem) {
  .summary {
    grid-template-columns: minmax(0, 1fr);
  }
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
.form-error {
  color: var(--color-danger);
  font-size: var(--text-xs);
  margin-top: var(--space-2);
}
.chips {
  gap: var(--space-2);
  flex-wrap: wrap;
}
.count {
  opacity: 0.65;
  font-size: var(--text-xs);
  margin-left: var(--space-1);
}
.station {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.skeleton-station .cover {
  aspect-ratio: 1;
  width: 100%;
}
.skeleton-station .line {
  height: 0.75rem;
}
.skeleton-station .sk-name {
  width: 70%;
  margin-bottom: 0.9rem;
}
.skeleton-station .sk-genre {
  width: 45%;
  height: 0.625rem;
}
.skeleton-station .pill {
  width: 4.5rem;
  height: 1.5rem;
  border-radius: var(--radius-full);
}
.skeleton-station .pill.short {
  width: 3rem;
}
.skeleton-station .actions {
  width: 60%;
  margin-top: var(--space-2);
}
.station-meta {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}
/* Wide cards from tablet up; phones keep the denser 2-column global grid. */
@media (min-width: 50rem) {
  .stations-grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 12.5rem), 1fr));
  }
}
.name {
  font-weight: 600;
  line-height: 1.35;
  min-height: 2.7em;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.badges {
  gap: var(--space-1);
  flex-wrap: wrap;
}
.station-actions {
  gap: var(--space-1);
  margin-top: auto;
  padding-top: var(--space-2);
}
.confirm-remove {
  flex-wrap: wrap;
}
.edit-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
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
