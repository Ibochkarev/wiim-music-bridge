<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { Music as MusicIcon } from 'lucide-vue-next';
import { api } from '../services/api';
import type { DiscoveryResponse, MusicItem } from '../types/api';
import { usePlayer } from '../composables/usePlayer';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import TrackList from '../components/music/TrackList.vue';
import ItemGrid from '../components/music/ItemGrid.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import SkeletonList from '../components/ui/SkeletonList.vue';
import SkeletonGrid from '../components/ui/SkeletonGrid.vue';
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
type GenreSub = { id: string; title: string; presetId: string | null };
type GenreGroup = { id: string; title: string; presetId: string | null; subs: GenreSub[] };
const genres = ref<GenreGroup[]>([]);
/** Only genres/subs that map to a playable wave station. */
const playableGenres = computed(() =>
  genres.value
    .map((g) => ({ ...g, subs: g.subs.filter((s) => s.presetId) }))
    .filter((g) => g.presetId || g.subs.length > 0),
);
const wave = ref<MusicItem[]>([]);
const waveStation = ref<string | undefined>(undefined);
const wavePresets = ref<Array<{ id: string; title: string; color?: string | null; icon?: string | null }>>([]);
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
    liked.value = data.liked.items.map((i: MusicItem) => ({ ...i, liked: true }));
    likedTotal.value = data.liked.total;
    albums.value = data.albums.items;
    artists.value = data.artists.items;
    playlists.value = data.playlists.items;
    history.value = data.history.items;
  });

const loadDiscovery = () =>
  guard(async () => {
    discovery.value = await api.discovery();
    // Genres are a bonus section: never fail the whole tab because of them.
    try {
      genres.value = (await api.genres()).genres;
    } catch {
      genres.value = [];
    }
  });

/** Play a genre/subgenre by switching to the Wave tab on its station. */
function playGenre(presetId: string): void {
  tab.value = 'wave';
  selectStation(presetId);
}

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
    toast.error(friendlyError(e, t));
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
    toast.error(friendlyError(e, t));
  }
}

function onWavePlay(item: MusicItem): void {
  const station = waveStation.value ?? 'user:onyourwave';
  const valid = wave.value.filter((i) => i.trackId && i.title).map((i) => ({ ...i, waveStation: station }));
  const idx = valid.findIndex((x) => x.id === item.id && x.trackId === item.trackId);
  if (idx >= 0) void player.playList(valid as any, idx);
}
function onWaveQueue(item: MusicItem): void {
  void player.addToQueue({ ...item, waveStation: waveStation.value ?? 'user:onyourwave' } as any);
}

/** Plays the clicked track with its list context queued (Next walks the list). */
function playFrom(list: MusicItem[]) {
  return (item: MusicItem): void => {
    const valid = list.filter((i) => i.trackId && i.title);
    const idx = valid.findIndex((x) => x === item || (x.id === item.id && x.trackId === item.trackId));
    if (idx >= 0) void player.playList(valid as any, idx);
  };
}
function onLikedPlay(item: MusicItem): void {
  playFrom(liked.value)(item);
}
function onHistoryPlay(item: MusicItem): void {
  playFrom(history.value)(item);
}
function onChartPlay(item: MusicItem): void {
  playFrom(discovery.value?.chart ?? [])(item);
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

watch(tab, (value) => {
  if (value === 'collection') void loadCollection();
  if (value === 'discovery') void loadDiscovery();
  if (value === 'wave') void loadWave();
});

onMounted(loadCollection);
</script>

<template>
  <div class="stack narrow">
    <div class="tabs" role="tablist">
      <button type="button" class="btn sm" :class="{ primary: tab === 'collection' }" role="tab" :aria-selected="tab === 'collection'" @click="tab = 'collection'">{{ t('music.collection') }}</button>
      <button type="button" class="btn sm" :class="{ primary: tab === 'discovery' }" role="tab" :aria-selected="tab === 'discovery'" @click="tab = 'discovery'">{{ t('music.discovery') }}</button>
      <button type="button" class="btn sm" :class="{ primary: tab === 'wave' }" role="tab" :aria-selected="tab === 'wave'" @click="tab = 'wave'">{{ t('music.wave') }}</button>
    </div>

    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="tab === 'collection' ? loadCollection() : tab === 'discovery' ? loadDiscovery() : loadWave()" />
    <!-- Per-tab skeletons mirror each tab's section structure so the swap
         to real content does not change the page height abruptly. -->
    <template v-if="loading">
      <template v-if="tab === 'collection'">
        <section>
          <h2 class="section-title skeleton-heading" aria-hidden="true" />
          <SkeletonList :rows="4" />
        </section>
        <section v-for="n in 3" :key="n">
          <h2 class="section-title skeleton-heading" aria-hidden="true" />
          <SkeletonGrid scroll :cards="5" />
        </section>
        <section>
          <h2 class="section-title skeleton-heading" aria-hidden="true" />
          <SkeletonList :rows="4" />
        </section>
      </template>
      <template v-else-if="tab === 'discovery'">
        <section>
          <h2 class="section-title skeleton-heading" aria-hidden="true" />
          <SkeletonGrid scroll :cards="5" />
        </section>
        <section>
          <h2 class="section-title skeleton-heading" aria-hidden="true" />
          <SkeletonGrid :cards="8" />
        </section>
        <section>
          <h2 class="section-title skeleton-heading" aria-hidden="true" />
          <SkeletonList :rows="6" />
        </section>
      </template>
      <template v-else>
        <div class="skeleton-chips" aria-hidden="true">
          <div v-for="n in 5" :key="n" class="skeleton chip" />
        </div>
        <SkeletonList :rows="8" />
      </template>
    </template>

    <template v-if="tab === 'collection' && !loading && !error">
      <section>
        <h2 class="section-title">{{ t('music.likedTracks') }} <span class="muted count">{{ liked.length }} / {{ likedTotal }}</span></h2>
        <TrackList v-if="liked.length" :items="liked" @play="onLikedPlay" @queue="onQueue" @like="onLike" />
        <EmptyState v-else :message="t('music.emptySection')" />
        <button v-if="hasMoreLiked" type="button" class="btn sm" @click="loadMoreLiked">{{ t('common.loadMore') }}</button>
      </section>
      <section>
        <h2 class="section-title">{{ t('music.likedAlbums') }}</h2>
        <ItemGrid v-if="albums.length" :items="albums" scroll />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
      <section>
        <h2 class="section-title">{{ t('music.likedArtists') }}</h2>
        <ItemGrid v-if="artists.length" :items="artists" scroll />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
      <section>
        <h2 class="section-title">{{ t('music.myPlaylists') }}</h2>
        <ItemGrid v-if="playlists.length" :items="playlists" scroll />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
      <section>
        <h2 class="section-title">{{ t('music.history') }}</h2>
        <TrackList v-if="history.length" :items="history" @play="onHistoryPlay" @queue="onQueue" @like="onLike" />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
    </template>

    <template v-if="tab === 'discovery' && !loading && discovery">
      <section>
        <h2 class="section-title">{{ t('music.madeForYou') }}</h2>
        <ItemGrid v-if="discovery.personal.length" :items="discovery.personal" scroll />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
      <section>
        <h2 class="section-title">{{ t('music.newReleases') }}</h2>
        <ItemGrid v-if="discovery.newReleases.length" :items="discovery.newReleases" />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
      <section>
        <h2 class="section-title">{{ t('music.chart') }}</h2>
        <TrackList v-if="discovery.chart.length" :items="discovery.chart" @play="onChartPlay" @queue="onQueue" @like="onLike" />
        <EmptyState v-else :message="t('music.emptySection')" />
      </section>
      <section v-if="playableGenres.length">
        <h2 class="section-title">{{ t('music.genres') }}</h2>
        <div v-for="g in playableGenres" :key="g.id" class="genre-group">
          <button v-if="g.presetId" type="button" class="genre-head" @click="playGenre(g.presetId)">{{ g.title }}</button>
          <h3 v-else class="genre-head-static">{{ g.title }}</h3>
          <div v-if="g.subs.length" class="genre-chips">
            <button
              v-for="s in g.subs"
              :key="s.id"
              type="button"
              class="btn sm"
              @click="s.presetId && playGenre(s.presetId)"
            >
              {{ s.title }}
            </button>
          </div>
        </div>
      </section>
    </template>

    <template v-if="tab === 'wave' && !loading && !error">
      <div class="wave-bar">
        <div class="wave-strip scroll-fade" role="listbox" :aria-label="t('music.wave')">
          <button type="button" class="wave-chip" :class="{ active: !waveStation }" role="option" :aria-selected="!waveStation" @click="selectStation(undefined)">
            <span class="wave-avatar default" aria-hidden="true"><MusicIcon :size="16" /></span>
            <span class="wave-name">{{ t('music.wave') }}</span>
          </button>
          <button
            v-for="(preset, index) in wavePresets"
            :key="preset.id"
            type="button"
            class="wave-chip"
            :class="{ active: waveStation === preset.id }"
            role="option"
            :aria-selected="waveStation === preset.id"
            :style="{ '--station-color': preset.color || 'var(--color-accent)' }"
            @click="selectStation(preset.id)"
          >
            <span class="wave-avatar" aria-hidden="true">
              <img v-if="preset.icon && index < 40" :src="preset.icon" alt="" loading="lazy" referrerpolicy="no-referrer" />
              <span v-else class="wave-initial">{{ preset.title.slice(0, 1) }}</span>
            </span>
            <span class="wave-name">{{ preset.title }}</span>
          </button>
        </div>
        <button type="button" class="btn sm shake" :disabled="shaking" @click="shake">{{ t('music.shake') }}</button>
      </div>
      <TrackList v-if="wave.length" :items="wave" @play="onWavePlay" @queue="onWaveQueue" @like="onLike" />
      <EmptyState v-else :message="t('music.emptySection')" />
    </template>
  </div>
</template>

<style scoped>
/* Skeleton section headings/chips match the real titles and wave chips. */
.skeleton-heading {
  width: 30%;
  height: 1.25rem;
  margin-bottom: var(--space-3);
}
.skeleton-chips {
  display: flex;
  gap: var(--space-2);
  overflow: hidden;
  margin-bottom: var(--space-4);
}
.skeleton-chips .chip {
  flex: 0 0 auto;
  width: 8rem;
  height: 2.25rem;
  border-radius: var(--radius-full);
}
.genre-group {
  margin-bottom: var(--space-4);
}
.genre-head,
.genre-head-static {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 0 0 var(--space-2);
  padding: 0;
}
button.genre-head {
  border: none;
  background: none;
  cursor: pointer;
  text-align: left;
}
button.genre-head:hover {
  color: var(--color-accent-text);
}
.genre-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.tabs {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.wave-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.wave-strip {
  display: flex;
  gap: var(--space-2);
  overflow-x: auto;
  padding: var(--space-1) 0 var(--space-2);
  flex: 1;
  scroll-snap-type: x proximity;
}
.wave-chip {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3) var(--space-1) var(--space-1);
  border-radius: var(--radius-full);
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-secondary);
  min-height: 2.75rem;
  scroll-snap-align: start;
}
.wave-chip:hover {
  background: var(--color-surface-hover);
}
.wave-chip.active {
  border-color: var(--color-accent);
  color: var(--color-text-primary);
  background: var(--color-surface-secondary);
}
.wave-avatar {
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: var(--station-color, var(--color-surface-secondary));
  color: #fff;
  flex: 0 0 auto;
  font-size: var(--text-xs);
  font-weight: 700;
}
.wave-avatar.default {
  background: var(--color-accent);
}
.wave-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.wave-chip.active .wave-avatar {
  box-shadow: 0 0 0 2px var(--color-accent);
}
.wave-name {
  white-space: nowrap;
  font-size: var(--text-sm);
}
.shake {
  flex: 0 0 auto;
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
