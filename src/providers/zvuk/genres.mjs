// Curated subset of Zvuk wave genre seeds. Genre names and levels are facts of
// the Zvuk recommender API; the list is intentionally small and can grow.

export const WAVE_GENRES = [
  { label: 'Rock', name: 'rock', level: 'LVL1' },
  { label: 'Metal', name: 'metal', level: 'LVL1' },
  { label: 'Indie', name: 'indie', level: 'LVL1' },
  { label: 'Electronic', name: 'electronic', level: 'LVL1' },
  { label: 'House', name: 'house', level: 'LVL2' },
  { label: 'Disco', name: 'disco', level: 'LVL2' },
  { label: 'Pop', name: 'pop', level: 'LVL1' },
  { label: 'Hip-hop', name: 'hip_hop', level: 'LVL1' },
  { label: 'Trap', name: 'trap', level: 'LVL3' },
  { label: 'R&B', name: 'rnb', level: 'LVL3' },
  { label: 'Jazz', name: 'jazz', level: 'LVL1' },
  { label: 'Funk', name: 'funk', level: 'LVL2' },
  { label: 'Latin', name: 'latin', level: 'LVL1' },
  { label: 'Folk & Country', name: 'folk_world_country', level: 'LVL1' },
  { label: 'Chanson', name: 'chanson', level: 'LVL2' },
  { label: 'Classical', name: 'classical', level: 'LVL1' },
  { label: 'Soundtracks', name: 'soundtrack', level: 'LVL1' },
  { label: 'Ambient', name: 'ambient', level: 'LVL3' },
];

/**
 * Maps a genre name to the recommender filter.
 * @param {string} name
 * @returns {{ name: string, type: string } | null}
 */
export function genreFilter(name) {
  const genre = WAVE_GENRES.find((g) => g.name === name);
  return genre ? { name: genre.name, type: genre.level } : null;
}

/**
 * Genre entries for the API/DLNA catalog.
 * @returns {Array<{ label: string, name: string, level: string }>}
 */
export function genreList() {
  return WAVE_GENRES.map((g) => ({ ...g }));
}
