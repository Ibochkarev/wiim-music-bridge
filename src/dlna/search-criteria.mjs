// Extracts the search term from a UPnP ContentDirectory SearchCriteria string,
// e.g. `upnp:class derivedfrom "object.item.audioItem" and dc:title contains "Miyagi"`.
export function extractSearchTerm(criteria) {
  if (typeof criteria !== 'string') return '';
  const m = /"([^"]*)"/.exec(criteria);
  return m ? m[1].trim() : '';
}

// Slices a list according to UPnP StartingIndex / RequestedCount.
// RequestedCount = 0 means "all remaining".
export function paginate(items, startingIndex = 0, requestedCount = 0) {
  const start = Math.max(0, Number(startingIndex) || 0);
  const count = Math.max(0, Number(requestedCount) || 0);
  const slice = count > 0 ? items.slice(start, start + count) : items.slice(start);
  return { items: slice, startingIndex: start, totalMatches: items.length };
}
