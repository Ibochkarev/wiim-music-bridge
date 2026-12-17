<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowLeft, Play, Radio, RotateCw, Search } from 'lucide-vue-next';
import { api } from '../services/api';
import type { MusicItem } from '../types/api';
import { useTrackActions } from '../composables/useTrackActions';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import TrackList from '../components/music/TrackList.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import SkeletonList from '../components/ui/SkeletonList.vue';
import ErrorState from '../components/ui/ErrorState.vue';

const props = defineProps<{ kind: 'album' | 'artist' | 'playlist'; id: string }>();

const route = useRoute();
const { t } = useI18n();
const toast = useToast();
const player = usePlayer();
const { playFrom, addToQueue, toggleZvukLike, playTrackRadio } = useTrackActions();

const title = ref('');
const items = ref<MusicItem[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref<string | null>(null);
const query = ref('');
/** Catalog kind -> Zvuk radio entity type. */
const RADIO_TYPES_BY_KIND = { album: 'RELEASE', artist: 'ARTIST', playlist: 'PLAYLIST' } as const;
const radioLoading = ref(false);
/** Radio entity type for the current page. */
const radioType = computed(() => RADIO_TYPES_BY_KIND[props.kind]);

const headerTitle = computed(() => title.value || String(route.query.title || ''));

/** Client-side filter over the loaded tracks ("find on this page"). */
const visibleItems = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return items.value;
  return items.value.filter((item) => `${item.title} ${item.artist} ${item.album ?? ''}`.toLowerCase().includes(q));
});

/**
 * Loads the first page or appends the next one.
 * @param {boolean} [more]
 */
async function load(more = false): Promise<void> {
  loading.value = true;
  if (!more) error.value = null;
  try {
    const fetcher = props.kind === 'album' ? api.zvukAlbum : props.kind === 'artist' ? api.zvukArtist : api.zvukPlaylist;
    const res = await fetcher(props.id, more ? items.value.length : 0, 50);
    items.value = more ? [...items.value, ...res.items] : res.items;
    total.value = res.total;
    if (!more) title.value = res.title || '';
  } catch (e: any) {
    if (more) toast.error(friendlyError(e, t));
    else error.value = e?.message ?? 'error';
  } finally {
    loading.value = false;
  }
}

const hasMore = computed(() => items.value.length > 0 && items.value.length < total.value);

onMounted(() => load());

/** Plays the loaded list from the first track. */
function playAll(): void {
  const valid = items.value.filter((i) => i.trackId && i.title);
  if (valid.length) void playFrom(items.value)(valid[0]);
}

/** Plays the first batch of entity radio for this album/artist/playlist. */
async function playRadio(): Promise<void> {
  radioLoading.value = true;
  try {
    const res = await api.zvukRadio(radioType.value, props.id);
    if (!res.items.length) return;
    const context = { kind: 'radio', type: radioType.value, id: props.id, session: res.session };
    await player.playList(res.items.map((i) => ({ ...i, zvukWave: context })), 0);
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  } finally {
    radioLoading.value = false;
  }
}
</script>

<template>
  <div class="stack narrow">
    <header class="detail-head">
      <div class="head-top">
        <RouterLink to="/zvuk" class="btn icon ghost" :aria-label="t('zvuk.title')">
          <ArrowLeft :size="20" aria-hidden="true" />
        </RouterLink>
        <button type="button" class="btn icon ghost" :aria-label="t('common.refresh')" :disabled="loading" @click="load()">
          <RotateCw :size="18" aria-hidden="true" />
        </button>
      </div>
      <h2 v-if="headerTitle" class="title">{{ headerTitle }}</h2>
      <div class="head-actions">
        <span v-if="total" class="muted small count">{{ items.length }} / {{ total }}</span>
        <span class="spacer" />
        <button type="button" class="btn" :disabled="radioLoading" @click="playRadio">
          <Radio :size="16" aria-hidden="true" /> {{ t('zvuk.radio') }}
        </button>
        <button type="button" class="btn primary" :disabled="!items.length || loading" @click="playAll">
          <Play :size="16" aria-hidden="true" /> {{ t('common.play') }}
        </button>
      </div>
      <label v-if="items.length > 8" class="find">
        <Search :size="16" class="find-icon" aria-hidden="true" />
        <input v-model="query" type="search" :placeholder="t('music.findOnPage')" :aria-label="t('music.findOnPage')" />
      </label>
    </header>

    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="load" />
    <SkeletonList v-if="loading" :rows="8" />

    <template v-if="!loading && !error">
      <TrackList v-if="visibleItems.length" :items="visibleItems" @play="playFrom(items)" @queue="addToQueue" @like="toggleZvukLike" @radio="playTrackRadio" radio />
      <EmptyState v-else :message="query ? t('music.noMatches') : t('music.emptySection')" />
      <button v-if="hasMore" type="button" class="btn sm load-more" :disabled="loading" @click="load(true)">{{ t('common.loadMore') }}</button>
    </template>
  </div>
</template>

<style scoped>
.head-top {
  display: flex;
  justify-content: space-between;
  width: 100%;
}
.head-actions {
  display: flex;
  align-items: center;
  width: 100%;
  gap: var(--space-3);
}
.head-actions .spacer {
  flex: 1;
}
.title {
  font-size: var(--text-xl);
  overflow-wrap: anywhere;
}
.count {
  font-variant-numeric: tabular-nums;
}
.small {
  font-size: var(--text-xs);
}
.find {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 0 var(--space-3);
  min-height: 2.5rem;
}
.find-icon {
  color: var(--color-text-muted);
  flex: 0 0 auto;
}
.find input {
  flex: 1;
  min-width: 0;
  border: none;
  background: none;
  color: var(--color-text-primary);
  font-size: 1rem;
  height: 2.5rem;
}
.find input:focus {
  outline: none;
}
.load-more {
  align-self: flex-start;
}
</style>
