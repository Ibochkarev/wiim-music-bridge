<script setup lang="ts">
import { computed, ref } from 'vue';
import { Play, Search } from 'lucide-vue-next';
import { api } from '../services/api';
import type { MusicItem } from '../types/api';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { tPlural, useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import { formatTime } from '../utils/format';
import TrackList from '../components/music/TrackList.vue';
import ItemGrid from '../components/music/ItemGrid.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import SkeletonList from '../components/ui/SkeletonList.vue';
import SkeletonGrid from '../components/ui/SkeletonGrid.vue';
import ErrorState from '../components/ui/ErrorState.vue';

const { t, locale } = useI18n();
const player = usePlayer();
const toast = useToast();

const query = ref('');
const type = ref<'track' | 'album' | 'artist' | 'playlist' | 'podcast' | 'podcasts'>('track');
const items = ref<MusicItem[]>([]);
const total = ref(0);
const podcastItems = ref<any[]>([]);
const podcastTotal = ref(0);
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
    if (type.value === 'podcasts') {
      const res = await api.searchPodcastEpisodes(q, 0, 25);
      if (my !== requestSeq) return;
      podcastItems.value = res.items || [];
      podcastTotal.value = res.total || 0;
    } else {
      const res = await api.search(q, type.value);
      if (my !== requestSeq) return;
      items.value = res.items;
      total.value = res.total;
    }
    searched.value = true;
  } catch (e: any) {
    if (my === requestSeq) error.value = e?.message ?? 'error';
  } finally {
    if (my === requestSeq) loading.value = false;
  }
}

const hasMore = computed(() =>
  type.value === 'podcasts'
    ? podcastItems.value.length > 0 && podcastItems.value.length < podcastTotal.value
    : items.value.length > 0 && items.value.length < total.value
);

/** A tab change is a new search: results of the previous type must not linger. */
function selectType(kind: 'track' | 'album' | 'artist' | 'playlist' | 'podcast' | 'podcasts'): void {
  if (type.value === kind) return;
  type.value = kind;
  items.value = [];
  total.value = 0;
  podcastItems.value = [];
  podcastTotal.value = 0;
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
    if (type.value === 'podcasts') {
      const res = await api.searchPodcastEpisodes(q, podcastItems.value.length, 25);
      if (my !== requestSeq) return;
      podcastItems.value.push(...(res.items || []));
      podcastTotal.value = res.total || podcastTotal.value;
    } else {
      const res = await api.search(q, type.value, items.value.length);
      if (my !== requestSeq) return;
      items.value.push(...res.items);
      total.value = res.total;
    }
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}

/** Formats an RFC-822 podcast pubDate for search results. */
function fmtPodDate(raw: string): string {
  const d = new Date(raw);
  return Number.isNaN(d.getTime())
    ? raw
    : d.toLocaleDateString(locale.value === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

async function playPodcastEpisode(ep: any): Promise<void> {
  try {
    await api.playRadio({ provider: 'podcasts', id: ep.id, title: ep.title, mime: ep.mime || 'audio/mpeg', cover: ep.cover ?? undefined, ...(ep.progress?.positionSec > 0 ? { positionSec: ep.progress.positionSec } : {}) });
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
      <button v-for="kind in (['track', 'album', 'artist', 'playlist', 'podcast', 'podcasts'] as const)" :key="kind" type="button" class="btn sm" :class="{ primary: type === kind }" role="tab" :aria-selected="type === kind" @click="selectType(kind)">
        {{ t(`search.type.${kind}`) }}
      </button>
    </div>

    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="doSearch" />
    <SkeletonList v-if="loading && type === 'track'" :rows="8" />
    <SkeletonGrid v-else-if="loading" :cards="8" />
    <EmptyState v-if="!searched && !loading && !error" :message="t('search.initial')" />

    <template v-if="!loading && searched && !error">
      <p class="muted small">{{ tPlural('common.results', type === 'podcasts' ? podcastTotal : total) }}</p>
      <TrackList v-if="type === 'track' && items.length" :items="items" @play="onPlay" @queue="onQueue" @like="onLike" />
      <ul v-else-if="type === 'podcasts' && podcastItems.length" class="pod-results">
        <li v-for="ep in podcastItems" :key="ep.id" class="pod-result">
          <button type="button" class="btn icon ghost play-btn" :aria-label="t('common.play')" @click="playPodcastEpisode(ep)">
            <Play :size="16" aria-hidden="true" />
          </button>
          <span class="ep-meta">
            <span class="ep-title">{{ ep.title }}</span>
            <span class="muted small">{{ ep.showTitle }}{{ ep.date ? ` · ${fmtPodDate(ep.date)}` : '' }}{{ ep.durationSec ? ` · ${formatTime(ep.durationSec)}` : '' }}</span>
          </span>
        </li>
      </ul>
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
.pod-results {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 64rem;
  margin-inline: auto;
}
.pod-result {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2);
  border-radius: var(--radius-md);
}
.pod-result:hover {
  background: var(--color-surface-hover);
}
.pod-result .play-btn {
  flex: 0 0 auto;
  border-radius: 50%;
}
.pod-result .ep-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.pod-result .ep-title {
  font-weight: 550;
  font-size: var(--text-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
