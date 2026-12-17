<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { Search } from 'lucide-vue-next';
import { api } from '../services/api';
import type { MusicItem, ZvukProviderStatus } from '../types/api';
import { useTrackActions } from '../composables/useTrackActions';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { tPlural, useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import TrackList from '../components/music/TrackList.vue';
import ItemGrid from '../components/music/ItemGrid.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import SkeletonList from '../components/ui/SkeletonList.vue';
import ErrorState from '../components/ui/ErrorState.vue';

type Tab = 'collection' | 'search' | 'wave';

const { t } = useI18n();
const toast = useToast();
const player = usePlayer();
const { playFrom, addToQueue, toggleZvukLike, playTrackRadio } = useTrackActions();

const tab = ref<Tab>('collection');
const status = ref<ZvukProviderStatus | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);

const liked = ref<MusicItem[]>([]);
const likedTotal = ref(0);
const playlists = ref<MusicItem[]>([]);
const history = ref<MusicItem[]>([]);

const query = ref('');
const type = ref<'track' | 'album' | 'artist' | 'playlist'>('track');
const results = ref<MusicItem[]>([]);
const total = ref(0);
const searched = ref(false);

// Wave
const wave = ref<MusicItem[]>([]);
const waveGenres = ref<Array<{ label: string; name: string }>>([]);
const waveGenre = ref('');
const waveSession = ref('');
const waveLoading = ref(false);

/**
 * Runs a task with shared loading/error state.
 * @param {() => Promise<void>} task
 */
async function guard(task: () => Promise<void>): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    await task();
  } catch (e: any) {
    error.value = e?.message ?? 'error';
  } finally {
    loading.value = false;
  }
}

/** Loads provider status (enabled, quality, account label). */
async function loadStatus(): Promise<void> {
  try {
    status.value = (await api.zvukStatus()).provider;
  } catch {
    status.value = null;
  }
}

/** Loads liked tracks, playlists and history in one call. */
async function loadCollection(): Promise<void> {
  await guard(async () => {
    const data = await api.zvukCollection();
    liked.value = data.liked.items;
    likedTotal.value = data.liked.total;
    playlists.value = data.playlists.items;
    history.value = data.history.items;
  });
}

/** Searches the current query/type.
 */
async function doSearch(): Promise<void> {
  const q = query.value.trim();
  if (!q) return;
  await guard(async () => {
    const res = await api.zvukSearch(q, type.value);
    results.value = res.items;
    total.value = res.total;
    searched.value = true;
  });
}

/** Appends the next page of the same search. */
async function loadMore(): Promise<void> {
  const q = query.value.trim();
  if (!q) return;
  try {
    const res = await api.zvukSearch(q, type.value, results.value.length);
    results.value.push(...res.items);
    total.value = res.total;
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}

/**
 * Switches the search type and starts a fresh search.
 * @param {typeof type.value} kind
 */
function selectType(kind: typeof type.value): void {
  if (type.value === kind) return;
  type.value = kind;
  results.value = [];
  total.value = 0;
  searched.value = false;
  void doSearch();
}

/** Loads the genre chips once. */
async function loadWaveGenres(): Promise<void> {
  if (waveGenres.value.length) return;
  try {
    waveGenres.value = (await api.zvukGenres()).genres;
  } catch {
    waveGenres.value = [];
  }
}

/**
 * Loads a fresh wave batch for a genre ('' = personalized).
 * @param {string} [genre]
 */
async function loadWave(genre = waveGenre.value): Promise<void> {
  waveGenre.value = genre;
  waveLoading.value = true;
  try {
    const res = await api.zvukWave(genre, 15);
    wave.value = res.items;
    waveSession.value = res.session;
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  } finally {
    waveLoading.value = false;
  }
}

/** Plays a wave track with its wave context so the queue keeps refilling. */
function onWavePlay(item: MusicItem): void {
  const context = { kind: 'wave', genre: waveGenre.value, session: waveSession.value };
  const list = wave.value.map((i) => ({ ...i, zvukWave: context }));
  const idx = list.findIndex((x) => x.trackId === item.trackId);
  if (idx >= 0) void player.playList(list, idx);
}

watch(tab, (value) => {
  if (value === 'collection') void loadCollection();
  if (value === 'wave') {
    void loadWaveGenres();
    void loadWave();
  }
});

onMounted(() => {
  void loadStatus();
  void loadCollection();
});
</script>

<template>
  <div class="stack narrow">
    <header class="provider-head">
      <h2 class="section-title">{{ t('zvuk.title') }}</h2>
      <span v-if="status?.enabled" class="chip">{{ status.account || t('zvuk.title') }} · {{ t('zvuk.quality') }}: {{ status.quality }}</span>
      <span v-else-if="status" class="chip muted">{{ t('zvuk.disabled') }}</span>
    </header>

    <div class="tabs" role="tablist">
      <button type="button" class="btn sm" :class="{ primary: tab === 'collection' }" role="tab" :aria-selected="tab === 'collection'" @click="tab = 'collection'">{{ t('zvuk.collection') }}</button>
      <button type="button" class="btn sm" :class="{ primary: tab === 'search' }" role="tab" :aria-selected="tab === 'search'" @click="tab = 'search'">{{ t('zvuk.search') }}</button>
      <button type="button" class="btn sm" :class="{ primary: tab === 'wave' }" role="tab" :aria-selected="tab === 'wave'" @click="tab = 'wave'">{{ t('zvuk.wave') }}</button>
    </div>

    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="loadCollection" />

    <template v-if="tab === 'collection'">
      <SkeletonList v-if="loading" :rows="8" />
      <template v-else-if="!error">
        <section>
          <h2 class="section-title">{{ t('music.likedTracks') }} <span class="muted count">{{ liked.length }} / {{ likedTotal }}</span></h2>
          <TrackList v-if="liked.length" :items="liked" @play="playFrom(liked)" @queue="addToQueue" @like="toggleZvukLike" @radio="playTrackRadio" radio />
          <EmptyState v-else :message="t('music.emptySection')" />
        </section>
        <section>
          <h2 class="section-title">{{ t('music.myPlaylists') }}</h2>
          <ItemGrid v-if="playlists.length" :items="playlists" scroll />
          <EmptyState v-else :message="t('music.emptySection')" />
        </section>
        <section>
          <h2 class="section-title">{{ t('music.history') }}</h2>
          <TrackList v-if="history.length" :items="history" @play="playFrom(history)" @queue="addToQueue" @like="toggleZvukLike" @radio="playTrackRadio" radio />
          <EmptyState v-else :message="t('music.emptySection')" />
        </section>
      </template>
    </template>

    <template v-if="tab === 'search'">
      <form class="row search-form" @submit.prevent="doSearch">
        <input v-model="query" class="input" :placeholder="t('zvuk.searchPlaceholder')" autocomplete="off" />
        <button type="submit" class="btn primary" :disabled="loading || !query.trim()">
          <Search :size="16" aria-hidden="true" />
          {{ t('common.search') }}
        </button>
      </form>
      <div class="row tabs-row" role="tablist">
        <button v-for="kind in (['track', 'album', 'artist', 'playlist'] as const)" :key="kind" type="button" class="btn sm" :class="{ primary: type === kind }" role="tab" :aria-selected="type === kind" @click="selectType(kind)">
          {{ t(`search.type.${kind}`) }}
        </button>
      </div>
      <SkeletonList v-if="loading" :rows="8" />
      <template v-else-if="searched">
        <p class="muted small">{{ tPlural('common.results', total) }}</p>
        <TrackList v-if="type === 'track' && results.length" :items="results" @play="playFrom(results)" @queue="addToQueue" @like="toggleZvukLike" @radio="playTrackRadio" radio />
        <ItemGrid v-else-if="results.length" :items="results" />
        <EmptyState v-else :message="t('search.noResults')" />
        <button v-if="results.length && results.length < total" type="button" class="btn sm load-more" @click="loadMore">{{ t('common.loadMore') }}</button>
      </template>
    </template>

    <template v-if="tab === 'wave'">
      <div class="row tabs-row" role="tablist">
        <button type="button" class="btn sm" :class="{ primary: !waveGenre }" @click="loadWave('')">{{ t('zvuk.wave') }}</button>
        <button v-for="g in waveGenres" :key="g.name" type="button" class="btn sm" :class="{ primary: waveGenre === g.name }" @click="loadWave(g.name)">{{ g.label }}</button>
      </div>
      <SkeletonList v-if="waveLoading" :rows="8" />
      <template v-else>
        <TrackList v-if="wave.length" :items="wave" @play="onWavePlay" @queue="addToQueue" @like="toggleZvukLike" @radio="playTrackRadio" radio />
        <EmptyState v-else :message="t('music.emptySection')" />
        <button type="button" class="btn sm load-more" @click="loadWave()">{{ t('common.refresh') }}</button>
      </template>
    </template>
  </div>
</template>

<style scoped>
.provider-head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.chip {
  font-size: var(--text-xs);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  padding: 0.125rem 0.625rem;
  color: var(--color-text-secondary);
}
.tabs {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.count {
  font-size: var(--text-sm);
  font-weight: 400;
}
.small {
  font-size: var(--text-xs);
}
.load-more {
  align-self: flex-start;
}
.search-form {
  flex-wrap: nowrap;
  max-width: 56rem;
}
.search-form .input {
  flex: 1;
  min-width: 0;
}
.search-form .btn {
  flex: 0 0 auto;
}
section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
@media (max-width: 39.9375rem) {
  .tabs-row {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tabs-row .btn {
    flex: 0 0 auto;
  }
}
</style>
