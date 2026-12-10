<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../services/api';
import type { MusicItem } from '../types/api';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import TrackList from '../components/music/TrackList.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import SkeletonList from '../components/ui/SkeletonList.vue';
import ErrorState from '../components/ui/ErrorState.vue';

const props = defineProps<{ kind: 'album' | 'artist' | 'playlist'; id?: string; owner?: string; playlistKind?: string }>();

const route = useRoute();
const { t } = useI18n();
const player = usePlayer();
const toast = useToast();

const title = ref('');
const items = ref<MusicItem[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref<string | null>(null);

const headerTitle = computed(() => title.value || String(route.query.title || '') || props.id || '');

async function load(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    const res =
      props.kind === 'album'
        ? await api.album(props.id!)
        : props.kind === 'artist'
          ? await api.artist(props.id!)
          : await api.playlist(props.owner!, props.playlistKind!);
    items.value = res.items;
    total.value = res.total;
    title.value = (res as any).title || '';
  } catch (e: any) {
    error.value = e?.message ?? 'error';
  } finally {
    loading.value = false;
  }
}

onMounted(load);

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
    toast.error(e?.message ?? 'error');
  }
}
</script>

<template>
  <div class="stack">
    <header class="row head">
      <h2 class="title">{{ headerTitle }}</h2>
      <span class="muted small">{{ items.length }} / {{ total }}</span>
    </header>

    <ErrorState v-if="error" :message="error" :retry-label="t('common.retry')" @retry="load" />
    <SkeletonList v-if="loading" :rows="8" />

    <template v-if="!loading && !error">
      <TrackList v-if="items.length" :items="items" @play="onPlay" @queue="onQueue" @like="onLike" />
      <EmptyState v-else :message="t('music.emptySection')" />
    </template>
  </div>
</template>

<style scoped>
.head {
  justify-content: space-between;
  align-items: baseline;
}
.title {
  font-size: var(--text-xl);
}
.small {
  font-size: var(--text-xs);
}
</style>
