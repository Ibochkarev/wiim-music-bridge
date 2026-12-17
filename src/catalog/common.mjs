import fs from 'node:fs';
import path from 'node:path';
import { didlMusicAlbum, didlMusicArtist, didlPlaylistContainer } from '../dlna/didl.mjs';

// UPnP clients may ask for up to 500 items per Browse; larger pages are not useful.
export const MAX_PAGE_SIZE = 500;

/**
 * Normalizes StartingIndex / RequestedCount from a UPnP Browse request.
 * @param {number|string|undefined} startingIndex
 * @param {number|string|undefined} requestedCount
 * @returns {{ offset: number, count: number }}
 */
export function pageParams(startingIndex, requestedCount) {
  const offset = Math.max(0, Number(startingIndex) || 0);
  const count = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(requestedCount) || 50));
  return { offset, count };
}

/**
 * Active "Search: ..." query, persisted to disk so a restart does not
 * resurrect an old default.
 * @param {string} [defaultQuery]
 * @param {string} [queryFile]
 */
export function createQueryState(defaultQuery = '', queryFile) {
  let lastQuery = defaultQuery || '';
  if (queryFile) {
    try {
      lastQuery = fs.readFileSync(queryFile, 'utf8').trim();
    } catch {}
  }
  /** @param {string} q */
  function applyQuery(q) {
    lastQuery = q;
    if (!queryFile) return;
    try {
      fs.mkdirSync(path.dirname(queryFile), { recursive: true });
      fs.writeFileSync(queryFile, q);
    } catch {}
  }
  return {
    get lastQuery() {
      return lastQuery;
    },
    applyQuery,
  };
}

/**
 * Provider tracks as DIDL-Lite items.
 * @param {any[]} tracks
 * @param {string} parentID
 * @param {(track: any, parentID: string) => string} toDidl
 * @returns {string[]}
 */
export function trackItems(tracks, parentID, toDidl) {
  return (tracks || []).map((t) => toDidl(t, parentID));
}

/**
 * One provider track page as a ContentDirectory page.
 * @param {{ tracks?: any[], total?: number }} data
 * @param {string} parentID
 * @param {(track: any, parentID: string) => string} toDidl
 */
export function tracksPage(data, parentID, toDidl) {
  const items = trackItems(data.tracks, parentID, toDidl);
  return { items, total: Number(data.total ?? items.length), alreadyPaged: true };
}

/**
 * Album containers.
 * @param {any[]} albums
 * @param {string} parentID
 * @param {string} providerId
 * @returns {string[]}
 */
export function albumItems(albums, parentID, providerId) {
  return (albums || []).map((a) =>
    didlMusicAlbum(`${providerId}:album:${a.id}`, parentID, a.title || `Album ${a.id}`, a.artist || '', a.track_count ?? null, a.cover)
  );
}

/**
 * Artist containers.
 * @param {any[]} artists
 * @param {string} parentID
 * @param {string} providerId
 * @returns {string[]}
 */
export function artistItems(artists, parentID, providerId) {
  return (artists || []).map((a) =>
    didlMusicArtist(`${providerId}:artist:${a.id}`, parentID, a.name || `Artist ${a.id}`, null, a.cover)
  );
}

/**
 * Playlist containers. `idOf` builds the provider-specific id segment.
 * @param {any[]} playlists
 * @param {string} parentID
 * @param {string} providerId
 * @param {(playlist: any) => string} [idOf]
 * @returns {string[]}
 */
export function playlistItems(playlists, parentID, providerId, idOf = (p) => String(p.id)) {
  return (playlists || []).map((p) =>
    didlPlaylistContainer(`${providerId}:playlist:${idOf(p)}`, parentID, p.title || `Playlist ${p.id}`, p.track_count ?? null, p.cover)
  );
}
