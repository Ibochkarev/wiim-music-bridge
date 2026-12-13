<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowLeft, Play, RotateCw, Search } from 'lucide-vue-next';
import { api } from '../services/api';
import type { MusicItem } from '../types/api';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import { formatTime } from '../utils/format';
import TrackList from '../components/music/TrackList.vue';
import CoverArt from '../components/ui/CoverArt.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import SkeletonList from '../components/ui/SkeletonList.vue';
import ErrorState from '../components/ui/ErrorState.vue';

const props = defineProps<{ kind: 'album' | 'artist' | 'playlist'; id?: string; owner?: string; playlistKind?: string }>();

const route = useRoute();
const { t } = useI18n();
const player = usePlayer();
const toast = useToast();

const title = ref('');
const cover = ref<string | null>(null);
const items = ref<MusicItem[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref<string | null>(null);
const query = ref('');
const progress = ref<{ trackId: string; positionSec: number } | null>(null);

const headerTitle = computed(() => title.value || String(route.query.title || ''));

/** Client-side filter over the loaded tracks ("find on this page"). */
const visibleItems = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return items.value;
  return items.value.filter((item) =>
    `${item.title} ${item.artist} ${item.album ?? ''}`.toLowerCase().includes(q)
  );
});

async function load(more = false): Promise<void> {
  loading.value = true;
  if (!more) error.value = null;
  try {
    const res =
      props.kind === 'album'
        ? await api.album(props.id!)
        : props.kind === 'artist'
          ? await api.artist(props.id!)
          : await api.playlist(props.owner!, props.playlistKind!, more ? items.value.length : 0, 50);
    items.value = more ? [...items.value, ...res.items] : res.items;
    total.value = res.total;
    if (!more) {
      title.value = (res as any).title || '';
      cover.value = (res as any).cover || res.items[0]?.cover || null;
      progress.value = props.kind === 'album' ? ((res as any).progress ?? null) : null;
    }
  } catch (e: any) {
    if (more) toast.error(friendlyError(e, t));
    else error.value = e?.message ?? 'error';
  } finally {
    loading.value = false;
  }
}

const hasMore = computed(() => items.value.length > 0 && items.value.length < total.value);

onMounted(load);

/** Plays the whole (loaded) collection from the first track. */
function playAll(): void {
  const valid = items.value.filter((i) => i.trackId && i.title);
  if (valid.length) void player.playList(valid, 0);
}

/** Resumes an album/audiobook from the saved position (chapter + offset). */
function continuePlay(): void {
  const p = progress.value;
  if (!p) return;
  const valid = items.value.filter((i) => i.trackId && i.title);
  const idx = valid.findIndex((x) => x.trackId === p.trackId);
  if (idx >= 0) void player.playList(valid, idx, p.positionSec);
}

function onPlay(item: MusicItem): void {
  if (!item.trackId) return;
  const valid = items.value.filter((i) => i.trackId && i.title);
  const idx = valid.findIndex((x) => x === item || (x.id === item.id && x.trackId === item.trackId));
  void player.playList(valid, Math.max(0, idx));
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
    <header class="detail-head">
      <div v-if="cover" class="head-bg" :style="{ backgroundImage: 'url(' + cover + ')' }" aria-hidden="true" />
      <div class="head-fade" aria-hidden="true" />

      <div class="head-top">
        <RouterLink to="/music" class="glass-btn" :aria-label="t('nav.music')">
          <ArrowLeft :size="20" aria-hidden="true" />
        </RouterLink>
        <button type="button" class="glass-btn" :aria-label="t('common.refresh')" :disabled="loading" @click="load()">
          <RotateCw :size="18" aria-hidden="true" />
        </button>
      </div>

      <CoverArt :src="cover" :alt="headerTitle" class="detail-cover" />
      <h2 v-if="headerTitle" class="title">{{ headerTitle }}</h2>

      <div class="head-actions">
        <span v-if="total" class="muted small count">{{ items.length }} / {{ total }}</span>
        <span class="spacer" />
        <button
          v-if="progress"
          type="button"
          class="btn sm continue-btn"
          :disabled="loading"
          @click="continuePlay"
        >
          <RotateCw :size="14" aria-hidden="true" /> {{ t('music.continue') }} · {{ formatTime(progress.positionSec) }}
        </button>
        <button
          type="button"
          class="big-play"
          :disabled="!items.length || loading"
          :aria-label="t('common.play')"
          @click="playAll"
        >
          <Play :size="24" fill="currentColor" aria-hidden="true" />
        </button>
      </div>

      <label v-if="items.length > 8" class="find">
        <Search :size="16" class="find-icon" aria-hidden="true" />
        <input id="find-on-page" name="find-on-page" v-model="query" type="search" :placeholder="t('music.findOnPage')" :aria-label="t('music.findOnPage')" />
      </label>
    </header>

    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="load" />
    <SkeletonList v-if="loading" :rows="8" />

    <template v-if="!loading && !error">
      <TrackList v-if="visibleItems.length" :items="visibleItems" @play="onPlay" @queue="onQueue" @like="onLike" />
      <EmptyState v-else :message="query ? t('music.noMatches') : t('music.emptySection')" />
      <button v-if="hasMore" type="button" class="btn sm load-more" :disabled="loading" @click="load(true)">{{ t('common.loadMore') }}</button>
    </template>
  </div>
</template>

<style scoped>
.detail-head {
  position: relative;
  overflow: hidden;
  isolation: isolate;
  width: 100%;
  max-width: 64rem;
  margin-inline: auto;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  padding: var(--space-4) var(--space-5) var(--space-5);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
}
/* Cover-driven header wash, fading into the page background. */
.head-bg {
  position: absolute;
  inset: -30%;
  z-index: -2;
  background-size: cover;
  background-position: center;
  filter: blur(3rem) saturate(1.3);
  opacity: 0.5;
  pointer-events: none;
}
.head-fade {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--color-background) 30%, transparent),
    color-mix(in srgb, var(--color-background) 94%, transparent) 88%
  );
  pointer-events: none;
}
.head-top {
  display: flex;
  justify-content: space-between;
  width: 100%;
}
/* Frosted round buttons over the cover wash (always dark glass, as in WiiM Home). */
.glass-btn {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  display: inline-grid;
  place-items: center;
  background: rgb(20 20 24 / 0.38);
  border: 1px solid rgb(255 255 255 / 0.22);
  color: #fff;
  text-decoration: none;
  cursor: pointer;
  backdrop-filter: blur(0.75rem);
  -webkit-backdrop-filter: blur(0.75rem);
  transition: background var(--motion-fast) var(--ease-standard), transform var(--motion-fast) var(--ease-standard);
}
.glass-btn:hover:not(:disabled) {
  background: rgb(20 20 24 / 0.55);
}
.glass-btn:active:not(:disabled) {
  transform: scale(0.94);
}
.glass-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.detail-cover {
  width: min(100%, 16rem);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-md);
}
.title {
  font-size: var(--text-2xl);
  line-height: 1.2;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
  text-align: center;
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
.count {
  font-variant-numeric: tabular-nums;
}
.big-play {
  width: 3.5rem;
  height: 3.5rem;
  border-radius: 50%;
  border: none;
  background: var(--color-accent);
  color: var(--color-accent-contrast);
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  box-shadow: var(--shadow-md);
  transition: transform var(--motion-fast) var(--ease-standard), opacity var(--motion-fast) var(--ease-standard);
}
.big-play:hover:not(:disabled) {
  transform: scale(1.05);
}
.big-play:active:not(:disabled) {
  transform: scale(0.95);
}
.big-play:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.find {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  background: color-mix(in srgb, var(--color-text-primary) 7%, transparent);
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
  /* 16px minimum: iOS Safari auto-zooms focused inputs below this size. */
  font-size: 1rem;
  height: 2.5rem;
}
.find input:focus {
  outline: none;
}
.find:focus-within {
  border-color: var(--color-accent);
}
.small {
  font-size: var(--text-xs);
}
.load-more {
  align-self: flex-start;
}
@media (max-width: 39.9375rem) {
  .detail-head {
    padding: var(--space-3) var(--space-4) var(--space-4);
  }
  .detail-cover {
    width: min(100%, 15rem);
  }
  .title {
    font-size: var(--text-xl);
  }
}
</style>
