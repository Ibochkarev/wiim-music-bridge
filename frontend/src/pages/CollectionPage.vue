<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../services/api';
import type { MusicItem } from '../types/api';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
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

const headerTitle = computed(() => title.value || String(route.query.title || ''));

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

/** Plays the whole collection from the first track. */
function playAll(): void {
  if (items.value.length) void player.playNow(items.value[0]);
}

function onPlay(item: MusicItem): void {
  if (item.trackId) void player.playNow(item);
}
function onQueue(item: MusicItem): void {
  if (item.trackId) void player.addToQueue(item);
}
async function onLike(item: MusicItem): Promise<void> {
  if (!item.trackId) return;
  try {
    await api.likeTrack(item.trackId);
    toast.success(`${item.title} ♥`);
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}
</script>

<template>
  <div class="stack">
    <RouterLink to="/music" class="muted small back">← {{ t('nav.music') }}</RouterLink>

    <header class="detail-head">
      <CoverArt :src="cover" :alt="headerTitle" class="detail-cover" />
      <div class="detail-meta">
        <h2 v-if="headerTitle" class="title">{{ headerTitle }}</h2>
        <span v-if="total" class="muted small">{{ items.length }} / {{ total }}</span>
        <button type="button" class="btn primary play-all" :disabled="!items.length" @click="playAll">{{ t('common.play') }}</button>
      </div>
    </header>

    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="load" />
    <SkeletonList v-if="loading" :rows="8" />

    <template v-if="!loading && !error">
      <TrackList v-if="items.length" :items="items" @play="onPlay" @queue="onQueue" @like="onLike" />
      <EmptyState v-else :message="t('music.emptySection')" />
      <button v-if="hasMore" type="button" class="btn sm load-more" :disabled="loading" @click="load(true)">{{ t('common.loadMore') }}</button>
    </template>
  </div>
</template>

<style scoped>
.detail-head {
  display: flex;
  gap: var(--space-4);
  align-items: center;
}
.detail-cover {
  width: 7rem;
  flex: 0 0 auto;
}
.detail-meta {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}
.title {
  font-size: var(--text-xl);
  overflow-wrap: anywhere;
}
.play-all {
  align-self: flex-start;
  margin-top: var(--space-2);
}
.small {
  font-size: var(--text-xs);
}
.back {
  align-self: flex-start;
  text-decoration: none;
}
.back:hover {
  text-decoration: underline;
}
.load-more {
  align-self: flex-start;
}
</style>
