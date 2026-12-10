// Extracts the search term from a UPnP ContentDirectory SearchCriteria string,
// e.g. `upnp:class derivedfrom "object.item.audioItem" and dc:title contains "Miyagi"`.
export function extractSearchTerm(criteria) {
  if (typeof criteria !== 'string') return '';
  const quoted = [...criteria.matchAll(/"([^"]*)"/g)].map((m) => m[1].trim()).filter(Boolean);
  if (!quoted.length) return '';
  // Prefer the term following a `contains` operator: that is the user query.
  const contains = /contains\s*"([^"]*)"/i.exec(criteria);
  if (contains && contains[1].trim()) return contains[1].trim();
  // Otherwise the last quoted string is usually the term, not a class name.
  return quoted[quoted.length - 1];
}

// Slices a list according to UPnP StartingIndex / RequestedCount.
// RequestedCount = 0 means "all remaining".
export function paginate(items, startingIndex = 0, requestedCount = 0) {
  const start = Math.max(0, Number(startingIndex) || 0);
  const count = Math.max(0, Number(requestedCount) || 0);
  const slice = count > 0 ? items.slice(start, start + count) : items.slice(start);
  return { items: slice, startingIndex: start, totalMatches: items.length };
}

/**
 * Infers the requested media class from a SearchCriteria expression.
 * @param {string} criteria
 * @returns {'track'|'album'|'artist'|'playlist'}
 */
export function detectSearchKind(criteria) {
  const c = String(criteria || '').toLowerCase();
  if (c.includes('object.container.album')) return 'album';
  if (c.includes('person.musicartist') || c.includes('object.container.person')) return 'artist';
  if (c.includes('playlistcontainer')) return 'playlist';
  return 'track';
}
