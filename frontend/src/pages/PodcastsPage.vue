<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import { Play, Plus, RotateCw, Trash2 } from 'lucide-vue-next';
import { api } from '../services/api';
import { useToast } from '../composables/useToast';
import { useI18n } from '../i18n';
import { friendlyError } from '../utils/errors';
import { formatTime } from '../utils/format';
import CoverArt from '../components/ui/CoverArt.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import SkeletonList from '../components/ui/SkeletonList.vue';
import SkeletonGrid from '../components/ui/SkeletonGrid.vue';
import ErrorState from '../components/ui/ErrorState.vue';

const { t, locale } = useI18n();
const toast = useToast();

const shows = ref<any[]>([]);
const selected = ref<any | null>(null);
const episodes = ref<any[]>([]);
const episodesTotal = ref(0);
const loading = ref(false);
const loadingEpisodes = ref(false);
const error = ref<any>(null);
const episodesError = ref<any>(null);
const feedUrlInput = ref('');
const addingFeed = ref(false);
const episodesSection = ref<HTMLElement | null>(null);

async function loadShows(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    const res = await api.podcasts();
    shows.value = res.items || [];
    if (shows.value.length && !selected.value) {
      await selectShow(shows.value[0]);
    }
  } catch (e: any) {
    error.value = e ?? 'error';
  } finally {
    loading.value = false;
  }
}

async function selectShow(show: any, more = false, scrollTo = false): Promise<void> {
  if (!more) {
    selected.value = show;
    episodes.value = [];
    episodesTotal.value = 0;
    episodesError.value = null;
  }
  loadingEpisodes.value = true;
  try {
    const res = await api.podcastEpisodes(show.id, more ? episodes.value.length : 0, 50);
    episodes.value = more ? [...episodes.value, ...(res.items || [])] : (res.items || []);
    episodesTotal.value = res.total || episodes.value.length;
    episodesError.value = null;
    if (!more) selected.value = show;
    if (scrollTo) {
      await nextTick();
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      episodesSection.value?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
  } catch (e: any) {
    if (more) toast.error(friendlyError(e, t));
    else episodesError.value = e ?? 'error';
  } finally {
    loadingEpisodes.value = false;
  }
}

const hasMore = () => episodes.value.length > 0 && episodes.value.length < episodesTotal.value;

async function playEpisode(ep: any, positionSec = 0): Promise<void> {
  try {
    await api.playRadio({
      provider: 'podcasts',
      id: ep.id,
      title: ep.title,
      mime: ep.mime || 'audio/mpeg',
      cover: selected.value?.cover ?? undefined,
      ...(positionSec > 0 ? { positionSec } : {}),
    });
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}

async function addFeed(): Promise<void> {
  const url = feedUrlInput.value.trim();
  if (!url || addingFeed.value) return;
  addingFeed.value = true;
  try {
    const res = await api.addPodcastFeed(url);
    toast.success(res.feed?.title || url);
    feedUrlInput.value = '';
    await loadShows();
    const added = shows.value.find((s) => s.id === res.feed?.id);
    if (added) await selectShow(added);
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  } finally {
    addingFeed.value = false;
  }
}

async function removeFeed(show: any): Promise<void> {
  try {
    await api.removePodcastFeed(show.id);
    if (selected.value?.id === show.id) {
      selected.value = null;
      episodes.value = [];
      episodesTotal.value = 0;
    }
    await loadShows();
    toast.success(show.title);
  } catch (e: any) {
    toast.error(friendlyError(e, t));
  }
}

function fmtDate(raw: string): string {
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? raw : new Intl.DateTimeFormat(locale.value === 'ru' ? 'ru-RU' : 'en-US', { dateStyle: 'medium' }).format(d);
}

onMounted(loadShows);
</script>

<template>
  <div class="stack narrow">
    <ErrorState v-if="error" :message="friendlyError(error, t)" :retry-label="t('common.retry')" @retry="loadShows" />
    <template v-else-if="loading">
      <SkeletonGrid :cards="5" />
      <SkeletonList variant="episode" :rows="6" />
    </template>
    <EmptyState v-else-if="!shows.length" :message="t('music.emptySection')" />

    <template v-else>
      <section>
        <h2 class="section-title">{{ t('nav.podcasts') }}</h2>
        <div class="row shows">
          <div v-for="show in shows" :key="show.id" class="show-wrap">
            <button
              type="button"
              class="show-card"
              :class="{ active: selected?.id === show.id }"
              :aria-pressed="selected?.id === show.id"
              @click="selectShow(show, false, true)"
            >
              <CoverArt :src="show.cover" :alt="show.title" class="show-cover" />
              <span class="show-title">{{ show.title }}</span>
              <span class="muted small">{{ show.episodeCount }}{{ show.bitrateKbps ? ` · ${show.bitrateKbps} kbps` : '' }}{{ show.custom ? ` · ${t('podcasts.customFeed')}` : '' }}{{ show.error ? ' · error' : '' }}</span>
            </button>
            <button
              v-if="show.custom"
              type="button"
              class="btn icon ghost remove-feed"
              :aria-label="t('podcasts.removeFeed')"
              :title="t('podcasts.removeFeed')"
              @click="removeFeed(show)"
            >
              <Trash2 :size="14" aria-hidden="true" />
            </button>
          </div>
        </div>
        <form class="row add-feed" @submit.prevent="addFeed">
          <input
            v-model="feedUrlInput"
            class="input"
            type="url"
            :placeholder="t('podcasts.feedUrlPlaceholder')"
            :aria-label="t('podcasts.addFeed')"
            autocomplete="off"
          />
          <button type="submit" class="btn sm" :disabled="addingFeed || !feedUrlInput.trim()">
            <Plus :size="14" aria-hidden="true" /> {{ t('podcasts.addFeed') }}
          </button>
        </form>
      </section>

      <section v-if="selected" ref="episodesSection" class="episodes-section">
        <h2 class="section-title">{{ selected.title }}</h2>
        <SkeletonList v-if="loadingEpisodes && !episodes.length" variant="episode" :rows="8" />
        <ErrorState v-else-if="episodesError" :message="friendlyError(episodesError, t)" :retry-label="t('common.retry')" @retry="selectShow(selected)" />
        <EmptyState v-else-if="!episodes.length && !loadingEpisodes" :message="t('music.emptySection')" />
        <ul v-else class="episodes">
          <li v-for="ep in episodes" :key="ep.id" class="episode">
            <button type="button" class="btn icon ghost play-btn" :aria-label="t('common.play')" @click="playEpisode(ep)">
              <Play :size="16" aria-hidden="true" />
            </button>
            <span class="ep-meta">
              <span class="ep-title">{{ ep.title }}</span>
              <span class="muted small">{{ ep.date ? fmtDate(ep.date) : '' }}{{ ep.durationSec ? ` · ${formatTime(ep.durationSec)}` : '' }}{{ ep.bitrateKbps ? ` · ${ep.bitrateKbps} kbps` : '' }}</span>
            </span>
            <button
              v-if="ep.progress?.positionSec >= 5"
              type="button"
              class="btn sm continue-chip"
              @click="playEpisode(ep, ep.progress.positionSec)"
            >
              <RotateCw :size="12" aria-hidden="true" /> {{ t('music.continue') }} · {{ formatTime(ep.progress.positionSec) }}
            </button>
          </li>
        </ul>
        <button v-if="hasMore()" type="button" class="btn sm load-more" :disabled="loadingEpisodes" @click="selectShow(selected, true)">
          <RotateCw :size="14" aria-hidden="true" /> {{ t('common.loadMore') }}
        </button>
      </section>
    </template>
  </div>
</template>

<style scoped>
.shows {
  gap: var(--space-3);
  flex-wrap: wrap;
}
.show-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  width: 10rem;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  color: var(--color-text-primary);
  text-align: left;
  cursor: pointer;
}
.show-card.active {
  border-color: var(--color-accent);
}
.show-cover {
  width: 100%;
}
.show-title {
  font-weight: 600;
  font-size: var(--text-sm);
  line-height: 1.35;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.episodes {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 64rem;
  margin-inline: auto;
}
.episode {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2);
  border-radius: var(--radius-md);
}
.episode:hover {
  background: var(--color-surface-hover);
}
.play-btn {
  flex: 0 0 auto;
  border-radius: 50%;
}
.ep-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.ep-title {
  font-weight: 550;
  font-size: var(--text-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.load-more {
  margin-top: var(--space-3);
}
.show-wrap {
  position: relative;
}
.remove-feed {
  position: absolute;
  top: var(--space-2);
  right: var(--space-2);
  z-index: 1;
  border-radius: 50%;
}
.add-feed {
  margin-top: var(--space-3);
  flex-wrap: nowrap;
  max-width: 36rem;
}
.add-feed .input {
  flex: 1;
  min-width: 0;
}
.continue-chip {
  margin-left: auto;
  flex: 0 0 auto;
}
.episodes-section {
  scroll-margin-top: var(--space-4);
}
</style>
