import fs from 'node:fs';
import path from 'node:path';
import {
  didlContainer,
  didlMusicAlbum,
  didlMusicArtist,
  didlPlaylistContainer,
  yandexTrackToDidl,
} from '../dlna/didl.mjs';
import { paginate } from '../dlna/search-criteria.mjs';
import { getLabels } from './labels.mjs';

// UPnP clients may ask for up to 500 items per Browse; larger pages are not useful.
const MAX_PAGE_SIZE = 500;

/**
 * Yandex Music catalog tree exposed through ContentDirectory.
 *
 * Object ID scheme (stable, human-readable):
 *   yandex:root
 *   yandex:collection
 *   yandex:liked                 liked tracks
 *   yandex:liked:albums
 *   yandex:liked:artists
 *   yandex:liked:playlists
 *   yandex:playlists             user's own playlists
 *   yandex:album:<albumId>
 *   yandex:artist:<artistId>
 *   yandex:playlist:<ownerUid>:<kind>
 *   yandex:search                tracks for the current search query
 *
 * @param {{ client: ReturnType<typeof import('../providers/yandex/adapter-client.mjs').createYandexClient>, baseUrl: string, defaultQuery: string, language?: string, queryFile?: string }} deps
 */
export function createYandexCatalog({ client, baseUrl, defaultQuery, language = 'en', queryFile }) {
  /**
   * Current query used by the "Search: ..." container. Persisted to disk so a
   * server restart does not resurrect an old default.
   * @type {string}
   */
  let lastQuery = defaultQuery || '';
  if (queryFile) {
    try {
      lastQuery = fs.readFileSync(queryFile, 'utf8').trim();
    } catch {}
  }
  /**
   * Updates the active query and persists it.
   * @param {string} q
   */
  function applyQuery(q) {
    lastQuery = q;
    persistQuery(q);
  }
  /** @param {string} q */
  function persistQuery(q) {
    if (!queryFile) return;
    try {
      fs.mkdirSync(path.dirname(queryFile), { recursive: true });
      fs.writeFileSync(queryFile, q);
    } catch {}
  }
  const L = getLabels(language);
  const enabled = client.enabled;

  /**
   * Normalizes StartingIndex / RequestedCount from a UPnP Browse request.
   * @param {number|string|undefined} startingIndex
   * @param {number|string|undefined} requestedCount
   * @returns {{ offset: number, count: number }}
   */
  function pageParams(startingIndex, requestedCount) {
    const offset = Math.max(0, Number(startingIndex) || 0);
    const count = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(requestedCount) || 50));
    return { offset, count };
  }

  /**
   * @param {Array<any>} tracks
   * @param {string} parentID
   * @returns {string[]}
   */
  function trackItems(tracks, parentID) {
    return (tracks || []).map((t) => yandexTrackToDidl(t, parentID, baseUrl));
  }

  /**
   * @param {Array<any>} albums
   * @param {string} parentID
   * @returns {string[]}
   */
  function albumItems(albums, parentID) {
    return (albums || []).map((a) =>
      didlMusicAlbum(`yandex:album:${a.id}`, parentID, a.title || `Album ${a.id}`, a.artist || '', a.track_count ?? null, a.cover)
    );
  }

  /**
   * @param {Array<any>} artists
   * @param {string} parentID
   * @returns {string[]}
   */
  function artistItems(artists, parentID) {
    return (artists || []).map((a) =>
      didlMusicArtist(`yandex:artist:${a.id}`, parentID, a.name || `Artist ${a.id}`, null, a.cover)
    );
  }

  /**
   * @param {Array<any>} playlists
   * @param {string} parentID
   * @returns {string[]}
   */
  function playlistItems(playlists, parentID) {
    return (playlists || []).map((p) =>
      didlPlaylistContainer(
        `yandex:playlist:${p.owner}:${p.kind}`,
        parentID,
        p.title || `Playlist ${p.kind}`,
        p.track_count ?? null,
        p.cover
      )
    );
  }

  /**
   * @param {{ tracks?: any[], total?: number }} data
   * @param {string} parentID
   */
  function tracksPage(data, parentID) {
    const items = trackItems(data.tracks, parentID);
    return { items, total: Number(data.total ?? items.length), alreadyPaged: true };
  }

  /**
   * Metadata for a container, used for BrowseMetadata. Dynamic containers do
   * not resolve their remote title here to avoid extra API calls.
   * @param {string} objectId
   * @returns {string|null}
   */
  function metadata(objectId) {
    const staticMeta = {
      'yandex:root': ['0', L.yandexMusic, 3],
      'yandex:collection': ['yandex:root', L.myCollection, 6],
      'yandex:discovery': ['yandex:root', L.discovery, 2],
      'yandex:history': ['yandex:collection', L.history, null],
      'yandex:new-releases': ['yandex:discovery', L.newReleases, null],
      'yandex:chart': ['yandex:discovery', L.chart, null],
      'yandex:liked': ['yandex:collection', L.likedTracks, null],
      'yandex:liked:albums': ['yandex:collection', L.likedAlbums, null],
      'yandex:liked:artists': ['yandex:collection', L.likedArtists, null],
      'yandex:liked:playlists': ['yandex:collection', L.likedPlaylists, null],
      'yandex:playlists': ['yandex:collection', L.myPlaylists, null],
      'yandex:search': ['yandex:root', `${L.search}: ${lastQuery}`, null],
    };
    const meta = staticMeta[objectId];
    if (meta) return didlContainer(objectId, meta[0], meta[1], meta[2]);
    if (/^yandex:(album|artist|playlist):/.test(objectId)) {
      const [, kind, id] = objectId.split(':');
      return didlContainer(objectId, 'yandex:collection', `${kind} ${id}`, null);
    }
    return null;
  }

  /**
   * BrowseDirectChildren for a Yandex container.
   * Returns null when the object ID is unknown.
   * @param {string} objectId
   * @param {number|string} [startingIndex]
   * @param {number|string} [requestedCount]
   * @returns {Promise<{ items: string[], total: number, alreadyPaged: boolean }|null>}
   */
  async function browse(objectId, startingIndex, requestedCount) {
    const { offset, count } = pageParams(startingIndex, requestedCount);

    /**
     * Static container page: all children are known locally.
     * @param {string[]} children
     */
    const staticPage = (children) => ({ items: children, total: children.length, alreadyPaged: true });

    /** @type {Record<string, () => any>} */
    const staticContainers = {
      'yandex:root': () =>
        staticPage([
          didlContainer('yandex:collection', 'yandex:root', L.myCollection, 6),
          didlContainer('yandex:discovery', 'yandex:root', L.discovery, 5),
          ...(lastQuery ? [didlContainer('yandex:search', 'yandex:root', `${L.search}: ${lastQuery}`, null)] : []),
        ]),
      'yandex:collection': () =>
        staticPage([
          didlContainer('yandex:liked', 'yandex:collection', L.likedTracks, null),
          didlContainer('yandex:liked:albums', 'yandex:collection', L.likedAlbums, null),
          didlContainer('yandex:liked:artists', 'yandex:collection', L.likedArtists, null),
          didlContainer('yandex:liked:playlists', 'yandex:collection', L.likedPlaylists, null),
          didlContainer('yandex:playlists', 'yandex:collection', L.myPlaylists, null),
          didlContainer('yandex:history', 'yandex:collection', L.history, null),
        ]),
      'yandex:discovery': () =>
        staticPage([
          didlContainer('yandex:new-releases', 'yandex:discovery', L.newReleases, null),
          didlContainer('yandex:chart', 'yandex:discovery', L.chart, null),
          didlContainer('yandex:wave', 'yandex:discovery', L.wave, null),
          didlContainer('yandex:wave-presets', 'yandex:discovery', L.wavePresets, null),
          didlContainer('yandex:genres', 'yandex:discovery', L.genres, null),
          didlContainer('yandex:personal', 'yandex:discovery', L.personal, null),
        ]),
    };
    if (staticContainers[objectId]) return staticContainers[objectId]();

    if (objectId === 'yandex:liked') return tracksPage(await client.liked(offset, count), 'yandex:liked');

    if (objectId === 'yandex:liked:albums') {
      const data = await client.likedAlbums(offset, count);
      const items = albumItems(data.albums, objectId);
      return { items, total: Number(data.total ?? items.length), alreadyPaged: true };
    }
    if (objectId === 'yandex:liked:artists') {
      const data = await client.likedArtists(offset, count);
      const items = artistItems(data.artists, objectId);
      return { items, total: Number(data.total ?? items.length), alreadyPaged: true };
    }
    if (objectId === 'yandex:liked:playlists') {
      const data = await client.likedPlaylists(offset, count);
      const items = playlistItems(data.playlists, objectId);
      return { items, total: Number(data.total ?? items.length), alreadyPaged: true };
    }
    if (objectId === 'yandex:playlists') {
      const data = await client.playlists(offset, count);
      const items = playlistItems(data.playlists, objectId);
      return { items, total: Number(data.total ?? items.length), alreadyPaged: true };
    }

    const album = /^yandex:album:(\d+)$/.exec(objectId);
    if (album) return tracksPage(await client.album(album[1], offset, count), objectId);

    const artist = /^yandex:artist:(\d+)$/.exec(objectId);
    if (artist) return tracksPage(await client.artist(artist[1], offset, count), objectId);

    const playlist = /^yandex:playlist:(\d+):(\d+)$/.exec(objectId);
    if (playlist) return tracksPage(await client.playlist(`${playlist[1]}:${playlist[2]}`, offset, count), objectId);

    if (objectId === 'yandex:history') return tracksPage(await client.history(offset, count), objectId);

    if (objectId === 'yandex:new-releases') {
      const data = await client.newReleases(offset, count);
      const items = albumItems(data.albums, objectId);
      return { items, total: Number(data.total ?? items.length), alreadyPaged: true };
    }

    if (objectId === 'yandex:chart') return tracksPage(await client.chart(offset, count), objectId);

    // My Wave is dynamic: every browse returns a fresh personal batch.
    if (objectId === 'yandex:wave-presets') {
      const data = await client.wavePresets(offset, count);
      const items = (data.presets || []).map((p) => didlContainer(`yandex:wave:${p.id}`, objectId, p.name, null));
      return { items, total: Number(data.total ?? items.length), alreadyPaged: true };
    }
    // Genres: playable top genres open a subgenre list whose entries are
    // wave stations (`yandex:wave:<presetId>`), same as wave presets.
    if (objectId === 'yandex:genres') {
      const data = await client.genres();
      const items = (data.genres || [])
        .filter((g) => g.presetId || (g.subs || []).some((s) => s.presetId))
        .map((g) => didlContainer(`yandex:genre:${g.id}`, objectId, g.title, null));
      return { items, total: items.length, alreadyPaged: true };
    }
    const genreNode = /^yandex:genre:([\w-]+)$/.exec(objectId);
    if (genreNode) {
      const data = await client.genres();
      const genre = (data.genres || []).find((g) => g.id === genreNode[1]);
      if (!genre) return { items: [], total: 0, alreadyPaged: true };
      const items = [];
      if (genre.presetId) items.push(didlContainer(`yandex:wave:${genre.presetId}`, objectId, genre.title, null));
      for (const sub of genre.subs || []) {
        if (sub.presetId) items.push(didlContainer(`yandex:wave:${sub.presetId}`, objectId, sub.title, null));
      }
      return { items, total: items.length, alreadyPaged: true };
    }

    if (objectId === 'yandex:wave') return tracksPage(await client.wave(Math.min(count, 25)), objectId);
    const waveStation = /^yandex:wave:(.+)$/.exec(objectId);
    if (waveStation) return tracksPage(await client.wave(Math.min(count, 25), waveStation[1]), objectId);

    if (objectId === 'yandex:personal') {
      const data = await client.personal(20);
      const items = playlistItems(data.playlists, objectId);
      return { items, total: Number(data.total ?? items.length), alreadyPaged: true };
    }

    if (objectId === 'yandex:search') {
      const data = await client.search(lastQuery, 25);
      const all = trackItems(data.tracks, 'yandex:search');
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
  async function searchByType(query, kind = 'track', parentID = 'yandex:search') {
    applyQuery(query);
    const data = await client.search(query, 25, kind);
    let items;
    if (kind === 'album') items = albumItems(data.albums, parentID);
    else if (kind === 'podcast') items = albumItems(data.podcasts, parentID);
    else if (kind === 'artist') items = artistItems(data.artists, parentID);
    else if (kind === 'playlist') items = playlistItems(data.playlists, parentID);
    else items = trackItems(data.tracks, parentID);
    return { items, total: Number(data.total ?? items.length), query, kind };
  }

  /**
   * Tracks for a ContentDirectory Search request.
   * @param {string} query
   * @param {string} [parentID]
   * @returns {Promise<{ items: string[], total: number, query: string }>}
   */
  async function searchTracks(query, parentID = 'yandex:search') {
    const page = await searchByType(query, 'track', parentID);
    let items = page.items;
    let total = page.total;
    try {
      const podcasts = await searchByType(query, 'podcast', parentID);
      items = [...items, ...podcasts.items];
      total += podcasts.total;
    } catch {
      // Podcast/audiobook search is best-effort; track results still work.
    }
    return { items, total, query };
  }

  return {
    enabled,
    /** Title of the top-level container shown in WiiM Home. */
    get rootTitle() {
      return L.yandexMusic;
    },
    metadata,
    browse,
    searchTracks,
    searchByType,
    /** @returns {string} */
    get lastQuery() {
      return lastQuery;
    },
    /** @param {string} q */
    setQuery(q) {
      applyQuery(q);
    },
  };
}
