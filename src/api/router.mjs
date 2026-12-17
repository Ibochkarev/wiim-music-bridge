import { log, warn } from '../utils/log.mjs';
import { genreList } from '../providers/zvuk/genres.mjs';
import { ErrorCode, MusicKind, ProviderId } from './enums.mjs';

// Zvuk provider page size: the API does not report totals, so one page per request.
const ZVUK_PAGE_SIZE = 25;

/**
 * Fetches one window of search results across provider pages. Provider
 * pages have a fixed size per result type (tracks 20, others 10), so a
 * window may span several provider pages.
 *
 * @template T
 * @param {(page: number) => Promise<{ items: T[], total: number }>} fetchPage
 * @param {number} offset
 * @param {number} limit
 * @param {number} providerPageSize
 * @returns {Promise<{ items: T[], total: number }>}
 */
export async function searchPage(fetchPage, offset, limit, providerPageSize) {
  let page = Math.floor(offset / providerPageSize);
  let within = offset - page * providerPageSize;
  const startPage = page;
  /** @type {T[]} */
  const items = [];
  let total = 0;
  while (items.length < limit) {
    const { items: all, total: pageTotal } = await fetchPage(page);
    total = Number(pageTotal ?? total ?? all.length);
    if (!all.length) break;
    const from = Math.min(within, all.length);
    items.push(...all.slice(from, from + (limit - items.length)));
    // A short provider page mid-results does not mean the end (the provider
    // occasionally returns fewer); stop only at the reported total.
    if (total > 0 && offset + items.length >= total) break;
    page++;
    within = 0;
    if (page > startPage + 20) break;
  }
  return { items, total };
}

/**
 * Web API for the SPA: music catalog, playback, devices and SSE events.
 * All routes require auth (enforced by the HTTP server) except SSE is also
 * handled there.
 *
 * @param {{ yandexClient: any, yandexCatalog?: any, zvukClient?: any, lossless?: any, stationStore?: any, radioRecord?: any, promoDJ?: any, podcasts?: any, podcastFeedStore?: any, progressStore?: any, podcastProgressStore?: any, controller: any, queue: any, player: any, state: any, events: any, config: any }} deps
 */
export function createApi({ yandexClient, yandexCatalog, zvukClient, lossless, stationStore, radioRecord, promoDJ, podcasts, podcastFeedStore, progressStore, podcastProgressStore, controller, queue, player, state, events, config }) {
  /**
   * @param {import('node:http').ServerResponse} res
   * @param {number} status
   * @param {any} data
   */
  function json(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  }

  /** @param {import('node:http').ServerResponse} res @param {any} data */
  function ok(res, data) {
    json(res, 200, { ok: true, ...data });
  }

  /**
   * @param {import('node:http').ServerResponse} res
   * @param {number} status
   * @param {string} code
   * @param {string} message
   */
  function fail(res, status, code, message) {
    json(res, status, { ok: false, error: { code, message } });
  }

  /**
   * @param {import('node:http').IncomingMessage} req
   * @returns {Promise<any>}
   */
  function readJson(req) {
    return new Promise((resolve, reject) => {
      let data = '';
      req.setEncoding('utf8');
      req.on('data', (c) => {
        data += c;
        if (data.length > 100_000) {
          reject(new Error('body too large'));
          req.destroy();
        }
      });
      req.on('end', () => {
        if (!data.trim()) return resolve({});
        try {
          resolve(JSON.parse(data));
        } catch {
          reject(new Error('invalid JSON'));
        }
      });
      req.on('error', reject);
    });
  }

  /** @param {any} t */
  function trackItem(t) {
    const id = String(t.track_id || t.id);
    return {
      id: `yandex:track:${id}`,
      provider: ProviderId.YANDEX,
      kind: MusicKind.TRACK,
      trackId: id,
      albumId: t.album_id ? String(t.album_id) : null,
      title: t.title || '',
      artist: t.artist || '',
      album: t.album || null,
      cover: t.cover || null,
      durationSec: t.duration_sec ?? null,
    };
  }

  /** @param {any} a */
  function albumItem(a) {
    return {
      id: `yandex:album:${a.id}`,
      provider: ProviderId.YANDEX,
      kind: MusicKind.ALBUM,
      albumId: String(a.id),
      title: a.title || '',
      artist: a.artist || '',
      cover: a.cover || null,
      trackCount: a.track_count ?? null,
    };
  }

  /** @param {any} a */
  function artistItem(a) {
    return {
      id: `yandex:artist:${a.id}`,
      provider: ProviderId.YANDEX,
      kind: MusicKind.ARTIST,
      artistId: String(a.id),
      title: a.name || '',
      cover: a.cover || null,
    };
  }

  /** @param {any} p */
  function playlistItem(p) {
    return {
      id: `yandex:playlist:${p.owner}:${p.kind}`,
      provider: ProviderId.YANDEX,
      kind: MusicKind.PLAYLIST,
      owner: String(p.owner),
      playlistKind: String(p.kind),
      title: p.title || '',
      cover: p.cover || null,
      trackCount: p.track_count ?? null,
    };
  }

  /**
   * Maps a Zvuk track to the API item shape.
   * @param {any} t
   * @param {Set<string>} [likedIds] known liked track ids
   */
  function zvukTrackItem(t, likedIds) {
    const id = String(t.track_id || t.id);
    return {
      id: `zvuk:track:${id}`,
      provider: ProviderId.ZVUK,
      kind: MusicKind.TRACK,
      trackId: id,
      albumId: t.album_id ? String(t.album_id) : null,
      title: t.title || '',
      artist: t.artist || '',
      album: t.album || null,
      cover: t.cover || null,
      durationSec: t.duration_sec ?? null,
      liked: likedIds && likedIds.has(id) ? true : undefined,
    };
  }

  /** @param {any} a */
  function zvukAlbumItem(a) {
    return {
      id: `zvuk:album:${a.id}`,
      provider: ProviderId.ZVUK,
      kind: MusicKind.ALBUM,
      albumId: String(a.id),
      title: a.title || '',
      artist: a.artist || '',
      cover: a.cover || null,
      trackCount: a.track_count ?? null,
    };
  }

  /** @param {any} a */
  function zvukArtistItem(a) {
    return {
      id: `zvuk:artist:${a.id}`,
      provider: ProviderId.ZVUK,
      kind: MusicKind.ARTIST,
      artistId: String(a.id),
      title: a.name || '',
      cover: a.cover || null,
    };
  }

  /** @param {any} p */
  function zvukPlaylistItem(p) {
    return {
      id: `zvuk:playlist:${p.id}`,
      provider: ProviderId.ZVUK,
      kind: MusicKind.PLAYLIST,
      playlistId: String(p.id),
      title: p.title || '',
      cover: p.cover || null,
      trackCount: p.track_count ?? null,
    };
  }

  /**
   * Maps a Zvuk track page to the API list shape.
   * @param {{ tracks?: any[], total?: number }} data
   * @param {Set<string>} [likedIds]
   */
  function zvukTrackPage(data, likedIds) {
    const items = (data.tracks || []).map((t) => zvukTrackItem(t, likedIds));
    return { items, total: Number(data.total ?? items.length) };
  }

  /**
   * Liked track ids for marking search/detail items; empty when unavailable.
   * @returns {Promise<Set<string>>}
   */
  async function zvukLikedSet() {
    try {
      return new Set(await zvukClient.likedIds());
    } catch {
      return new Set();
    }
  }

  /**
   * @param {number} offset
   * @param {number} limit
   * @param {URLSearchParams} params
   */
  function page(offset, limit, params) {
    return {
      offset,
      limit,
    };
  }

  /**
   * Validates a dotted IPv4 address.
   * @param {string} ip
   * @returns {boolean}
   */
  function isValidIpv4(ip) {
    const parts = String(ip).split('.');
    return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
  }

  /** @param {URL} url */
  function pageArgs(url) {
    const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 25)));
    return { offset, limit };
  }

  /**
   * Maps a provider track page to the API list shape.
   * @param {{ tracks?: any[], total?: number }} data
   */
  function trackPage(data) {
    return { items: (data.tracks || []).map(trackItem), total: Number(data.total ?? (data.tracks || []).length) };
  }

  /**
   * Handles one API request.
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {URL} url
   * @returns {Promise<boolean>} true when handled
   */
  async function handle(req, res, url) {
    const pathname = url.pathname;
    if (!pathname.startsWith('/api/')) return false;

    try {
      // ---- Events (SSE) ----
      if (req.method === 'GET' && pathname === '/api/events') {
        events.add(res);
        return true;
      }

      // ---- Devices ----
      if (req.method === 'GET' && pathname === '/api/devices') {
        return ok(res, { devices: controller.list() }), true;
      }
      if (req.method === 'POST' && pathname === '/api/devices/discover') {
        await controller.discover();
        return ok(res, { devices: controller.list() }), true;
      }
      if (req.method === 'POST' && pathname === '/api/devices') {
        const body = await readJson(req);
        if (!body.ip || !isValidIpv4(String(body.ip))) return fail(res, 400, ErrorCode.INVALID_IP, 'a valid IPv4 address is required'), true;
        const device = await controller.addDevice(String(body.ip));
        return ok(res, { device }), true;
      }
      const deviceMatch = /^\/api\/devices\/([^/]+)(\/select)?$/.exec(pathname);
      if (deviceMatch) {
        const id = decodeURIComponent(deviceMatch[1]);
        if (deviceMatch[2] && req.method === 'POST') {
          controller.select(id);
          return ok(res, { selected: id, devices: controller.list() }), true;
        }
        if (req.method === 'GET') {
          const device = controller.list().find((d) => d.id === id);
          if (!device) return fail(res, 404, ErrorCode.DEVICE_NOT_FOUND, 'Unknown device'), true;
          return ok(res, { device }), true;
        }
      }

      // ---- PromoDJ ----
      if (promoDJ && req.method === 'GET' && pathname === '/api/promodj/top100') {
        const period = (url.searchParams.get('period') || '1y').slice(0, 10);
        const mixes = await promoDJ.top100({ period });
        const { offset, limit } = pageArgs(url);
        const items = mixes.slice(offset, offset + limit).map((m) => ({
          id: m.id,
          position: m.position,
          title: m.title,
          author: m.author,
          durationSec: m.durationSec,
          styles: m.styles,
          lossless: Boolean(m.losslessUrl),
          stream: `/stream/promodj/${m.id}`,
          pageUrl: m.pageUrl,
        }));
        return ok(res, { items, total: mixes.length, offset, limit, period }), true;
      }
      const pdjMixMatch = /^\/api\/promodj\/mix\/(\d+)$/.exec(pathname);
      if (promoDJ && pdjMixMatch && req.method === 'GET') {
        const mix = await promoDJ.mix(pdjMixMatch[1]);
        if (!mix) return fail(res, 404, ErrorCode.NOT_FOUND, 'Mix not found'), true;
        const details = await promoDJ.mixDetails(mix.id).catch(() => ({ cover: null }));
        return ok(res, {
          mix: { id: mix.id, position: mix.position, title: mix.title, author: mix.author, durationSec: mix.durationSec, styles: mix.styles, lossless: Boolean(mix.losslessUrl), cover: details.cover, stream: `/stream/promodj/${mix.id}`, pageUrl: mix.pageUrl },
        }), true;
      }

      // ---- Radio Record ----
      if (radioRecord && req.method === 'GET' && pathname === '/api/radiorecord/stations') {
        const category = url.searchParams.get('category') || '';
        const all = await radioRecord.stations();
        const filtered = category ? all.filter((st) => (st.categories || []).some((c) => c.id === category)) : all;
        const { offset, limit } = pageArgs(url);
        const items = filtered.slice(offset, offset + limit).map((st) => ({
          id: st.id,
          name: st.name,
          slug: st.slug,
          cover: st.coverUrl,
          icon: st.iconUrl || null,
          categories: st.categories || [],
          playable: Boolean(radioRecord.bestStream(st)),
          stream: `/stream/radiorecord/station:${st.id}`,
        }));
        return ok(res, { items, total: filtered.length, offset, limit, categories: await radioRecord.categories() }), true;
      }
      if (radioRecord && req.method === 'GET' && pathname === '/api/radiorecord/podcasts') {
        const podcasts = await radioRecord.podcasts();
        return ok(res, {
          items: podcasts.map((p) => ({ id: String(p.id), name: p.name, description: p.description || '', cover: p.cover_vertical || p.cover_horizontal || null, talkShow: Boolean(p.talk_show) })),
          total: podcasts.length,
        }), true;
      }
      const rrPodcastMatch = /^\/api\/radiorecord\/podcast\/(\d+)$/.exec(pathname);
      if (radioRecord && rrPodcastMatch && req.method === 'GET') {
        const episodes = await radioRecord.podcastEpisodes(rrPodcastMatch[1]);
        return ok(res, {
          podcastId: rrPodcastMatch[1],
          items: episodes.map((e) => ({ id: e.id, podcastId: e.podcastId, title: e.title, artist: e.artist, cover: e.cover, createdAt: e.createdAt, stream: `/stream/radiorecord/episode:${e.podcastId}:${e.id}` })),
          total: episodes.length,
        }), true;
      }
      if (radioRecord && req.method === 'POST' && pathname === '/api/radiorecord/refresh') {
        const stations = await radioRecord.stations({ refresh: true });
        return ok(res, { total: stations.length }), true;
      }

      // ---- Podcasts (RSS) ----
      if (podcasts && req.method === 'GET' && pathname === '/api/podcasts') {
        const items = await podcasts.shows();
        return ok(res, { items, total: items.length }), true;
      }
      if (podcasts && req.method === 'GET' && pathname === '/api/podcasts/search') {
        const q = (url.searchParams.get('q') || '').trim().slice(0, 200);
        if (!q) return fail(res, 400, ErrorCode.MISSING_QUERY, 'q is required'), true;
        const { offset, limit } = pageArgs(url);
        const { items, total } = await podcasts.searchEpisodes(q, { offset, limit });
        return ok(res, { items, total, offset, limit }), true;
      }
      if (podcasts && podcastFeedStore && req.method === 'GET' && pathname === '/api/podcasts/custom') {
        return ok(res, { items: podcastFeedStore.list() }), true;
      }
      if (podcasts && podcastFeedStore && req.method === 'POST' && pathname === '/api/podcasts/custom') {
        const body = await readJson(req);
        const feedUrl = String(body.url || '').trim();
        if (!/^https?:\/\//i.test(feedUrl)) return fail(res, 400, ErrorCode.INVALID_ITEM, 'http(s) feed url is required'), true;
        try {
          const validated = await podcasts.validateFeedUrl(feedUrl);
          const feed = podcastFeedStore.add({ url: feedUrl, title: body.title ? String(body.title) : validated.title });
          return ok(res, { feed }), true;
        } catch (e) {
          return fail(res, 400, ErrorCode.INVALID_ITEM, e.message), true;
        }
      }
      const customFeedMatch = /^\/api\/podcasts\/custom\/([^/]+)$/.exec(pathname);
      if (podcasts && podcastFeedStore && customFeedMatch && req.method === 'DELETE') {
        try {
          podcastFeedStore.remove(decodeURIComponent(customFeedMatch[1]));
          return ok(res, {}), true;
        } catch (e) {
          return fail(res, 404, ErrorCode.INVALID_ITEM, e.message), true;
        }
      }
      const podcastShowMatch = /^\/api\/podcasts\/([^/]+)\/episodes$/.exec(pathname);
      if (podcasts && podcastShowMatch && req.method === 'GET') {
        const { offset, limit } = pageArgs(url);
        const { items, total } = await podcasts.episodesPage(decodeURIComponent(podcastShowMatch[1]), { offset, limit, enrich: true });
        const withProgress = items.map((ep) => ({ ...ep, progress: podcastProgressStore?.get(ep.id) ?? null }));
        return ok(res, { items: withProgress, total, offset, limit }), true;
      }

      // ---- Continue listening (albums + podcast episodes) ----
      if (req.method === 'GET' && pathname === '/api/progress/continue') {
        /** @type {Array<any>} */
        const items = [];
        if (progressStore) {
          for (const e of progressStore.list()) {
            items.push({ kind: 'album', albumId: e.key, trackId: e.trackId, positionSec: e.positionSec, title: e.title || null, cover: e.cover || null, updatedAt: e.updatedAt });
          }
        }
        if (podcastProgressStore) {
          const shows = podcasts ? await podcasts.shows().catch(() => []) : [];
          const coverByShow = new Map(shows.map((s) => [s.id, s.cover]));
          for (const e of podcastProgressStore.list()) {
            const showId = e.showId || String(e.key).split(':')[0];
            items.push({ kind: 'podcast', episodeId: e.key, showId, trackId: e.trackId, positionSec: e.positionSec, title: e.title || null, cover: e.cover || coverByShow.get(showId) || null, updatedAt: e.updatedAt });
          }
        }
        items.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
        return ok(res, { items: items.slice(0, 20) }), true;
      }

      // ---- Lossless Radio ----
      /** Maps a stored station to the API shape. @param {any} st */
      const losslessItem = (st) => ({
        id: st.id,
        name: st.name,
        genre: st.genre || null,
        description: st.description || null,
        country: st.country || null,
        site: st.site || null,
        url: st.url,
        logo: st.logo || null,
        source: st.source,
        favorite: Boolean(st.favorite),
        quality: st.quality || 'unknown',
        probe: st.probe || null,
        wiim: st.wiim || 'unverified',
        checkedAt: st.checkedAt || null,
        stream: `/stream/lossless/${encodeURIComponent(st.id)}`,
      });

      if (lossless && req.method === 'GET' && pathname === '/api/lossless/categories') {
        return ok(res, { categories: lossless.categories() }), true;
      }
      if (lossless && req.method === 'GET' && pathname === '/api/lossless/summary') {
        return ok(res, lossless.summary()), true;
      }
      if (lossless && req.method === 'GET' && pathname === '/api/lossless/stations') {
        const category = url.searchParams.get('category') || '';
        const items = lossless.byCategory(category).map(losslessItem);
        return ok(res, { items, total: items.length, category }), true;
      }
      if (lossless && stationStore && req.method === 'POST' && pathname === '/api/lossless/stations') {
        const body = await readJson(req);
        const stationUrl = String(body.url || '').trim();
        if (!/^https?:\/\//i.test(stationUrl) || stationUrl.length > 500) return fail(res, 400, ErrorCode.INVALID_URL, 'http(s) URL required'), true;
        if (!body.name) return fail(res, 400, ErrorCode.INVALID_ITEM, 'name is required'), true;
        const station = stationStore.add({ ...body, url: stationUrl });
        try {
          const validated = await lossless.validate(station.id);
          return json(res, 201, { ok: true, station: losslessItem(validated) }), true;
        } catch (e) {
          const code = /blocked address/i.test(e.message) ? ErrorCode.SSRF_BLOCKED : ErrorCode.SOURCE_UNAVAILABLE;
          return json(res, 201, { ok: true, station: losslessItem(station), probeError: { code, message: e.message } }), true;
        }
      }
      const losslessMatch = /^\/api\/lossless\/stations\/([^/]+)(\/(validate|favorite))?$/.exec(pathname);
      if (lossless && stationStore && losslessMatch) {
        const id = decodeURIComponent(losslessMatch[1]);
        const action = losslessMatch[3];
        if (action === 'validate' && req.method === 'POST') {
          const validated = await lossless.validate(id);
          return ok(res, { station: losslessItem(validated) }), true;
        }
        if (action === 'favorite' && req.method === 'POST') {
          const body = await readJson(req);
          return ok(res, { station: losslessItem(lossless.setFavorite(id, Boolean(body.favorite))) }), true;
        }
        if (!action && (req.method === 'PATCH' || req.method === 'PUT')) {
          const body = await readJson(req);
          if (body.url !== undefined && !/^https?:\/\//i.test(String(body.url))) return fail(res, 400, ErrorCode.INVALID_URL, 'http(s) URL required'), true;
          const updated = stationStore.update(id, body);
          if (body.url !== undefined) await lossless.validate(id);
          return ok(res, { station: losslessItem(lossless.get(id) || updated) }), true;
        }
        if (!action && req.method === 'DELETE') {
          stationStore.remove(id);
          return ok(res, { removed: id }), true;
        }
      }
      if (lossless && req.method === 'POST' && pathname === '/api/lossless/probe') {
        const body = await readJson(req);
        const stationUrl = String(body.url || '').trim();
        if (!/^https?:\/\//i.test(stationUrl)) return fail(res, 400, ErrorCode.INVALID_URL, 'http(s) URL required'), true;
        try {
          const result = await lossless.probeUrl(stationUrl);
          return ok(res, { probe: { ...result.format, mime: result.contentType }, status: result.status, bytesRead: result.bytesRead }), true;
        } catch (e) {
          const code = /blocked address/i.test(e.message) ? ErrorCode.SSRF_BLOCKED : ErrorCode.SOURCE_UNAVAILABLE;
          return fail(res, 400, code, e.message), true;
        }
      }

      // ---- Zvuk ----
      if (zvukClient && req.method === 'GET' && pathname === '/api/zvuk/status') {
        return (
          ok(res, {
            provider: {
              id: ProviderId.ZVUK,
              enabled: zvukClient.enabled,
              // The Zvuk API does not expose the account name: optional label.
              account: config.zvukAccountName || 'Zvuk',
              quality: zvukClient.quality,
              stats: zvukClient.stats(),
            },
          }),
          true
        );
      }
      if (zvukClient && req.method === 'GET' && pathname === '/api/zvuk/collection') {
        const [liked, playlists, history] = await Promise.all([zvukClient.liked(0, 25), zvukClient.playlists(0, 50), zvukClient.history(0, 25)]);
        const likedIds = await zvukLikedSet();
        /**
         * Maps one provider list to an API section.
         * @param {any} data
         * @param {string} listKey
         * @param {(item: any) => any} map
         */
        const section = (data, listKey, map) => ({ items: (data[listKey] || []).map(map), total: Number(data.total || 0) });
        return (
          ok(res, {
            liked: section(liked, 'tracks', (t) => ({ ...zvukTrackItem(t, likedIds), liked: true })),
            playlists: section(playlists, 'playlists', zvukPlaylistItem),
            history: section(history, 'tracks', (t) => zvukTrackItem(t, likedIds)),
          }),
          true
        );
      }
      if (zvukClient && req.method === 'GET' && pathname === '/api/zvuk/playlists') {
        const { offset, limit } = pageArgs(url);
        const data = await zvukClient.playlists(offset, limit);
        return ok(res, { items: (data.playlists || []).map(zvukPlaylistItem), total: Number(data.total || 0), offset, limit }), true;
      }
      if (zvukClient && req.method === 'GET' && pathname === '/api/zvuk/genres') {
        return ok(res, { genres: genreList() }), true;
      }
      if (zvukClient && req.method === 'GET' && pathname === '/api/zvuk/wave') {
        const limit = Math.max(1, Number(url.searchParams.get('limit') || 10));
        const genre = (url.searchParams.get('genre') || '').slice(0, 100);
        /** @param {string} key @returns {number|undefined} */
        const numeric = (key) => {
          if (!url.searchParams.has(key)) return undefined;
          const value = Number(url.searchParams.get(key));
          return Number.isFinite(value) && value >= 0 && value <= 1 ? value : undefined;
        };
        const energy = numeric('energy');
        const fun = numeric('fun');
        const data = await zvukClient.wave({
          genres: genre ? [genre] : [],
          ...(energy !== undefined ? { energy } : {}),
          ...(fun !== undefined ? { fun } : {}),
          limit,
        });
        return ok(res, { items: data.tracks.map((t) => zvukTrackItem(t)), session: data.session }), true;
      }
      if (zvukClient && req.method === 'GET' && pathname === '/api/zvuk/radio') {
        const type = String(url.searchParams.get('type') || '').toUpperCase();
        const id = (url.searchParams.get('id') || '').trim();
        const session = (url.searchParams.get('session') || '').slice(0, 200);
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return fail(res, 400, ErrorCode.INVALID_ITEM, 'valid id is required'), true;
        const data = await zvukClient.radio(type, id, { session, limit: 10 });
        return ok(res, { items: data.tracks.map((t) => zvukTrackItem(t)), session: data.session }), true;
      }
      if (zvukClient && req.method === 'GET' && pathname === '/api/zvuk/search') {
        const q = (url.searchParams.get('q') || '').trim().slice(0, 200);
        if (!q) return fail(res, 400, ErrorCode.MISSING_QUERY, 'q is required'), true;
        const type = url.searchParams.get('type') || 'track';
        const { offset, limit } = pageArgs(url);
        // One provider page per request: the API does not report a total, so a
        // short page is the only reliable end-of-results signal.
        const view = {
          track: { kind: 'track', key: 'tracks', map: zvukTrackItem },
          album: { kind: 'album', key: 'albums', map: zvukAlbumItem },
          artist: { kind: 'artist', key: 'artists', map: zvukArtistItem },
          playlist: { kind: 'playlist', key: 'playlists', map: zvukPlaylistItem },
        }[type] || { kind: 'track', key: 'tracks', map: zvukTrackItem };
        const pageIndex = Math.floor(offset / ZVUK_PAGE_SIZE);
        const within = offset - pageIndex * ZVUK_PAGE_SIZE;
        const data = await zvukClient.search(q, { kind: view.kind, page: pageIndex, limit: ZVUK_PAGE_SIZE });
        const likedIds = view.kind === 'track' ? await zvukLikedSet() : undefined;
        const all = (data[view.key] || []).map((item) => view.map(item, likedIds));
        const items = all.slice(within, within + limit);
        const total = all.length < ZVUK_PAGE_SIZE ? offset + items.length : offset + items.length + 1;
        return ok(res, { items, total, offset, limit }), true;
      }
      const zvukDetailMatch = /^\/api\/zvuk\/(album|artist|playlist)\/([A-Za-z0-9_-]+)$/.exec(pathname);
      if (zvukClient && zvukDetailMatch && req.method === 'GET') {
        const { offset, limit } = pageArgs(url);
        const fetchers = {
          album: (id, o, l) => zvukClient.album(id, o, l),
          artist: (id, o, l) => zvukClient.artist(id, o, l),
          playlist: (id, o, l) => zvukClient.playlist(id, o, l),
        };
        const data = await fetchers[zvukDetailMatch[1]](zvukDetailMatch[2], offset, limit);
        const page = zvukTrackPage(data, await zvukLikedSet());
        return ok(res, { title: '', cover: page.items[0]?.cover ?? null, ...page, offset, limit }), true;
      }
      if (zvukClient && req.method === 'POST' && (pathname === '/api/zvuk/like' || pathname === '/api/zvuk/unlike')) {
        const id = (url.searchParams.get('id') || '').trim();
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return fail(res, 400, ErrorCode.INVALID_ITEM, 'valid track id is required'), true;
        const liked = pathname.endsWith('/like');
        const data = liked ? await zvukClient.like(id) : await zvukClient.unlike(id);
        return ok(res, { id, liked, data }), true;
      }

      // ---- Playback ----
      if (req.method === 'POST' && pathname === '/api/playback/radio') {
        const body = await readJson(req);
        if (!body.provider || !body.id) return fail(res, 400, ErrorCode.INVALID_ITEM, 'provider and id are required'), true;
        const radio = { providerId: String(body.provider), itemId: String(body.id), title: body.title ? String(body.title) : undefined, mime: body.mime ? String(body.mime) : undefined, cover: body.cover ? String(body.cover) : undefined };
        const snapshot = Number(body.positionSec) > 0 ? await player.playRadioAt(radio, body.positionSec) : await player.playRadio(radio);
        return ok(res, { state: snapshot }), true;
      }
      if (req.method === 'POST' && pathname === '/api/playback/sleep') {
        const body = await readJson(req);
        const snap = await player.setSleepTimer(body.minutes);
        return ok(res, { state: { ...snap, sleepEndsAt: player.sleepInfo().sleepEndsAt } }), true;
      }
      if (req.method === 'DELETE' && pathname === '/api/playback/sleep') {
        const snap = await player.cancelSleepTimer();
        return ok(res, { state: { ...snap, sleepEndsAt: null } }), true;
      }
      if (req.method === 'GET' && pathname === '/api/playback/state') {
        return ok(res, { state: { ...state.get(), sleepEndsAt: player.sleepInfo ? player.sleepInfo().sleepEndsAt : null } }), true;
      }
      if (req.method === 'GET' && pathname === '/api/playback/queue') {
        return json(res, 200, queue.snapshot()), true;
      }
      if (req.method === 'POST' && pathname === '/api/playback/queue') {
        const body = await readJson(req);
        if (!body.trackId || !body.title) return fail(res, 400, ErrorCode.INVALID_ITEM, 'trackId and title are required'), true;
        const item = queue.add(body);
        return ok(res, { item }), true;
      }
      if (req.method === 'POST' && pathname === '/api/playback/queue/play') {
        const body = await readJson(req);
        const snapshot = await player.playNow(body);
        return ok(res, { state: snapshot }), true;
      }
      if (req.method === 'POST' && pathname === '/api/playback/queue/play-list') {
        const body = await readJson(req);
        if (!Array.isArray(body.items) || !body.items.length) return fail(res, 400, ErrorCode.INVALID_ITEM, 'items array is required'), true;
        if (!body.items.some((i) => i && i.trackId && i.title)) return fail(res, 400, ErrorCode.INVALID_ITEM, 'at least one item with trackId and title is required'), true;
        const snapshot = await player.playList(body.items, body.startIndex, body.startPositionSec);
        return ok(res, { state: snapshot }), true;
      }
      if (req.method === 'POST' && pathname === '/api/playback/queue/clear') {
        queue.clear();
        return ok(res, {}), true;
      }
      if (req.method === 'POST' && pathname === '/api/playback/queue/move') {
        const body = await readJson(req);
        queue.move(String(body.id), Number(body.toIndex));
        return ok(res, { queue: queue.snapshot() }), true;
      }
      const queueItemMatch = /^\/api\/playback\/queue\/([^/]+)$/.exec(pathname);
      if (queueItemMatch && req.method === 'DELETE') {
        queue.remove(decodeURIComponent(queueItemMatch[1]));
        return ok(res, { queue: queue.snapshot() }), true;
      }

      const commands = {
        '/api/playback/play': () => player.play(),
        '/api/playback/pause': () => player.pause(),
        '/api/playback/stop': () => player.stop(),
        '/api/playback/next': () => player.next(),
        '/api/playback/previous': () => player.previous(),
        '/api/playback/seek': async (body) => player.seek(body.positionSec),
        '/api/playback/volume': async (body) => player.setVolume(body.volume),
        '/api/playback/mute': async (body) => player.setMute(body.muted),
        '/api/playback/play-index': async (body) => player.playIndex(body.index),
      };
      if (commands[pathname]) {
        if (req.method !== 'POST') return fail(res, 405, ErrorCode.METHOD_NOT_ALLOWED, 'POST required'), true;
        const body = await readJson(req);
        const snapshot = await commands[pathname](body);
        return ok(res, { state: snapshot }), true;
      }

      // ---- Music ----
      if (req.method === 'GET' && pathname === '/api/music/search') {
        const q = (url.searchParams.get('q') || '').trim().slice(0, 200);
        if (!q) return fail(res, 400, ErrorCode.MISSING_QUERY, 'q is required'), true;
        const type = url.searchParams.get('type') || 'track';
        const { offset, limit } = pageArgs(url);
        // Keep the WiiM Home "Search: <query>" folder in sync with the last search.
        if (yandexCatalog) yandexCatalog.setQuery(q);
        const key = { track: 'tracks', album: 'albums', artist: 'artists', playlist: 'playlists', podcast: 'podcasts' }[type] || 'tracks';
        const mapItem = { tracks: trackItem, albums: albumItem, artists: artistItem, playlists: playlistItem, podcasts: albumItem }[key];
        // Provider page sizes differ by type (tracks 20, others 10); fill the
        // requested window across provider pages so any offset works.
        const PROVIDER_PAGE = type === 'track' ? 20 : 10;
        const { items, total } = await searchPage(
          async (page) => {
            const data = await yandexClient.search(q, PROVIDER_PAGE, type, page);
            return { items: (data[key] || []).map(mapItem), total: data.total };
          },
          offset,
          limit,
          PROVIDER_PAGE,
        );
        return ok(res, { items, total, offset, limit }), true;
      }

      const listEndpoints = {
        '/api/music/liked': () => yandexClient.liked,
        '/api/music/albums': () => yandexClient.likedAlbums,
        '/api/music/artists': () => yandexClient.likedArtists,
        '/api/music/playlists': () => yandexClient.playlists,
        '/api/music/history': () => yandexClient.history,
      };
      if (req.method === 'GET' && listEndpoints[pathname]) {
        const { offset, limit } = pageArgs(url);
        const data = await listEndpoints[pathname]()(offset, limit);
        if (pathname === '/api/music/albums') {
          return ok(res, { items: (data.albums || []).map(albumItem), total: Number(data.total ?? 0), offset, limit }), true;
        }
        if (pathname === '/api/music/artists') {
          return ok(res, { items: (data.artists || []).map(artistItem), total: Number(data.total ?? 0), offset, limit }), true;
        }
        if (pathname === '/api/music/playlists') {
          return ok(res, { items: (data.playlists || []).map(playlistItem), total: Number(data.total ?? 0), offset, limit }), true;
        }
        return ok(res, { ...trackPage(data), offset, limit }), true;
      }

      if (req.method === 'GET' && pathname === '/api/music/collection') {
        // One adapter process for all Collection sections.
        const data = await yandexClient.collection(25);
        /** Maps one adapter section to API items. @param {any} sec @param {(item: any) => any} map */
        const section = (sec, map) => ({ items: ((sec && (sec.tracks || sec.albums || sec.artists || sec.playlists)) || []).map(map), total: Number(sec?.total || 0) });
        return ok(res, {
          liked: section(data.liked, trackItem),
          albums: section(data.albums, albumItem),
          artists: section(data.artists, artistItem),
          playlists: section(data.playlists, playlistItem),
          history: section(data.history, trackItem),
        }), true;
      }

      if (req.method === 'GET' && pathname === '/api/music/wave/presets') {
        const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
        const limit = Math.min(1000, Math.max(1, Number(url.searchParams.get('limit') || 100)));
        const data = await yandexClient.wavePresets(offset, limit);
        return ok(res, { items: (data.presets || []).map((p) => ({ id: p.id, title: p.name, kind: 'wave', color: p.color ?? null, icon: p.icon ?? null })), total: Number(data.total || 0), offset, limit }), true;
      }
      if (req.method === 'POST' && pathname === '/api/music/wave/shake') {
        const data = await yandexClient.waveShake();
        return ok(res, { shaken: Boolean(data.ok) }), true;
      }
      if (req.method === 'GET' && pathname === '/api/music/wave') {
        const { limit } = pageArgs(url);
        const station = (url.searchParams.get('station') || '').slice(0, 100);
        const data = await yandexClient.wave(Math.min(limit, 25), station || undefined);
        return ok(res, { ...trackPage(data), station: station || 'user:onyourwave' }), true;
      }

      if (req.method === 'GET' && pathname === '/api/music/genres') {
        const data = await yandexClient.genres();
        return ok(res, { genres: data.genres || [] }), true;
      }

      if (req.method === 'GET' && pathname === '/api/music/discovery') {
        // One adapter process for all Discovery sections (see Yandex-API limits).
        const data = await yandexClient.discovery(20);
        return ok(res, {
          newReleases: (data.new_releases || []).map(albumItem),
          chart: (data.chart || []).map(trackItem),
          personal: (data.personal || []).map(playlistItem),
        }), true;
      }

      const trackMatch = /^\/api\/music\/track\/([^/]+)$/.exec(pathname);
      if (trackMatch && req.method === 'GET') {
        const data = await yandexClient.trackInfo(decodeURIComponent(trackMatch[1]));
        return ok(res, { track: trackItem(data.track) }), true;
      }

      const albumMatch = /^\/api\/music\/album\/(\d+)$/.exec(pathname);
      if (albumMatch && req.method === 'GET') {
        const { offset, limit } = pageArgs(url);
        const data = await yandexClient.album(albumMatch[1], offset, limit);
        return ok(res, { title: data.title || '', cover: data.cover || null, progress: progressStore?.get(albumMatch[1]) ?? null, ...trackPage(data), offset, limit }), true;
      }
      const artistMatch = /^\/api\/music\/artist\/(\d+)$/.exec(pathname);
      if (artistMatch && req.method === 'GET') {
        const { offset, limit } = pageArgs(url);
        const data = await yandexClient.artist(artistMatch[1], offset, limit);
        return ok(res, { title: data.title || '', cover: data.cover || null, ...trackPage(data), offset, limit }), true;
      }
      const playlistMatch = /^\/api\/music\/playlist\/(\d+)\/(\d+)$/.exec(pathname);
      if (playlistMatch && req.method === 'GET') {
        const { offset, limit } = pageArgs(url);
        const data = await yandexClient.playlist(`${playlistMatch[1]}:${playlistMatch[2]}`, offset, limit);
        return ok(res, { title: data.title || '', cover: data.cover || null, ...trackPage(data), offset, limit }), true;
      }

      return fail(res, 404, ErrorCode.NOT_FOUND, `Unknown API route: ${req.method} ${pathname}`), true;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (/No WiiM device selected/.test(message)) return fail(res, 409, ErrorCode.WIIM_NOT_SELECTED, message), true;
      if (/End of queue|Start of queue|Invalid queue index/.test(message)) return fail(res, 409, ErrorCode.QUEUE_BOUNDARY, message), true;
      if (/timeout/i.test(message)) return fail(res, 504, ErrorCode.TIMEOUT, message), true;
      if (/UPnP/.test(message)) return fail(res, 502, ErrorCode.WIIM_ERROR, message), true;
      warn('API error', message);
      return fail(res, 502, ErrorCode.PROVIDER_ERROR, message), true;
    }
  }

  return { handle };
}
