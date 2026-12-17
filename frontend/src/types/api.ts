import type { MusicKind, TransportState } from './enums';

export interface SsdpStatus {
  running: boolean;
  host: string;
  lastNotifyAt: string | null;
}

export interface YandexStats {
  enabled: boolean;
  activeChildren: number;
  queued: boolean;
  cachedTracks: number;
  inflightTracks: number;
}

export interface ZvukStats {
  id?: string;
  enabled: boolean;
  quality: string;
  account?: string;
  cachedTracks?: number;
  inflightTracks?: number;
  cachedLists?: number;
}

export interface RecentStream {
  at: string;
  trackId: string;
  codec?: string | null;
  bitrate?: number | null;
  sampleRate?: number | null;
  bitDepth?: number | null;
  status?: number;
  contentType?: string;
  range?: string;
  error?: string;
}

export interface ServerStatus {
  ok: boolean;
  version: string;
  friendlyName: string;
  baseUrl: string;
  uptimeSec: number;
  node: string;
  python: string;
  mediaDir: string;
  language: string;
  adminAuth: boolean;
  yandex: YandexStats;
  zvuk?: ZvukStats | null;
  ssdp: SsdpStatus | null;
  yandexStreamRefresh?: StreamRefreshMetrics | null;
  zvukStreamRefresh?: StreamRefreshMetrics | null;
  recentStreams: RecentStream[];
}

export interface StreamRefreshMetrics {
  refreshAttempts: number;
  refreshSuccess: number;
  lastRefreshAt: string | null;
  prefetches?: number;
}

export interface LogEntry {
  at: string;
  level: 'error' | 'warn' | 'info' | 'debug' | string;
  message: string;
}

export interface LogsResponse {
  ok: boolean;
  logs: LogEntry[];
}

export interface MusicItem {
  id: string;
  provider: string;
  kind: MusicKind;
  trackId?: string;
  albumId?: string;
  artistId?: string;
  owner?: string;
  playlistKind?: string;
  playlistId?: string;
  title: string;
  artist?: string;
  album?: string | null;
  cover?: string | null;
  durationSec?: number | null;
  trackCount?: number | null;
  /** Known liked state (only where the source list implies it, e.g. Liked Tracks). */
  liked?: boolean;
}

export interface MusicList {
  ok: boolean;
  items: MusicItem[];
  total: number;
  offset?: number;
  limit?: number;
}

export interface DiscoveryResponse {
  ok: boolean;
  newReleases: MusicItem[];
  chart: MusicItem[];
  personal: MusicItem[];
}

export interface PlaybackDevice {
  id: string;
  name: string;
  model: string;
  ip: string;
  online: boolean;
}

export interface PlaybackTrack {
  uri: string;
  title: string;
  artist: string;
  album: string;
  cover?: string;
  durationSec: number;
}

export interface StreamInfo {
  provider: string;
  codec: string | null;
  mime: string | null;
  sampleRate: number | null;
  bitDepth: number | null;
  bitrateKbps: number | null;
  lossless: boolean | null;
  label: string;
}

export interface PlaybackState {
  ok: boolean;
  device: PlaybackDevice | null;
  transport: { state: TransportState | string; status: string };
  track: PlaybackTrack | null;
  streamInfo?: StreamInfo | null;
  positionSec: number;
  durationSec: number;
  volume: number | null;
  muted: boolean | null;
  updatedAt: string | null;
  stale: boolean;
  sleepEndsAt?: string | null;
}

export interface PlaybackStateResponse {
  ok: boolean;
  state: PlaybackState;
}

export interface QueueItem {
  id: string;
  provider: string;
  trackId: string;
  title: string;
  artist?: string;
  album?: string;
  cover?: string | null;
  durationSec?: number | null;
}

export interface QueueSnapshot {
  ok: boolean;
  items: QueueItem[];
  currentIndex: number;
}

export interface Device {
  id: string;
  ip: string;
  name: string;
  model: string;
  online: boolean;
  selected: boolean;
  lastSeenAt?: string;
}

export interface DevicesResponse {
  ok: boolean;
  devices: Device[];
}

export interface ApiErrorPayload {
  ok: false;
  error: { code: string; message: string };
}

export interface MusicSection {
  items: MusicItem[];
  total: number;
}

export interface ZvukProviderStatus {
  id?: string;
  enabled: boolean;
  account?: string;
  quality: string;
  stats?: ZvukStats;
}

export interface ZvukStatusResponse {
  ok: boolean;
  provider: ZvukProviderStatus;
}

export interface ZvukCollectionResponse {
  ok: boolean;
  liked: MusicSection;
  playlists: MusicSection;
  history: MusicSection;
}

export interface ZvukListResponse extends MusicList {
  title?: string;
  cover?: string | null;
}

export interface ZvukWaveResponse {
  ok: boolean;
  items: MusicItem[];
  session: string;
}

export interface CollectionResponse {
  ok: boolean;
  liked: MusicSection;
  albums: MusicSection;
  artists: MusicSection;
  playlists: MusicSection;
  history: MusicSection;
}
