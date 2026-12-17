// Catalog container titles shown in WiiM Home. The DLNA server controls these
// strings, so they are localized here rather than by the client application.

const LABELS = {
  en: {
    yandexMusic: 'Yandex Music',
    zvukMusic: 'Zvuk',
    myCollection: 'My Collection',
    discovery: 'Discovery',
    search: 'Search',
    likedTracks: 'Liked Tracks',
    likedAlbums: 'Liked Albums',
    likedArtists: 'Liked Artists',
    likedPlaylists: 'Liked Playlists',
    myPlaylists: 'My Playlists',
    history: 'Listening History',
    newReleases: 'New Releases',
    chart: 'Chart',
    wave: 'My Wave',
    radio: 'Radio',
    wavePresets: 'Wave presets',
    genres: 'Genres',
    personal: 'Made for You',
    podcasts: 'Podcasts',
  },
  ru: {
    yandexMusic: 'Яндекс Музыка',
    zvukMusic: 'Звук',
    myCollection: 'Моя коллекция',
    discovery: 'Обзор',
    search: 'Поиск',
    likedTracks: 'Мне нравится',
    likedAlbums: 'Любимые альбомы',
    likedArtists: 'Любимые исполнители',
    likedPlaylists: 'Любимые плейлисты',
    myPlaylists: 'Мои плейлисты',
    history: 'История прослушивания',
    newReleases: 'Новые релизы',
    chart: 'Чарт',
    wave: 'Моя волна',
    radio: 'Радио',
    wavePresets: 'Подборки волны',
    genres: 'Жанры',
    personal: 'Для вас',
    podcasts: 'Подкасты',
  },
};

/**
 * Returns the label set for a language, falling back to English.
 * @param {string} [language] ISO 639-1 code, e.g. "en" or "ru"
 * @returns {Record<string, string>}
 */
export function getLabels(language) {
  return LABELS[String(language || 'en').toLowerCase()] || LABELS.en;
}

export const SUPPORTED_LANGUAGES = Object.keys(LABELS);
