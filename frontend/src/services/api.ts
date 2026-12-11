import { ErrorCode } from '../types/enums';
import type {
  CollectionResponse,
  DevicesResponse,
  DiscoveryResponse,
  LogsResponse,
  MusicItem,
  MusicList,
  PlaybackStateResponse,
  QueueSnapshot,
  ServerStatus,
} from '../types/api';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Fetch wrapper: JSON, HTTP error mapping, 10s timeout via AbortController.
 * @param {string} path same-origin path, e.g. /api/playback/state
 * @param {RequestInit} [options]
 * @returns {Promise<T>}
 */
async function request<T>(path: string, options: RequestInit = {}, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      ...options,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    const text = await res.text();
    let data: any = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      const code = data?.error?.code ?? (res.status === 401 ? ErrorCode.Unauthorized : 'http_error');
      const message = data?.error?.message ?? res.statusText;
      throw new ApiError(res.status, code, message);
    }
    return data as T;
  } catch (e: any) {
    if (e instanceof ApiError) throw e;
    if (e?.name === 'AbortError') throw new ApiError(0, ErrorCode.Timeout, 'Request timed out');
    throw new ApiError(0, ErrorCode.NetworkError, e?.message ?? 'Network error');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GET a paginated music list endpoint.
 * @param {string} path
 * @param {number} [offset]
 * @param {number} [limit]
 * @returns {Promise<MusicList>}
 */
function list(path: string, offset = 0, limit = 25): Promise<MusicList> {
  return request<MusicList>(`${path}?offset=${offset}&limit=${limit}`);
}

export const api = {
  // System
  status: () => request<ServerStatus>('/admin/api/status'),
  logs: () => request<LogsResponse>('/admin/api/logs'),
  clearLogs: () => request<{ ok: boolean }>('/admin/api/logs/clear', { method: 'POST' }),

  // Music
  search: (q: string, type: string, offset = 0, limit = 25) =>
    request<MusicList>(`/api/music/search?q=${encodeURIComponent(q)}&type=${type}&offset=${offset}&limit=${limit}`),
  collection: () => request<CollectionResponse>('/api/music/collection'),
  liked: (offset = 0, limit = 25) => list('/api/music/liked', offset, limit),
  likedAlbums: (offset = 0, limit = 25) => list('/api/music/albums', offset, limit),
  likedArtists: (offset = 0, limit = 25) => list('/api/music/artists', offset, limit),
  playlists: (offset = 0, limit = 25) => list('/api/music/playlists', offset, limit),
  history: (offset = 0, limit = 25) => list('/api/music/history', offset, limit),
  wave: (station?: string, limit = 25) => request<MusicList>(`/api/music/wave?limit=${limit}${station ? '&station=' + encodeURIComponent(station) : ''}`),
  wavePresets: () => request<{ ok: boolean; items: Array<{ id: string; title: string; color?: string | null; icon?: string | null }>; total: number }>('/api/music/wave/presets?limit=1000'),
  shakeWave: () => request<{ ok: boolean; shaken: boolean }>('/api/music/wave/shake', { method: 'POST' }),
  // Discovery is heavier on the provider side: allow more time.
  discovery: () => request<DiscoveryResponse>('/api/music/discovery', {}, 30_000),
  genres: () =>
    request<{
      ok: boolean;
      genres: Array<{
        id: string;
        title: string;
        presetId: string | null;
        subs: Array<{ id: string; title: string; presetId: string | null }>;
      }>;
    }>('/api/music/genres', {}, 60_000),
  trackInfo: (id: string) => request<{ ok: boolean; track: MusicItem }>(`/api/music/track/${encodeURIComponent(id)}`),
  album: (id: string, offset = 0, limit = 50) => list(`/api/music/album/${id}`, offset, limit),
  artist: (id: string, offset = 0, limit = 50) => list(`/api/music/artist/${id}`, offset, limit),
  playlist: (owner: string, kind: string, offset = 0, limit = 50) =>
    list(`/api/music/playlist/${owner}/${kind}`, offset, limit),

  // Playback
  playbackState: () => request<PlaybackStateResponse>('/api/playback/state'),
  queue: () => request<QueueSnapshot>('/api/playback/queue'),
  addToQueue: (item: Partial<MusicItem> & { trackId: string; title: string }) =>
    request('/api/playback/queue', { method: 'POST', body: JSON.stringify(item) }),
  playNow: (item: Partial<MusicItem> & { trackId: string; title: string }) =>
    request('/api/playback/queue/play', { method: 'POST', body: JSON.stringify(item) }),
  playIndex: (index: number) => request('/api/playback/play-index', { method: 'POST', body: JSON.stringify({ index }) }),
  removeQueue: (id: string) => request(`/api/playback/queue/${id}`, { method: 'DELETE' }),
  clearQueue: () => request('/api/playback/queue/clear', { method: 'POST' }),
  play: () => request('/api/playback/play', { method: 'POST' }),
  pause: () => request('/api/playback/pause', { method: 'POST' }),
  stop: () => request('/api/playback/stop', { method: 'POST' }),
  next: () => request('/api/playback/next', { method: 'POST' }),
  previous: () => request('/api/playback/previous', { method: 'POST' }),
  seek: (positionSec: number) => request('/api/playback/seek', { method: 'POST', body: JSON.stringify({ positionSec }) }),
  volume: (volume: number) => request('/api/playback/volume', { method: 'POST', body: JSON.stringify({ volume }) }),
  mute: (muted: boolean) => request('/api/playback/mute', { method: 'POST', body: JSON.stringify({ muted }) }),

  likeTrack: (id: string) => request('/admin/yandex/like?id=' + encodeURIComponent(id), { method: 'POST' }),
  unlikeTrack: (id: string) => request('/admin/yandex/unlike?id=' + encodeURIComponent(id), { method: 'POST' }),

  // PromoDJ
  promodjTop100: (offset = 0, limit = 25, period = '1y') => request<any>(`/api/promodj/top100?offset=${offset}&limit=${limit}&period=${period}`),
  promodjMix: (id: string) => request<any>('/api/promodj/mix/' + encodeURIComponent(id)),

  // Radio Record
  radiorecordStations: (category = '', offset = 0, limit = 25) =>
    request<any>('/api/radiorecord/stations?offset=' + offset + '&limit=' + limit + (category ? '&category=' + encodeURIComponent(category) : '')),
  radiorecordPodcasts: () => request<any>('/api/radiorecord/podcasts'),
  radiorecordPodcast: (id: string) => request<any>('/api/radiorecord/podcast/' + encodeURIComponent(id)),
  radiorecordRefresh: () => request<any>('/api/radiorecord/refresh', { method: 'POST' }),

  // Lossless Radio
  losslessSummary: () => request<any>('/api/lossless/summary'),
  losslessCategories: () => request<{ ok: boolean; categories: Array<{ id: string; kind: string; count: number }> }>('/api/lossless/categories'),
  updateLosslessStation: (id: string, body: any) => request<any>('/api/lossless/stations/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(body) }),
  losslessStations: (category = '') => request<{ ok: boolean; items: any[]; total: number }>('/api/lossless/stations' + (category ? '?category=' + encodeURIComponent(category) : '')),
  addLosslessStation: (body: any) => request<any>('/api/lossless/stations', { method: 'POST', body: JSON.stringify(body) }),
  validateLosslessStation: (id: string) => request<any>('/api/lossless/stations/' + encodeURIComponent(id) + '/validate', { method: 'POST' }),
  favoriteLosslessStation: (id: string, favorite: boolean) => request<any>('/api/lossless/stations/' + encodeURIComponent(id) + '/favorite', { method: 'POST', body: JSON.stringify({ favorite }) }),
  removeLosslessStation: (id: string) => request<any>('/api/lossless/stations/' + encodeURIComponent(id), { method: 'DELETE' }),
  playRadio: (body: any) => request('/api/playback/radio', { method: 'POST', body: JSON.stringify(body) }),

  // Devices
  devices: () => request<DevicesResponse>('/api/devices'),
  discoverDevices: () => request<DevicesResponse>('/api/devices/discover', { method: 'POST' }),
  addDevice: (ip: string) => request<DevicesResponse>('/api/devices', { method: 'POST', body: JSON.stringify({ ip }) }),
  selectDevice: (id: string) => request(`/api/devices/${encodeURIComponent(id)}/select`, { method: 'POST' }),
};
