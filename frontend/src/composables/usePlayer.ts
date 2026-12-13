import { computed, ref } from 'vue';
import { api } from '../services/api';
import { EventName } from '../types/enums';
import type { Device, PlaybackState, QueueSnapshot } from '../types/api';
import { useToast } from './useToast';

// Shared player state: one SSE connection and one source of truth for all views.
const playback = ref<PlaybackState | null>(null);
const queue = ref<QueueSnapshot | null>(null);
const devices = ref<Device[]>([]);
/** True once the first device list arrived (so views can tell "loading" from "none"). */
const devicesLoaded = ref(false);
const connected = ref(false);
const lastUpdated = ref<Date | null>(null);
let source: EventSource | null = null;

/** @param {PlaybackState} state */
function applyState(state: PlaybackState): void {
  playback.value = state;
  lastUpdated.value = new Date();
}

/** @param {QueueSnapshot} snapshot */
function applyQueue(snapshot: QueueSnapshot): void {
  queue.value = snapshot;
}

/** @param {Device[]} list */
function applyDevices(list: Device[]): void {
  devices.value = list;
  devicesLoaded.value = true;
}

/** Pulls the initial state from REST (SSE only pushes changes). */
async function refreshAll(): Promise<void> {
  const [stateRes, queueRes, devicesRes] = await Promise.allSettled([api.playbackState(), api.queue(), api.devices()]);
  if (stateRes.status === 'fulfilled') applyState(stateRes.value.state);
  if (queueRes.status === 'fulfilled') applyQueue(queueRes.value);
  if (devicesRes.status === 'fulfilled') applyDevices(devicesRes.value.devices);
}

function connect(): void {
  if (source) return;
  source = new EventSource('/api/events');
  source.onopen = () => {
    connected.value = true;
  };
  source.onerror = () => {
    connected.value = false;
  };
  source.addEventListener(EventName.State, (e) => applyState(JSON.parse((e as MessageEvent).data)));
  source.addEventListener(EventName.Queue, (e) => applyQueue(JSON.parse((e as MessageEvent).data)));
  source.addEventListener(EventName.Device, (e) => {
    const data = JSON.parse((e as MessageEvent).data);
    if (data.devices) applyDevices(data.devices);
  });
}

function disconnect(): void {
  source?.close();
  source = null;
  connected.value = false;
}

/**
 * Web Player composable: state, queue, devices and command wrappers.
 * Commands report errors as toasts and never optimistically fake state.
 */
export function usePlayer() {
  const toast = useToast();

  const isOnline = computed(() => Boolean(playback.value?.device?.online));
  const transportState = computed(() => playback.value?.transport?.state ?? 'UNKNOWN');
  const isPlaying = computed(() => transportState.value === 'PLAYING');
  const sleepEndsAt = computed(() => playback.value?.sleepEndsAt ?? null);
  const currentTrack = computed(() => playback.value?.track ?? null);

  /** Queue entry matching the track the renderer is actually playing (for artwork). */
  const currentQueueItem = computed(() => {
    const uri = playback.value?.track?.uri ?? '';
    const match = /\/yandex\/stream\/([^/?#]+)/.exec(uri);
    if (!match) return null;
    const trackId = decodeURIComponent(match[1]);
    return queue.value?.items.find((i) => String(i.trackId) === trackId) ?? null;
  });

  /**
   * Yandex track id of what is playing, even when the track is not in our
   * queue (e.g. started from WiiM Home): parsed from the stream URI, so
   * actions like "like" stay available for queue-less playback.
   */
  const currentTrackId = computed(() => {
    if (currentQueueItem.value?.trackId) return String(currentQueueItem.value.trackId);
    const uri = playback.value?.track?.uri ?? '';
    const match = /\/yandex\/stream\/([^/?#]+)/.exec(uri);
    return match ? decodeURIComponent(match[1]) : null;
  });

  /**
   * Runs an API command, surfacing failures as toasts.
   * @param {string} label
   * @param {() => Promise<unknown>} fn
   */
  async function command(label: string, fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn();
    } catch (e: any) {
      toast.error(`${label}: ${e?.message ?? 'error'}`);
    }
  }

  const play = () => command('Play', api.play);
  const pause = () => command('Pause', api.pause);
  const toggle = () => (isPlaying.value ? pause() : play());
  const next = () => command('Next', api.next);
  const previous = () => command('Previous', api.previous);
  const stop = () => command('Stop', api.stop);
  const seek = (positionSec: number) => command('Seek', () => api.seek(positionSec));
  const volume = (value: number) => command('Volume', () => api.volume(value));
  const mute = (muted: boolean) => command('Mute', () => api.mute(muted));
  const setSleep = (minutes: number) => command('Sleep timer', () => api.setSleepTimer(minutes));
  const cancelSleep = () => command('Sleep timer', () => api.cancelSleepTimer());

  /**
   * Plays a catalog item immediately on the selected WiiM.
   * @param {any} item
   */
  const playNow = (item: any) => command('Play now', () => api.playNow(item));

  /**
   * Plays a whole catalog list (album/playlist) from startIndex; the server
   * queue is replaced with the list so Next/Previous walk it natively.
   * @param {any[]} items
   * @param {number} [startIndex]
   */
  const playList = (items: any[], startIndex = 0, startPositionSec = 0) => command('Play', () => api.playList(items, startIndex, startPositionSec));

  /**
   * Appends a catalog item to the server queue.
   * @param {any} item
   */
  const addToQueue = (item: any) => command('Add to queue', () => api.addToQueue(item));

  /** @param {number} index */
  const playIndex = (index: number) => command('Play', () => api.playIndex(index));

  /** @param {string} id */
  const removeFromQueue = (id: string) => command('Remove', () => api.removeQueue(id));

  const clearQueue = () => command('Clear queue', api.clearQueue);

  /** @param {string} id */
  const selectDevice = (id: string) =>
    command('Select device', async () => {
      await api.selectDevice(id);
      const res = await api.devices();
      applyDevices(res.devices);
    });

  const discoverDevices = () =>
    command('Discover', async () => {
      const res = await api.discoverDevices();
      applyDevices(res.devices);
    });

  /** @param {string} ip */
  const addDevice = (ip: string) =>
    command('Add device', async () => {
      await api.addDevice(ip);
      const res = await api.devices();
      applyDevices(res.devices);
    });

  return {
    playback,
    queue,
    devices,
    devicesLoaded,
    connected,
    lastUpdated,
    isOnline,
    isPlaying,
    sleepEndsAt,
    transportState,
    currentTrack,
    currentQueueItem,
    currentTrackId,
    connect,
    disconnect,
    refreshAll,
    play,
    pause,
    toggle,
    next,
    previous,
    stop,
    seek,
    volume,
    mute,
    setSleep,
    cancelSleep,
    playNow,
    playList,
    addToQueue,
    playIndex,
    removeFromQueue,
    clearQueue,
    selectDevice,
    discoverDevices,
    addDevice,
  };
}
