// Keep in sync with src/api/enums.mjs (backend) and docs/product/API.md.

export enum ErrorCode {
  InvalidIp = 'invalid_ip',
  InvalidItem = 'invalid_item',
  MissingQuery = 'missing_query',
  MethodNotAllowed = 'method_not_allowed',
  DeviceNotFound = 'device_not_found',
  WiimNotSelected = 'wiim_not_selected',
  WiimError = 'wiim_error',
  QueueBoundary = 'queue_boundary',
  Timeout = 'timeout',
  ProviderError = 'provider_error',
  Unauthorized = 'unauthorized',
  NotFound = 'not_found',
  NetworkError = 'network_error',
}

export enum MusicKind {
  Track = 'track',
  Album = 'album',
  Artist = 'artist',
  Playlist = 'playlist',
}

export enum ProviderId {
  Yandex = 'yandex',
  Zvuk = 'zvuk',
}

export enum QualityStatus {
  LosslessReported = 'lossless_reported',
  Lossy320 = 'lossy_320',
  Lossy = 'lossy',
  Lossy192 = 'lossy_192',
  Unknown = 'unknown',
  Unavailable = 'unavailable',
}

export enum TransportState {
  Playing = 'PLAYING',
  Paused = 'PAUSED_PLAYBACK',
  Stopped = 'STOPPED',
  Transitioning = 'TRANSITIONING',
  NoMedia = 'NO_MEDIA_PRESENT',
  Unknown = 'UNKNOWN',
}

export enum Theme {
  System = 'system',
  Light = 'light',
  Dark = 'dark',
}

export enum Language {
  En = 'en',
  Ru = 'ru',
}

export enum EventName {
  State = 'state',
  Queue = 'queue',
  Device = 'device',
  PlaybackError = 'playbackError',
}
