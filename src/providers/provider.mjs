// Minimal provider contract shared by the DLNA layer and music providers.
// This is intentionally a set of JSDoc types, not a plugin framework.

/**
 * One audio stream resolved from a provider.
 *
 * @typedef {Object} ResolvedStream
 * @property {string} direct_url signed, provider-owned URL (never user supplied)
 * @property {string|null} [codec] provider codec name, e.g. "mp3", "flac-mp4"
 * @property {number|null} [bitrate_in_kbps]
 * @property {boolean} [lossless]
 * @property {any} [track] provider track metadata
 */

/**
 * Handle returned by a resolve call. Several HTTP connections for the same
 * track share one underlying resolve; `release` is called when a connection
 * is done with it.
 *
 * @typedef {Object} ResolveHandle
 * @property {Promise<ResolvedStream>} promise
 * @property {() => void} release
 */

/**
 * Provider client contract (implemented by the Yandex Music adapter client).
 *
 * Every method must reject with an Error whose message is safe to log and to
 * show in the admin UI. Providers must never log tokens or signed URLs.
 *
 * @typedef {Object} MusicProvider
 * @property {string} id stable provider id, e.g. "yandex"
 * @property {boolean} enabled
 * @property {(query: string, limit?: number) => Promise<any>} search
 * @property {(offset?: number, limit?: number) => Promise<any>} liked
 * @property {(trackId: string) => ResolveHandle} resolve
 * @property {(trackId: string) => void} invalidate
 * @property {() => Record<string, any>} stats
 * @property {() => void} shutdown
 * @property {(offset?: number, limit?: number) => Promise<any>} [playlists]
 * @property {(id: string, offset?: number, limit?: number) => Promise<any>} [playlist]
 * @property {(id: string, offset?: number, limit?: number) => Promise<any>} [album]
 * @property {(id: string, offset?: number, limit?: number) => Promise<any>} [artist]
 * @property {(offset?: number, limit?: number) => Promise<any>} [history]
 * @property {() => Promise<string[]>} [likedIds] liked track ids for marking list items
 * @property {(options?: any) => Promise<any>} [wave] one personal wave batch
 * @property {(type: string, id: string, options?: any) => Promise<any>} [radio] entity radio batch
 * @property {(event: 'started'|'finished'|'skip', trackId: string, playedSec: number) => any} [waveFeedback] playback feedback sent with the next wave request
 * @property {(trackId: string) => boolean} [isWaveTrack] whether a track came from a wave batch
 */

/**
 * Catalog contract exposed to ContentDirectory. A provider adapter that wants
 * to appear in the browse tree returns an object with these members.
 *
 * @typedef {Object} ProviderCatalog
 * @property {boolean} enabled
 * @property {string} rootTitle
 * @property {(objectId: string) => string|null} metadata
 * @property {(objectId: string, startingIndex?: number, requestedCount?: number) => Promise<{ items: string[], total: number, alreadyPaged: boolean }|null>} browse
 * @property {(query: string, parentID?: string) => Promise<{ items: string[], total: number }>} searchTracks
 */

export {};
