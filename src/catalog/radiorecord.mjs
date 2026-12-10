import { didlContainer, didlRadioItem, didlAudioItem } from '../dlna/didl.mjs';
import { paginate } from '../dlna/search-criteria.mjs';

const TEXT = {
  en: { root: 'Radio Record', stations: 'Radio Stations', podcasts: 'Podcasts', all: 'All stations' },
  ru: { root: 'Radio Record', stations: 'Радиостанции', podcasts: 'Подкасты', all: 'Все станции' },
};

/**
 * DLNA catalog for Radio Record: stations (grouped by official categories)
 * and podcasts with finite episodes.
 *
 * @param {{ provider: any, baseUrl: string, language?: string }} deps
 */
export function createRadioRecordCatalog({ provider, baseUrl, language = 'en' }) {
  const T = TEXT[language] || TEXT.en;
  const id = 'radiorecord';
  const rootId = `${id}:root`;

  /** @param {any} station @param {string} parentID */
  function stationItem(station, parentID) {
    return didlRadioItem({
      id: `${id}:station:${station.id}`,
      parentID,
      title: station.name,
      url: `${baseUrl}/stream/${id}/station:${station.id}`,
      mime: 'audio/aac',
      artUrl: station.coverUrl,
    });
  }

  /** @param {any} episode @param {string} parentID */
  function episodeItem(episode, parentID) {
    return didlAudioItem({
      id: `${id}:episode:${episode.podcastId}:${episode.id}`,
      parentID,
      title: episode.title,
      artist: episode.artist,
      url: `${baseUrl}/stream/${id}/episode:${episode.podcastId}:${episode.id}`,
      mime: 'audio/mpeg',
      artUrl: episode.cover,
    });
  }

  /** @param {string[]} items */
  async function page(items) {
    const sliced = paginate(items, 0, 500);
    return { items: sliced.items, total: sliced.totalMatches, alreadyPaged: true };
  }

  return {
    id,
    enabled: true,
    rootTitle: T.root,
    rootContainer: () => didlContainer(rootId, '0', T.root, null),
    /** @param {string} objectId */
    metadata(objectId) {
      if (objectId === rootId) return didlContainer(rootId, '0', T.root, 2);
      if (objectId === `${id}:stations`) return didlContainer(objectId, rootId, T.stations, null);
      if (objectId === `${id}:podcasts`) return didlContainer(objectId, rootId, T.podcasts, null);
      if (/^radiorecord:(category|podcast):/.test(objectId)) {
        const [, kind, key] = objectId.split(':');
        return didlContainer(objectId, `${id}:${kind === 'category' ? 'stations' : 'podcasts'}`, kind === 'category' ? `Category ${key}` : `Podcast ${key}`, null);
      }
      return null;
    },
    /**
     * @param {string} objectId
     * @param {number} startingIndex
     * @param {number} requestedCount
     */
    async browse(objectId, startingIndex, requestedCount) {
      if (objectId === rootId) {
        const kids = [
          didlContainer(`${id}:stations`, rootId, T.stations, null),
          didlContainer(`${id}:podcasts`, rootId, T.podcasts, null),
        ];
        return { items: kids, total: kids.length, alreadyPaged: true };
      }

      if (objectId === `${id}:stations`) {
        const categories = await provider.categories();
        const kids = [
          didlContainer(`${id}:category:all`, rootId, T.all, null),
          ...categories.map((c) => didlContainer(`${id}:category:${c.id}`, rootId, c.name, null)),
        ];
        return { items: kids, total: kids.length, alreadyPaged: true };
      }

      const categoryMatch = /^radiorecord:category:(.+)$/.exec(objectId);
      if (categoryMatch) {
        const all = await provider.stations();
        const filtered = categoryMatch[1] === 'all' ? all : all.filter((s) => (s.categories || []).some((c) => c.id === categoryMatch[1]));
        const items = filtered.map((s) => stationItem(s, objectId));
        const sliced = paginate(items, startingIndex, requestedCount);
        return { items: sliced.items, total: sliced.totalMatches, alreadyPaged: true };
      }

      if (objectId === `${id}:podcasts`) {
        const podcasts = await provider.podcasts();
        const items = podcasts.map((p) =>
          didlContainer(`${id}:podcast:${p.id}`, objectId, p.name, null, p.cover_vertical || p.cover_horizontal || null)
        );
        return { items, total: items.length, alreadyPaged: true };
      }

      const podcastMatch = /^radiorecord:podcast:(\d+)$/.exec(objectId);
      if (podcastMatch) {
        const episodes = await provider.podcastEpisodes(podcastMatch[1]);
        const items = episodes.map((e) => episodeItem(e, objectId));
        const sliced = paginate(items, startingIndex, requestedCount);
        return { items: sliced.items, total: sliced.totalMatches, alreadyPaged: true };
      }

      return null;
    },
  };
}
