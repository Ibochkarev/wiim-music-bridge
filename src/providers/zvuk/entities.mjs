// Radio entity vocabulary shared by the Zvuk client and the DLNA catalog.
export const RADIO_TYPES = Object.freeze(['TRACK', 'ARTIST', 'RELEASE', 'PLAYLIST']);

/**
 * Maps a catalog object kind to its radio entity type.
 * @param {string} kind album | artist | playlist
 * @returns {string|null}
 */
export function radioEntityForKind(kind) {
  return { album: 'RELEASE', artist: 'ARTIST', playlist: 'PLAYLIST' }[kind] || null;
}
