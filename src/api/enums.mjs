// Shared API enums. Keep these values in sync with the frontend
// (frontend/src/types/enums.ts) and with docs/product/API.md.

/** Stable error codes returned as { error: { code, message } }. */
export const ErrorCode = Object.freeze({
  INVALID_IP: 'invalid_ip',
  INVALID_ITEM: 'invalid_item',
  MISSING_QUERY: 'missing_query',
  INVALID_URL: 'invalid_url',
  SSRF_BLOCKED: 'ssrf_blocked',
  SOURCE_UNAVAILABLE: 'source_unavailable',
  METHOD_NOT_ALLOWED: 'method_not_allowed',
  DEVICE_NOT_FOUND: 'device_not_found',
  WIIM_NOT_SELECTED: 'wiim_not_selected',
  WIIM_ERROR: 'wiim_error',
  QUEUE_BOUNDARY: 'queue_boundary',
  TIMEOUT: 'timeout',
  PROVIDER_ERROR: 'provider_error',
  UNAUTHORIZED: 'unauthorized',
  NOT_FOUND: 'not_found',
});

/** Catalog item kinds exposed by the music API. */
export const MusicKind = Object.freeze({
  TRACK: 'track',
  ALBUM: 'album',
  ARTIST: 'artist',
  PLAYLIST: 'playlist',
});

/** Music providers. */
export const ProviderId = Object.freeze({
  YANDEX: 'yandex',
  ZVUK: 'zvuk',
});

/** Audio quality labels. `Lossless Verified` is intentionally absent until
 * the renderer can prove decoded format. */
export const QualityStatus = Object.freeze({
  LOSSLESS_REPORTED: 'lossless_reported',
  LOSSY_320: 'lossy_320',
  LOSSY_192: 'lossy_192',
  UNKNOWN: 'unknown',
  UNAVAILABLE: 'unavailable',
});

/** UPnP AVTransport states as reported by the renderer. */
export const TransportState = Object.freeze({
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED_PLAYBACK',
  STOPPED: 'STOPPED',
  TRANSITIONING: 'TRANSITIONING',
  NO_MEDIA: 'NO_MEDIA_PRESENT',
  UNKNOWN: 'UNKNOWN',
});

/** SSE event names. */
export const EventName = Object.freeze({
  STATE: 'state',
  QUEUE: 'queue',
  DEVICE: 'device',
  PLAYBACK_ERROR: 'playbackError',
});
