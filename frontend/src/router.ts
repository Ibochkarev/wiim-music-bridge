import { createRouter, createWebHistory } from 'vue-router';
import type { MessageKey } from './i18n/en';

declare module 'vue-router' {
  interface RouteMeta {
    /** i18n key used by the top bar as page title. */
    titleKey?: MessageKey;
  }
}

// Lazy-loaded pages keep the initial bundle small.
export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: () => import('./pages/OverviewPage.vue'), meta: { titleKey: 'overview.title' } },
    { path: '/music', name: 'music', component: () => import('./pages/MusicPage.vue'), meta: { titleKey: 'music.title' } },
    { path: '/music/album/:id', name: 'album', component: () => import('./pages/CollectionPage.vue'), props: (r) => ({ kind: 'album', id: r.params.id }), meta: { titleKey: 'music.likedAlbums' } },
    { path: '/music/artist/:id', name: 'artist', component: () => import('./pages/CollectionPage.vue'), props: (r) => ({ kind: 'artist', id: r.params.id }), meta: { titleKey: 'music.likedArtists' } },
    { path: '/music/playlist/:owner/:kind', name: 'playlist', component: () => import('./pages/CollectionPage.vue'), props: (r) => ({ kind: 'playlist', owner: r.params.owner, playlistKind: r.params.kind }), meta: { titleKey: 'music.myPlaylists' } },
    { path: '/zvuk', name: 'zvuk', component: () => import('./pages/ZvukPage.vue'), meta: { titleKey: 'nav.zvuk' } },
    { path: '/zvuk/album/:id', name: 'zvuk-album', component: () => import('./pages/ZvukDetailPage.vue'), props: (r) => ({ kind: 'album', id: r.params.id }), meta: { titleKey: 'nav.zvuk' } },
    { path: '/zvuk/artist/:id', name: 'zvuk-artist', component: () => import('./pages/ZvukDetailPage.vue'), props: (r) => ({ kind: 'artist', id: r.params.id }), meta: { titleKey: 'nav.zvuk' } },
    { path: '/zvuk/playlist/:id', name: 'zvuk-playlist', component: () => import('./pages/ZvukDetailPage.vue'), props: (r) => ({ kind: 'playlist', id: r.params.id }), meta: { titleKey: 'nav.zvuk' } },
    { path: '/promodj', name: 'promodj', component: () => import('./pages/PromoDJPage.vue'), meta: { titleKey: 'nav.promodj' } },
    { path: '/radiorecord', name: 'radiorecord', component: () => import('./pages/RadioRecordPage.vue'), meta: { titleKey: 'nav.radiorecord' } },
    { path: '/radiorecord/podcast/:id', name: 'radiorecord-podcast', component: () => import('./pages/RadioRecordPodcastPage.vue'), meta: { titleKey: 'radiorecord.podcasts' } },
    { path: '/lossless', name: 'lossless', component: () => import('./pages/LosslessRadioPage.vue'), meta: { titleKey: 'nav.lossless' } },
    { path: '/podcasts', name: 'podcasts', component: () => import('./pages/PodcastsPage.vue'), meta: { titleKey: 'nav.podcasts' } },
    { path: '/search', name: 'search', component: () => import('./pages/SearchPage.vue'), meta: { titleKey: 'search.title' } },
    { path: '/queue', name: 'queue', component: () => import('./pages/QueuePage.vue'), meta: { titleKey: 'queue.title' } },
    { path: '/devices', name: 'devices', component: () => import('./pages/DevicesPage.vue'), meta: { titleKey: 'devices.title' } },
    { path: '/monitoring', name: 'monitoring', component: () => import('./pages/MonitoringPage.vue'), meta: { titleKey: 'monitoring.title' } },
    { path: '/settings', name: 'settings', component: () => import('./pages/SettingsPage.vue'), meta: { titleKey: 'settings.title' } },
    { path: '/now-playing', name: 'now-playing', component: () => import('./pages/NowPlayingPage.vue'), meta: { titleKey: 'nav.nowPlaying' } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});
