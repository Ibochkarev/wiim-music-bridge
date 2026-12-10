import { didlContainer, yandexTrackToDidl } from '../dlna/didl.mjs';

// Yandex Music catalog tree exposed through ContentDirectory.
// All Yandex-specific data comes from the Python adapter via the client.
export function createYandexCatalog({ client, baseUrl, defaultQuery }) {
  let lastQuery = defaultQuery || '';
  const enabled = client.enabled;

  function rootContainers() {
    return [
      didlContainer('yandex:liked', 'yandex:root', 'Liked Tracks', 100),
      didlContainer('yandex:search', 'yandex:root', `Search: ${lastQuery}`, 25),
    ];
  }

  function metadata(objectId) {
    if (objectId === 'yandex:root') return didlContainer('yandex:root', '0', 'Yandex Music', 2);
    if (objectId === 'yandex:liked') return didlContainer('yandex:liked', 'yandex:root', 'Liked Tracks', 0);
    if (objectId === 'yandex:search') return didlContainer('yandex:search', 'yandex:root', `Search: ${lastQuery}`, 0);
    return null;
  }

  function tracksToDidl(tracks, parentID) {
    return (tracks || []).map((t) => yandexTrackToDidl(t, parentID, baseUrl));
  }

  async function browse(objectId) {
    if (objectId === 'yandex:root') {
      const items = rootContainers();
      return { items, total: items.length };
    }
    if (objectId === 'yandex:liked') {
      const data = await client.liked(50);
      const items = tracksToDidl(data.tracks, 'yandex:liked');
      return { items, total: items.length };
    }
    if (objectId === 'yandex:search') {
      const data = await client.search(lastQuery, 25);
      const items = tracksToDidl(data.tracks, 'yandex:search');
      return { items, total: items.length };
    }
    return null;
  }

  async function searchTracks(query, parentID = 'yandex:search') {
    lastQuery = query;
    const data = await client.search(query, 25);
    const items = tracksToDidl(data.tracks, parentID);
    return { items, total: items.length, query };
  }

  return {
    enabled,
    rootContainers,
    metadata,
    browse,
    searchTracks,
    get lastQuery() {
      return lastQuery;
    },
    setQuery(q) {
      lastQuery = q;
    },
  };
}
