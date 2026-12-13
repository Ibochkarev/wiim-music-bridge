import { didlAudioItem, didlContainer } from '../dlna/didl.mjs';
import { paginate } from '../dlna/search-criteria.mjs';

const TEXT = {
  en: { root: 'Podcasts' },
  ru: { root: 'Подкасты' },
};

/**
 * DLNA catalog for podcast RSS shows (PRISMATIC, Club Life archive, ASOT).
 * Root lists shows; a show lists its latest episodes as finite audio items
 * streamed through the radio proxy (`/stream/podcasts/<show>:<key>`).
 *
 * @param {{ provider: any, baseUrl: string, language?: string }} deps
 */
export function createPodcastCatalog({ provider, baseUrl, language = 'en' }) {
  const T = TEXT[language] || TEXT.en;
  const id = 'podcasts';
  const rootId = `${id}:root`;

  return {
    id,
    enabled: true,
    rootTitle: T.root,
    rootContainer: () => didlContainer(rootId, '0', T.root, null),
    /** @param {string} objectId */
    metadata(objectId) {
      if (objectId === rootId) return didlContainer(rootId, '0', T.root, null);
      const m = new RegExp(`^${id}:show:(.+)$`).exec(objectId);
      if (m) return didlContainer(objectId, rootId, m[1], null);
      return null;
    },
    /**
     * @param {string} objectId
     * @param {number} startingIndex
     * @param {number} requestedCount
     */
    async browse(objectId, startingIndex, requestedCount) {
      if (objectId === rootId) {
        const shows = await provider.shows();
        const items = shows.map((s) => didlContainer(`${id}:show:${s.id}`, rootId, s.title, s.episodeCount || null, s.cover || null));
        const sliced = paginate(items, startingIndex, requestedCount);
        return { items: sliced.items, total: sliced.totalMatches, alreadyPaged: true };
      }
      const m = new RegExp(`^${id}:show:(.+)$`).exec(objectId);
      if (m) {
        const episodes = await provider.episodes(m[1]);
        const items = episodes.map((e) =>
          didlAudioItem({
            id: `${id}:episode:${e.id}`,
            parentID: objectId,
            title: e.title,
            artist: '',
            url: `${baseUrl}/stream/${id}/${encodeURIComponent(e.id)}`,
            mime: e.mime || 'audio/mpeg',
            durationSec: e.durationSec ?? null,
            artUrl: null,
          }),
        );
        const sliced = paginate(items, startingIndex, requestedCount);
        return { items: sliced.items, total: sliced.totalMatches, alreadyPaged: true };
      }
      return null;
    },
  };
}
