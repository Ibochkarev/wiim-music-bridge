import { didlContainer, zvukTrackToDidl } from '../dlna/didl.mjs';
import { paginate } from '../dlna/search-criteria.mjs';
import {
  albumItems,
  artistItems,
  createQueryState,
  pageParams,
  playlistItems,
  trackItems as commonTrackItems,
  tracksPage as commonTracksPage,
} from './common.mjs';
import { getLabels } from './labels.mjs';

// Bounded child -> parent/title memory for BrowseMetadata consistency.
const MAX_REMEMBERED = 500;

/**
 * Zvuk catalog tree exposed through ContentDirectory.
 *
 * Object ID scheme (stable, human-readable):
 *   zvuk:root
 *   zvuk:collection
 *   zvuk:liked
 *   zvuk:playlists
 *   zvuk:history
 *   zvuk:album:<albumId>
 *   zvuk:artist:<artistId>
 *   zvuk:playlist:<playlistId>
 *   zvuk:search
 *
 * @param {{ client: any, baseUrl: string, defaultQuery?: string, language?: string, queryFile?: string }} deps
 */
export function createZvukCatalog({ client, baseUrl, defaultQuery = '', language = 'en', queryFile }) {
  const queryState = createQueryState(defaultQuery, queryFile);
  const L = getLabels(language);
  const enabled = client.enabled;

  /** @type {Map<string, { parent: string, title: string }>} */
  const remembered = new Map();
  /**
   * Records how a child was listed, so BrowseMetadata can report the real
   * parent and title without an extra API call.
   * @param {string} objectId
   * @param {string} parent
   * @param {string} title
   */
  function remember(objectId, parent, title) {
    remembered.delete(objectId);
    remembered.set(objectId, { parent, title });
    while (remembered.size > MAX_REMEMBERED) remembered.delete(remembered.keys().next().value);
  }

  /** @param {any} t @param {string} parentID */
  function toDidl(t, parentID) {
    return zvukTrackToDidl(t, parentID, baseUrl);
  }

  /** @param {any[]} tracks @param {string} parentID */
  function trackItems(tracks, parentID) {
    return commonTrackItems(tracks, parentID, toDidl);
  }

  /** @param {{ tracks?: any[], total?: number }} data @param {string} parentID */
  function tracksPage(data, parentID) {
    return commonTracksPage(data, parentID, toDidl);
  }

  /** @param {any[]} albums @param {string} parentID */
  function albumItemsWithMemory(albums, parentID) {
    for (const a of albums || []) remember(`zvuk:album:${a.id}`, parentID, a.title || `Album ${a.id}`);
    return albumItems(albums, parentID, 'zvuk');
  }

  /** @param {any[]} artists @param {string} parentID */
  function artistItemsWithMemory(artists, parentID) {
    for (const a of artists || []) remember(`zvuk:artist:${a.id}`, parentID, a.name || `Artist ${a.id}`);
    return artistItems(artists, parentID, 'zvuk');
  }

  /** @param {any[]} playlists @param {string} parentID */
  function playlistItemsWithMemory(playlists, parentID) {
    for (const p of playlists || []) remember(`zvuk:playlist:${p.id}`, parentID, p.title || `Playlist ${p.id}`);
    return playlistItems(playlists, parentID, 'zvuk');
  }

  /** Object-id kind -> API fetcher. */
  const objectFetchers = {
    album: (id, offset, count) => client.album(id, offset, count),
    artist: (id, offset, count) => client.artist(id, offset, count),
    playlist: (id, offset, count) => client.playlist(id, offset, count),
  };

  /** Search kind -> DIDL item builder. */
  const searchItemBuilders = {
    track: (data, parentID) => trackItems(data.tracks, parentID),
    album: (data, parentID) => albumItemsWithMemory(data.albums, parentID),
    artist: (data, parentID) => artistItemsWithMemory(data.artists, parentID),
    playlist: (data, parentID) => playlistItemsWithMemory(data.playlists, parentID),
  };

  /**
   * Metadata for a container, used for BrowseMetadata.
   * @param {string} objectId
   * @returns {string|null}
   */
  function metadata(objectId) {
    const staticMeta = {
      'zvuk:root': ['0', L.zvukMusic, 2],
      'zvuk:collection': ['zvuk:root', L.myCollection, 3],
      'zvuk:liked': ['zvuk:collection', L.likedTracks, null],
      'zvuk:playlists': ['zvuk:collection', L.myPlaylists, null],
      'zvuk:history': ['zvuk:collection', L.history, null],
      'zvuk:search': ['zvuk:root', `${L.search}: ${queryState.lastQuery}`, null],
    };
    const meta = staticMeta[objectId];
    if (meta) return didlContainer(objectId, meta[0], meta[1], meta[2]);
    const dynamic = /^zvuk:(album|artist|playlist):([A-Za-z0-9_-]+)$/.exec(objectId);
    if (dynamic) {
      const seen = remembered.get(objectId);
      const [, kind, id] = dynamic;
      return didlContainer(objectId, seen?.parent || 'zvuk:root', seen?.title || `${kind} ${id}`, null);
    }
    return null;
  }

  /**
   * BrowseDirectChildren for a Zvuk container.
   * @param {string} objectId
   * @param {number|string} [startingIndex]
   * @param {number|string} [requestedCount]
   * @returns {Promise<{ items: string[], total: number, alreadyPaged: boolean }|null>}
   */
  async function browse(objectId, startingIndex, requestedCount) {
    const { offset, count } = pageParams(startingIndex, requestedCount);

    /** @param {string[]} children */
    const staticPage = (children) => ({ items: children, total: children.length, alreadyPaged: true });

    /** @type {Record<string, () => any>} */
    const staticContainers = {
      'zvuk:root': () =>
        staticPage([
          didlContainer('zvuk:collection', 'zvuk:root', L.myCollection, 3),
          ...(queryState.lastQuery ? [didlContainer('zvuk:search', 'zvuk:root', `${L.search}: ${queryState.lastQuery}`, null)] : []),
        ]),
      'zvuk:collection': () =>
        staticPage([
          didlContainer('zvuk:liked', 'zvuk:collection', L.likedTracks, null),
          didlContainer('zvuk:playlists', 'zvuk:collection', L.myPlaylists, null),
          didlContainer('zvuk:history', 'zvuk:collection', L.history, null),
        ]),
    };
    if (staticContainers[objectId]) return staticContainers[objectId]();

    if (objectId === 'zvuk:liked') return tracksPage(await client.liked(offset, count), objectId);

    if (objectId === 'zvuk:playlists') {
      const data = await client.playlists(offset, count);
      const items = playlistItemsWithMemory(data.playlists, objectId);
      return { items, total: Number(data.total ?? items.length), alreadyPaged: true };
    }

    if (objectId === 'zvuk:history') return tracksPage(await client.history(offset, count), objectId);

    const objectMatch = /^zvuk:(album|artist|playlist):([A-Za-z0-9_-]+)$/.exec(objectId);
    if (objectMatch) {
      const [, kind, id] = objectMatch;
      return tracksPage(await objectFetchers[kind](id, offset, count), objectId);
    }

    if (objectId === 'zvuk:search') {
      if (!queryState.lastQuery) return { items: [], total: 0, alreadyPaged: true };
      const data = await client.search(queryState.lastQuery, { kind: 'track', limit: 25 });
      const all = trackItems(data.tracks, 'zvuk:search');
      const page = paginate(all, offset, count);
      return { items: page.items, total: page.totalMatches, alreadyPaged: true };
    }

    return null;
  }

  /**
   * Searches one category. `kind` is track | album | artist | playlist.
   * @param {string} query
   * @param {string} [kind]
   * @param {string} [parentID]
   * @returns {Promise<{ items: string[], total: number, query: string, kind: string }>}
   */
  async function searchByType(query, kind = 'track', parentID = 'zvuk:search') {
    queryState.applyQuery(query);
    const safeKind = searchItemBuilders[kind] ? kind : 'track';
    const data = await client.search(query, { kind: safeKind, limit: 25 });
    const items = searchItemBuilders[safeKind](data, parentID);
    return { items, total: items.length, query, kind: safeKind };
  }

  /**
   * Tracks for a ContentDirectory Search request.
   * @param {string} query
   * @param {string} [parentID]
   * @returns {Promise<{ items: string[], total: number, query: string }>}
   */
  async function searchTracks(query, parentID = 'zvuk:search') {
    const page = await searchByType(query, 'track', parentID);
    return { items: page.items, total: page.total, query };
  }

  return {
    enabled,
    get rootTitle() {
      return L.zvukMusic;
    },
    metadata,
    browse,
    searchTracks,
    searchByType,
    get lastQuery() {
      return queryState.lastQuery;
    },
    setQuery(q) {
      queryState.applyQuery(q);
    },
  };
}
