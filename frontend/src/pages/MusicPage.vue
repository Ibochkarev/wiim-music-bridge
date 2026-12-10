<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../services/api';
import type { DiscoveryResponse, MusicItem } from '../types/api';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import TrackList from '../components/music/TrackList.vue';
import ItemGrid from '../components/music/ItemGrid.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import SkeletonList from '../components/ui/SkeletonList.vue';
import ErrorState from '../components/ui/ErrorState.vue';

type Tab = 'collection' | 'discovery' | 'wave';

const { t } = useI18n();
const player = usePlayer();
const toast = useToast();

const tab = ref<Tab>('collection');
const loading = ref(false);
const error = ref<string | null>(null);

// Collection
const liked = ref<MusicItem[]>([]);
const likedTotal = ref(0);
const albums = ref<MusicItem[]>([]);
const artists = ref<MusicItem[]>([]);
const playlists = ref<MusicItem[]>([]);
const history = ref<MusicItem[]>([]);

// Discovery / wave
const discovery = ref<DiscoveryResponse | null>(null);
const wave = ref<MusicItem[]>([]);
const waveStation = ref<string | undefined>(undefined);
const wavePresets = ref<Array<{ id: string; title: string }>>([]);
const shaking = ref(false);

const hasMoreLiked = computed(() => liked.value.length < likedTotal.value);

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

const loadCollection = () =>
  guard(async () => {
    // One backend call for all Collection sections (single adapter process).
    const data = await api.collection();
    liked.value = data.liked.items;
    likedTotal.value = data.liked.total;
    albums.value = data.albums.items;
    artists.value = data.artists.items;
    playlists.value = data.playlists.items;
    history.value = data.history.items;
  });

const loadDiscovery = () =>
  guard(async () => {
    discovery.value = await api.discovery();
  });

const loadWave = () =>
  guard(async () => {
    const [tracks, presets] = await Promise.all([
      api.wave(waveStation.value, 25),
      wavePresets.value.length ? Promise.resolve(null) : api.wavePresets(),
    ]);
    wave.value = tracks.items;
    if (presets) wavePresets.value = presets.items;
  });

/** Switch the wave station ("Моя волна" when undefined). */
function selectStation(id?: string): void {
  waveStation.value = id;
  void loadWave();
}

/** "Shake" reshuffles the wave on the provider side. */
async function shake(): Promise<void> {
  shaking.value = true;
  try {
    await api.shakeWave();
    waveStation.value = undefined;
    wave.value = (await api.wave(undefined, 25)).items;
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  } finally {
    shaking.value = false;
  }
}

async function loadMoreLiked(): Promise<void> {
  try {
    const res = await api.liked(liked.value.length, 25);
    liked.value.push(...res.items);
    likedTotal.value = res.total;
  } catch (e: any) {
    toast.error(e?.message ?? 'error');
  }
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
    toast.error(e?.message ?? 'error');
  }
}

watch(tab, (value) => {
  if (value === 'collection') void loadCollection();
  if (value === 'discovery') void loadDiscovery();
  if (value === 'wave') void loadWave();
});

onMounted(loadCollection);
</script>

<template>
  <div class="stack">
    <div class="tabs" role="tablist">
      <button type="button" class="btn sm" :class="{ primary: tab === 'collection' }" role="tab" :aria-selected="tab === 'collection'" @click="tab = 'collection'">{{ t('music.collection') }}</button>
      <button type="button" class="btn sm" :class="{ primary: tab === 'discovery' }" role="tab" :aria-selected="tab === 'discovery'" @click="tab = 'discovery'">{{ t('music.discovery') }}</button>
      <button type="button" class="btn sm" :class="{ primary: tab === 'wave' }" role="tab" :aria-selected="tab === 'wave'" @click="tab = 'wave'">{{ t('music.wave') }}</button>
    </div>

    <ErrorState v-if="error" :message="error" :retry-label="t('common.retry')" @retry="tab === 'collection' ? loadCollection() : tab === 'discovery' ? loadDiscovery() : loadWave()" />
    <SkeletonList v-if="loading" :rows="8" />

    <template v-if="tab === 'collection' && !loading">
      <section>
        <h2 class="section-title">{{ t('music.likedTracks') }} <span class="muted count">{{ liked.length }} / {{ likedTotal }}</span></h2>
        <TrackList v-if="liked.length" :items="liked" @play="onPlay" @queue="onQueue" @like="onLike" />
        <EmptyState v-else :message="t('music.emptySection')" />
        <button v-if="hasMoreLiked" type="button" class="btn sm" @click="loadMoreLiked">{{ t('common.loadMore') }}</button>
      </section>
      <section>
        <h2 class="section-title">{{ t('music.likedAlbums') }}</h2>
        <ItemGrid v-if="albums.length" :items="albums" />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
      <section>
        <h2 class="section-title">{{ t('music.likedArtists') }}</h2>
        <ItemGrid v-if="artists.length" :items="artists" />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
      <section>
        <h2 class="section-title">{{ t('music.myPlaylists') }}</h2>
        <ItemGrid v-if="playlists.length" :items="playlists" />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
      <section>
        <h2 class="section-title">{{ t('music.history') }}</h2>
        <TrackList v-if="history.length" :items="history" @play="onPlay" @queue="onQueue" @like="onLike" />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
    </template>

    <template v-if="tab === 'discovery' && !loading && discovery">
      <section>
        <h2 class="section-title">{{ t('music.madeForYou') }}</h2>
        <ItemGrid v-if="discovery.personal.length" :items="discovery.personal" />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
      <section>
        <h2 class="section-title">{{ t('music.newReleases') }}</h2>
        <ItemGrid v-if="discovery.newReleases.length" :items="discovery.newReleases" />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
      <section>
        <h2 class="section-title">{{ t('music.chart') }}</h2>
        <TrackList v-if="discovery.chart.length" :items="discovery.chart" @play="onPlay" @queue="onQueue" @like="onLike" />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
    </template>

    <template v-if="tab === 'wave' && !loading">
      <div class="row wave-controls">
        <label class="visually-hidden" for="wave-station">{{ t('music.wave') }}</label>
        <select id="wave-station" class="input wave-select" :value="waveStation ?? ''" @change="selectStation((($event.target as HTMLSelectElement).value) || undefined)">
          <option value="">{{ t('music.wave') }}</option>
          <option v-for="preset in wavePresets" :key="preset.id" :value="preset.id">{{ preset.title }}</option>
        </select>
        <button type="button" class="btn sm" :disabled="shaking" @click="shake">{{ t('music.shake') }}</button>
      </div>
      <TrackList v-if="wave.length" :items="wave" @play="onPlay" @queue="onQueue" @like="onLike" />
      <EmptyState v-else :message="t('music.emptySection')" />
    </template>
  </div>
</template>

<style scoped>
.tabs {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.wave-controls {
  gap: var(--space-2);
}
.wave-select {
  max-width: 22rem;
}
.count {
  font-size: var(--text-sm);
  font-weight: 400;
}
section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
</style>
