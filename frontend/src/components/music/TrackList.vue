<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { Heart, ListPlus, MoreHorizontal, Play, Radio } from 'lucide-vue-next';
import type { MusicItem } from '../../types/api';
import { ProviderId } from '../../types/enums';
import { formatTime } from '../../utils/format';
import { parseStreamUri } from '../../utils/stream-uri';
import { useI18n } from '../../i18n';
import { usePlayer } from '../../composables/usePlayer';
import CoverArt from '../ui/CoverArt.vue';

defineProps<{ items: MusicItem[]; radio?: boolean }>();
const emit = defineEmits<{ play: [MusicItem]; queue: [MusicItem]; like: [MusicItem]; radio: [MusicItem] }>();

/** Rows are clickable; make them keyboard-activatable too (Enter/Space on the row itself). */
function onRowKeydown(event: KeyboardEvent, item: MusicItem): void {
  if (event.target !== event.currentTarget) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    emit('play', item);
  }
}

const { t } = useI18n();
const { playback } = usePlayer();

/** Track and provider currently loaded on the renderer, parsed from its stream URI. */
const current = computed(() => parseStreamUri(playback.value?.track?.uri));

const isPlaying = computed(() => playback.value?.transport?.state === 'PLAYING');

/** @param {MusicItem} item */
function isCurrent(item: MusicItem): boolean {
  return Boolean(
    item.trackId &&
      current.value &&
      String(item.trackId) === current.value.trackId &&
      (item.provider || ProviderId.Yandex) === current.value.provider
  );
}

// One open row menu at a time; closed by clicking anywhere else.
const openMenu = ref<string | null>(null);
const dropUp = ref(false);

/**
 * Opens/closes the row menu and flips it up when there is no room below.
 * @param {string} id
 * @param {MouseEvent} event
 */
async function toggleMenu(id: string, event: MouseEvent): Promise<void> {
  if (openMenu.value === id) {
    openMenu.value = null;
    return;
  }
  // Capture synchronously: currentTarget is null after the await below.
  const current = event.currentTarget as HTMLElement | null;
  const wrap = current?.closest('.menu-wrap');
  const scroller = current?.closest('.content');
  openMenu.value = id;
  dropUp.value = false;
  await nextTick();
  const menu = wrap?.querySelector('.menu');
  if (menu) {
    // Flip up when the menu would be clipped by the scroll pane, not just the window:
    // on phones the pane ends above the mini player and tab bar.
    const limit = (scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight) - 8;
    dropUp.value = menu.getBoundingClientRect().bottom > limit;
  }
}
function closeMenu(): void {
  openMenu.value = null;
}
function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') closeMenu();
}
onMounted(() => {
  document.addEventListener('click', closeMenu);
  document.addEventListener('keydown', onDocumentKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', closeMenu);
  document.removeEventListener('keydown', onDocumentKeydown);
});
</script>

<template>
  <ul class="tracks">
    <li
      v-for="(item, index) in items"
      :key="item.id"
      class="track stagger-item"
      :class="{ playing: isCurrent(item) }"
      :style="{ '--i': Math.min(index, 14) }"
      tabindex="0"
      @click="$emit('play', item)"
      @keydown="onRowKeydown($event, item)"
    >
      <button type="button" class="art-wrap" :aria-label="t('common.playNow')" @click.stop="$emit('play', item)">
        <CoverArt :src="item.cover" :alt="item.album || item.title" class="art" />
        <span class="art-play" aria-hidden="true"><Play :size="16" /></span>
        <span v-if="isCurrent(item)" class="playing-mark" :aria-label="t('queue.nowOnWiim')">
          <span class="eq" :class="{ paused: !isPlaying }" aria-hidden="true"><i></i><i></i><i></i></span>
        </span>
      </button>

      <div class="meta">
        <span class="title">{{ item.title }}</span>
        <span class="sub muted">
          {{ item.artist }}
          <template v-if="item.album"> · {{ item.album }}</template>
        </span>
      </div>
      <span class="duration muted">{{ item.durationSec ? formatTime(item.durationSec) : '' }}</span>

      <div class="menu-wrap">
        <button
          type="button"
          class="btn icon ghost sm menu-btn"
          aria-haspopup="menu"
          :aria-expanded="openMenu === item.id"
          :aria-label="t('common.actions')"
          @click.stop="toggleMenu(item.id, $event)"
        >
          <MoreHorizontal :size="17" aria-hidden="true" />
        </button>
        <div v-if="openMenu === item.id" class="menu" :class="{ up: dropUp }" role="menu" @click.stop>
          <button type="button" role="menuitem" @click="openMenu = null; $emit('play', item)">
            <Play :size="14" aria-hidden="true" /> {{ t('common.playNow') }}
          </button>
          <button type="button" role="menuitem" @click="openMenu = null; $emit('queue', item)">
            <ListPlus :size="14" aria-hidden="true" /> {{ t('common.addToQueue') }}
          </button>
          <button v-if="radio" type="button" role="menuitem" @click="openMenu = null; $emit('radio', item)">
            <Radio :size="14" aria-hidden="true" /> {{ t('zvuk.radio') }}
          </button>
          <button type="button" role="menuitem" @click="openMenu = null; $emit('like', item)">
            <Heart :size="14" aria-hidden="true" /> {{ item.liked ? t('common.unlike') : t('common.like') }}
          </button>
        </div>
      </div>
    </li>
  </ul>
</template>

<style scoped>
.tracks {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  /* Readable measure on wide screens; aligns with the collection header cap. */
  width: 100%;
  max-width: 64rem;
  margin-inline: auto;
}
.track {
  display: grid;
  grid-template-columns: 2.75rem minmax(0, 1fr) auto auto;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2);
  border-radius: var(--radius-md);
  cursor: pointer;
}
.track:hover {
  background: var(--color-surface-hover);
}
.track:active {
  background: var(--color-surface-secondary);
}
.track.playing {
  background: var(--color-surface-secondary);
}
.track.playing .title {
  color: var(--color-accent-text);
}

.art-wrap {
  position: relative;
  padding: 0;
  border: none;
  background: none;
  border-radius: var(--radius-md);
  overflow: hidden;
  width: 2.75rem;
}
.art-play {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgb(0 0 0 / 0.45);
  color: #fff;
  opacity: 0;
  transition: opacity var(--motion-fast) var(--ease-standard);
}
.art-wrap:hover .art-play,
.art-wrap:focus-visible .art-play {
  opacity: 1;
}
.art-wrap:hover .playing-mark,
.art-wrap:focus-visible .playing-mark {
  opacity: 0;
}

.meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.title {
  font-weight: 550;
  font-size: var(--text-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sub {
  font-size: var(--text-xs);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Equalizer chip overlaid on the current track's cover (WiiM Home pattern). */
.playing-mark {
  position: absolute;
  left: 0.25rem;
  bottom: 0.25rem;
  display: inline-flex;
  align-items: center;
  background: rgb(10 10 12 / 0.62);
  border-radius: var(--radius-sm);
  padding: 0.1875rem 0.3125rem;
  pointer-events: none;
}
.duration {
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.menu-wrap {
  position: relative;
}
.menu-btn {
  opacity: 1;
}
@media (hover: hover) {
  .menu-btn {
    opacity: 0;
  }
  .track:hover .menu-btn,
  .track:focus-within .menu-btn,
  .menu-btn[aria-expanded='true'] {
    opacity: 1;
  }
}
.menu {
  position: absolute;
  right: 0;
  top: calc(100% + var(--space-1));
  z-index: 30;
  min-width: 11rem;
  padding: var(--space-1);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  display: flex;
  flex-direction: column;
  transform-origin: top right;
  animation: menu-pop 140ms var(--ease-out-expo);
}
@keyframes menu-pop {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(-4px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
.menu button {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: none;
  background: none;
  border-radius: var(--radius-sm);
  text-align: left;
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  min-height: 2.25rem;
}
.menu.up {
  top: auto;
  bottom: calc(100% + var(--space-1));
}
.menu button:hover {
  background: var(--color-surface-hover);
}

@media (max-width: 30rem) {
  .track {
    grid-template-columns: 2.5rem minmax(0, 1fr) auto;
  }
  .duration {
    display: none;
  }
}
</style>
