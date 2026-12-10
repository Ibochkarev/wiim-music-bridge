import { didlContainer, didlAudioItem } from '../dlna/didl.mjs';
import { paginate } from '../dlna/search-criteria.mjs';

const TEXT = {
  en: { root: 'PromoDJ', year: 'Top 100 - Year', month: 'Top 100 - Month' },
  ru: { root: 'PromoDJ', year: 'Top 100 - за год', month: 'Top 100 - за месяц' },
};

/**
 * DLNA catalog for PromoDJ mixes.
 *
 * @param {{ provider: any, baseUrl: string, language?: string }} deps
 */
export function createPromoDJCatalog({ provider, baseUrl, language = 'en' }) {
  const T = TEXT[language] || TEXT.en;
  const id = 'promodj';
  const rootId = `${id}:root`;

  /** @param {any} mix @param {string} parentID */
  function mixItem(mix, parentID) {
    return didlAudioItem({
      id: `${id}:mix:${mix.id}`,
      parentID,
      title: mix.title,
      artist: mix.author,
      album: (mix.styles || []).join(', ') || undefined,
      url: `${baseUrl}/stream/${id}/${mix.id}`,
      mime: 'audio/mpeg',
      durationSec: mix.durationSec,
    });
  }

  return {
    id,
    enabled: true,
    rootTitle: T.root,
    rootContainer: () => didlContainer(rootId, '0', T.root, null),
    /** @param {string} objectId */
    metadata(objectId) {
      if (objectId === rootId) return didlContainer(rootId, '0', T.root, 2);
      if (objectId === `${id}:top100:1y`) return didlContainer(objectId, rootId, T.year, null);
      if (objectId === `${id}:top100:1m`) return didlContainer(objectId, rootId, T.month, null);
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
          didlContainer(`${id}:top100:1y`, rootId, T.year, null),
          didlContainer(`${id}:top100:1m`, rootId, T.month, null),
        ];
        return { items: kids, total: kids.length, alreadyPaged: true };
      }
      const periodMatch = /^promodj:top100:(1y|1m)$/.exec(objectId);
      if (periodMatch) {
        const mixes = await provider.top100({ period: periodMatch[1] });
        const items = mixes.map((m) => mixItem(m, objectId));
        const sliced = paginate(items, startingIndex, requestedCount);
        return { items: sliced.items, total: sliced.totalMatches, alreadyPaged: true };
      }
      return null;
    },
  };
}
