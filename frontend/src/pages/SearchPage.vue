<script setup lang="ts">
import { computed, ref } from 'vue';
import { Search } from 'lucide-vue-next';
import { api } from '../services/api';
import type { MusicItem } from '../types/api';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { tPlural, useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import TrackList from '../components/music/TrackList.vue';
import ItemGrid from '../components/music/ItemGrid.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import SkeletonList from '../components/ui/SkeletonList.vue';
import SkeletonGrid from '../components/ui/SkeletonGrid.vue';
import ErrorState from '../components/ui/ErrorState.vue';

const { t } = useI18n();
const player = usePlayer();
const toast = useToast();

const query = ref('');
const type = ref<'track' | 'album' | 'artist' | 'playlist' | 'podcast'>('track');
const items = ref<MusicItem[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref<string | null>(null);
const searched = ref(false);

// Monotonic id: a slow response for an old query must not overwrite a newer one.
let requestSeq = 0;

async function doSearch(): Promise<void> {
  const q = query.value.trim();
  if (!q) return;
  const my = ++requestSeq;
  loading.value = true;
  error.value = null;
  try {
    const res = await api.search(q, type.value);
    if (my !== requestSeq) return;
    items.value = res.items;
    total.value = res.total;
    searched.value = true;
  } catch (e: any) {
    if (my === requestSeq) error.value = e?.message ?? 'error';
  } finally {
    if (my === requestSeq) loading.value = false;
  }
}

const hasMore = computed(() => items.value.length > 0 && items.value.length < total.value);

/** A tab change is a new search: results of the previous type must not linger. */
function selectType(kind: 'track' | 'album' | 'artist' | 'playlist' | 'podcast'): void {
  if (type.value === kind) return;
  type.value = kind;
  items.value = [];
  total.value = 0;
  searched.value = false;
  error.value = null;
  void doSearch();
}

/** Appends the next page of the same query. */
async function loadMore(): Promise<void> {
  const q = query.value.trim();
  if (!q) return;
  const my = requestSeq;
  try {
    const res = await api.search(q, type.value, items.value.length);
    if (my !== requestSeq) return;
    items.value.push(...res.items);
    total.value = res.total;
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}

function onPlay(item: MusicItem): void {
  const valid = items.value.filter((i) => i.trackId && i.title);
  const idx = valid.findIndex((x) => x === item || (x.id === item.id && x.trackId === item.trackId));
  if (idx >= 0) void player.playList(valid as any, idx);
}
function onQueue(item: MusicItem): void {
  if (item.trackId) void player.addToQueue(item);
}
async function onLike(item: MusicItem): Promise<void> {
  if (!item.trackId) return;
  try {
    if (item.liked) {
      await api.unlikeTrack(item.trackId);
      item.liked = false;
      toast.success(item.title);
    } else {
      await api.likeTrack(item.trackId);
      item.liked = true;
      toast.success(`${item.title} ♥`);
    }
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}
</script>

<template>
  <div class="stack narrow">
    <form class="row search-form" @submit.prevent="doSearch">
      <label class="visually-hidden" for="search-input">{{ t('search.placeholder') }}</label>
      <input id="search-input" v-model="query" class="input" :placeholder="t('search.placeholder')" autocomplete="off" />
      <button type="submit" class="btn primary" :disabled="loading || !query.trim()">
        <Search :size="16" aria-hidden="true" />
        {{ t('common.search') }}
      </button>
    </form>
    <p class="muted small">{{ t('search.hint') }}</p>

    <div class="row tabs-row" role="tablist">
      <button v-for="kind in (['track', 'album', 'artist', 'playlist', 'podcast'] as const)" :key="kind" type="button" class="btn sm" :class="{ primary: type === kind }" role="tab" :aria-selected="type === kind" @click="selectType(kind)">
        {{ t(`search.type.${kind}`) }}
      </button>
    </div>

    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="doSearch" />
    <SkeletonList v-if="loading && type === 'track'" :rows="8" />
    <SkeletonGrid v-else-if="loading" :cards="8" />
    <EmptyState v-if="!searched && !loading && !error" :message="t('search.initial')" />

    <template v-if="!loading && searched && !error">
      <p class="muted small">{{ tPlural('common.results', total) }}</p>
      <TrackList v-if="type === 'track' && items.length" :items="items" @play="onPlay" @queue="onQueue" @like="onLike" />
      <ItemGrid v-else-if="items.length" :items="items" />
      <EmptyState v-else :message="t('search.noResults')" />
      <button v-if="hasMore" type="button" class="btn sm load-more" @click="loadMore">{{ t('common.loadMore') }}</button>
    </template>
  </div>
</template>

<style scoped>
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
@media (max-width: 39.9375rem) {
  .tabs-row {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    padding-bottom: var(--space-1);
    margin-bottom: calc(-1 * var(--space-1));
  }
  .tabs-row::-webkit-scrollbar {
    display: none;
  }
  .tabs-row .btn {
    flex: 0 0 auto;
  }
}
</style>
