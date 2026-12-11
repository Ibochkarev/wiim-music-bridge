<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Play } from 'lucide-vue-next';
import { api } from '../services/api';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import CoverArt from '../components/ui/CoverArt.vue';
import SkeletonGrid from '../components/ui/SkeletonGrid.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import ErrorState from '../components/ui/ErrorState.vue';

interface Station {
  id: string;
  name: string;
  cover: string | null;
  icon: string | null;
  categories: Array<{ id: string; name: string }>;
  playable: boolean;
}
interface Podcast {
  id: string;
  name: string;
  description: string;
  cover: string | null;
}

const router = useRouter();
const { t } = useI18n();
const toast = useToast();

const tab = ref<'stations' | 'podcasts'>('stations');
const stations = ref<Station[]>([]);
const categories = ref<Array<{ id: string; name: string }>>([]);
const podcasts = ref<Podcast[]>([]);
const category = ref('');
const loading = ref(false);
const error = ref<string | null>(null);

async function loadStations(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    const data: any = await api.radiorecordStations(category.value);
    stations.value = data.items;
    categories.value = data.categories || [];
  } catch (e: any) {
    error.value = e?.message ?? 'error';
  } finally {
    loading.value = false;
  }
}

async function loadPodcasts(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    const data: any = await api.radiorecordPodcasts();
    podcasts.value = data.items;
  } catch (e: any) {
    error.value = e?.message ?? 'error';
  } finally {
    loading.value = false;
  }
}

async function play(station: Station): Promise<void> {
  try {
    await api.playRadio({ provider: 'radiorecord', id: `station:${station.id}`, title: station.name, mime: 'audio/aac', cover: station.cover });
    toast.success(station.name);
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  }
}

function selectCategory(id: string): void {
  category.value = id;
  void loadStations();
}

function switchTab(value: 'stations' | 'podcasts'): void {
  tab.value = value;
  if (value === 'stations') void loadStations();
  else void loadPodcasts();
}

onMounted(loadStations);
</script>

<template>
  <div class="stack">
    <div class="row tabs" role="tablist">
      <button type="button" class="btn sm" :class="{ primary: tab === 'stations' }" role="tab" :aria-selected="tab === 'stations'" @click="switchTab('stations')">
        {{ t('radiorecord.stations') }}
      </button>
      <button type="button" class="btn sm" :class="{ primary: tab === 'podcasts' }" role="tab" :aria-selected="tab === 'podcasts'" @click="switchTab('podcasts')">
        {{ t('radiorecord.podcasts') }}
      </button>
    </div>

    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="tab === 'stations' ? loadStations() : loadPodcasts()" />

    <template v-if="tab === 'stations' && !error">
      <div class="row chips">
        <button type="button" class="btn sm" :class="{ primary: category === '' }" @click="selectCategory('')">{{ t('lossless.all') }}</button>
        <button v-for="c in categories" :key="c.id" type="button" class="btn sm" :class="{ primary: category === c.id }" @click="selectCategory(c.id)">
          {{ c.name }}
        </button>
      </div>

      <SkeletonGrid v-if="loading" :cards="8" />
      <EmptyState v-else-if="!stations.length" :message="t('music.emptySection')" />
      <div class="grid">
        <article v-for="station in stations" :key="station.id" class="card station">
          <CoverArt :src="station.icon || station.cover" :alt="station.name" />
          <div class="meta">
            <span class="name">{{ station.name }}</span>
            <span class="muted small">{{ station.categories.map((c) => c.name).slice(0, 2).join(' · ') || 'AAC' }}</span>
          </div>
          <button type="button" class="btn sm primary" :disabled="!station.playable" :title="station.playable ? '' : t('radiorecord.hlsOnly')" @click="play(station)">
            <Play :size="14" aria-hidden="true" />
            {{ t('lossless.play') }}
          </button>
        </article>
      </div>
    </template>

    <template v-if="tab === 'podcasts' && !error">
      <SkeletonGrid v-if="loading" :cards="6" />
      <EmptyState v-else-if="!podcasts.length" :message="t('music.emptySection')" />
      <div class="grid">
        <RouterLink v-for="podcast in podcasts" :key="podcast.id" :to="`/radiorecord/podcast/${podcast.id}`" class="card podcast">
          <CoverArt :src="podcast.cover" :alt="podcast.name" />
          <span class="name">{{ podcast.name }}</span>
          <span class="muted small clamp">{{ podcast.description }}</span>
        </RouterLink>
      </div>
    </template>
  </div>
</template>

<style scoped>
.tabs,
.chips {
  gap: var(--space-2);
  flex-wrap: wrap;
}
.station {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.podcast {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  color: var(--color-text-primary);
}
.podcast:hover {
  text-decoration: none;
  background: var(--color-surface-hover);
}
.meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.name {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.small {
  font-size: var(--text-xs);
}
.clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
