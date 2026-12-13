import { didlContainer, didlRadioItem } from '../dlna/didl.mjs';
import { paginate } from '../dlna/search-criteria.mjs';
import { QUALITY_BUCKETS, qualityBucket, genreCategory } from '../providers/lossless/lossless-radio.mjs';

const TEXT = {
  en: {
    root: 'Lossless Radio',
    'hi-res-192': 'Hi-Res 24/192',
    'hi-res-96': 'Hi-Res 24/96',
    'hi-res-48': 'Hi-Res 24/48',
    'lossless-24': 'Lossless 24/44.1',
    'lossless-other': 'Lossless (other)',
    'cd-quality': 'CD Quality 16/44.1',
    jazz: 'Jazz',
    classical: 'Classical',
    trance: 'Trance',
    dance: 'Dance',
    electronic: 'Electronic / Ambient',
    'rock-pop': 'Rock / Pop',
    favorites: 'My Favorites',
  },
  ru: {
    root: 'Lossless Radio',
    'hi-res-192': 'Hi-Res 24/192',
    'hi-res-96': 'Hi-Res 24/96',
    'hi-res-48': 'Hi-Res 24/48',
    'lossless-24': 'Lossless 24/44.1',
    'lossless-other': 'Lossless (прочее)',
    'cd-quality': 'CD Quality 16/44.1',
    jazz: 'Джаз',
    classical: 'Классика',
    trance: 'Транс',
    dance: 'Танцевальная',
    electronic: 'Электроника / Ambient',
    'rock-pop': 'Рок / Поп',
    favorites: 'Избранное',
  },
};

const GENRES = ['jazz', 'classical', 'trance', 'dance', 'electronic', 'rock-pop'];

/**
 * DLNA catalog for Lossless Radio. Categories are built from real station
 * data; empty categories are not published.
 *
 * @param {{ radio: any, baseUrl: string, language?: string }} deps
 */
export function createLosslessCatalog({ radio, baseUrl, language = 'en' }) {
  const T = TEXT[language] || TEXT.en;
  const id = 'lossless';

  /** @param {string} key */
  function categoryTitle(kind, key) {
    if (kind === 'favorites') return T.favorites;
    return T[key] || key;
  }

  /** @param {any} station @param {string} parentID */
  function stationItem(station, parentID) {
    return didlRadioItem({
      id: `${id}:station:${station.id}`,
      parentID,
      title: station.name,
      url: `${baseUrl}/stream/${id}/${encodeURIComponent(station.id)}`,
      mime: station.probe?.mime || 'audio/mpeg',
      artUrl: station.logo || null,
    });
  }

  /** Non-empty category list: quality, then genre, then favorites. */
  function categories() {
    const stations = radio.stations();
    /** @type {Array<{ kind: string, key: string }>} */
    const out = [];
    for (const key of QUALITY_BUCKETS) {
      if (stations.some((s) => qualityBucket(s.probe) === key)) out.push({ kind: 'quality', key });
    }
    for (const key of GENRES) {
      if (stations.some((s) => genreCategory(s.genre) === key)) out.push({ kind: 'genre', key });
    }
    if (stations.some((s) => s.favorite)) out.push({ kind: 'favorites', key: 'favorites' });
    return out;
  }

  const rootId = `${id}:root`;

  return {
    id,
    enabled: true,
    rootTitle: T.root,
    rootContainer: () => didlContainer(rootId, '0', T.root, null),
    /** @param {string} objectId */
    metadata(objectId) {
      if (objectId === rootId) return didlContainer(rootId, '0', T.root, categories().length);
      const match = /^lossless:(quality|genre|favorites):(.+)$/.exec(objectId);
      if (match) return didlContainer(objectId, rootId, categoryTitle(match[1], match[2]), null);
      return null;
    },
    /**
     * @param {string} objectId
     * @param {number} startingIndex
     * @param {number} requestedCount
     */
    async browse(objectId, startingIndex, requestedCount) {
      if (objectId === rootId) {
        const kids = categories().map((c) => didlContainer(`${id}:${c.kind}:${c.key}`, rootId, categoryTitle(c.kind, c.key), null));
        return { items: kids, total: kids.length, alreadyPaged: true };
      }
      const match = /^lossless:(quality|genre|favorites):(.+)$/.exec(objectId);
      if (!match) return null;
      const stations = radio.byCategory(match[1] === 'favorites' ? 'favorites' : match[2]);
      const items = stations.map((s) => stationItem(s, objectId));
      const page = paginate(items, startingIndex, requestedCount);
      return { items: page.items, total: page.totalMatches, alreadyPaged: true };
    },
  };
}
