<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { Play } from 'lucide-vue-next';
import { api } from '../services/api';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import CoverArt from '../components/ui/CoverArt.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import ErrorState from '../components/ui/ErrorState.vue';
import SkeletonList from '../components/ui/SkeletonList.vue';

interface Episode {
  id: string;
  podcastId: string;
  title: string;
  artist: string;
  cover: string | null;
  createdAt: string | null;
  stream: string;
}

const route = useRoute();
const { t } = useI18n();
const toast = useToast();

const podcastId = String(route.params.id);
const episodes = ref<Episode[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);

async function load(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    const data: any = await api.radiorecordPodcast(podcastId);
    episodes.value = data.items;
  } catch (e: any) {
    error.value = e?.message ?? 'error';
  } finally {
    loading.value = false;
  }
}

async function play(episode: Episode): Promise<void> {
  try {
    await api.playRadio({ provider: 'radiorecord', id: `episode:${episode.podcastId}:${episode.id}`, title: episode.title, mime: 'audio/mpeg', cover: episode.cover });
    toast.success(episode.title);
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  }
}

onMounted(load);
</script>

<template>
  <div class="stack narrow">
    <RouterLink to="/radiorecord" class="muted small back">← {{ t('radiorecord.podcasts') }}</RouterLink>
    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="load" />
    <SkeletonList v-if="loading" variant="row" :rows="8" />
    <EmptyState v-else-if="!episodes.length && !error" :message="t('music.emptySection')" />

    <ul class="episodes">
      <li v-for="episode in episodes" :key="episode.id" class="episode">
        <CoverArt :src="episode.cover" :alt="episode.title" class="art" />
        <div class="meta">
          <span class="title">{{ episode.title }}</span>
          <span class="muted small">{{ episode.artist }}<template v-if="episode.createdAt"> · {{ episode.createdAt.slice(0, 10) }}</template></span>
        </div>
        <button type="button" class="btn sm primary" @click="play(episode)">
          <Play :size="14" aria-hidden="true" />
          {{ t('lossless.play') }}
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.back {
  text-decoration: none;
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  min-height: 2.75rem;
  padding: 0 var(--space-2);
  margin-left: calc(-1 * var(--space-2));
  border-radius: var(--radius-md);
}
.back:hover {
  color: var(--color-text-primary);
}
.episodes {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.episode {
  display: grid;
  grid-template-columns: 2.75rem minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2);
  border-radius: var(--radius-md);
}
.episode:hover {
  background: var(--color-surface-hover);
}
.art {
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
.small {
  font-size: var(--text-xs);
}
</style>
