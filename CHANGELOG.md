# Changelog

All notable changes to this project are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versioning follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.9.0] - 2026-12-17

### Added
- Zvuk provider over the unofficial GraphQL API with `X-Auth-Token` auth:
  DLNA catalog (collection, liked tracks, playlists, history, search,
  albums, artists, playlists), personal wave with genre seeds, entity radio
  for track/artist/release/playlist and two-way likes.
- Zvuk streaming through the bridge: FLAC-in-MP4 when the service provides
  it, MP3 320/128 fallback, Range/HEAD/seek and signed-URL refresh.
- Zvuk Web UI: collection, search and wave pages, album/artist/playlist
  details, track radio, provider card in Settings, artwork, EN/RU copy.
- Provider-aware playback plumbing: stream URIs, playback events, prefetch
  and wave auto-refill work for both Yandex and Zvuk.
- Shared stream-proxy core with per-provider upstream allowlists.
- DLNA Search now merges results from every enabled provider catalog.
- `scripts/zvuk_spike.mjs` diagnostics, `docs/zvuk.md`, Zvuk screenshots in
  the README, `robots.txt` and `llms.txt`.

### Fixed
- Queue ids stay unique when the same catalog item is added twice (the
  catalog id used to overwrite the generated queue id).
- Relative Zvuk image paths (`/static/avatar/...`) resolve against zvuk.com
  instead of the bridge origin.
- MiniPlayer progressbar now has an accessible name; the Now Playing button
  no longer overrides its visible label.
- The Zvuk page search placeholder no longer says "Yandex Music".
- Podcast auto-next on natural end: the `onTrackEnd` info argument was dropped
  in `main.mjs`, and a `null === null` match routed podcast ends through the
  Yandex track path. Both fixed and covered by `playback-state.test.mjs`.
- Now Playing adapts to large screens (two-column stage at >=64rem) and to
  short/wide screens (sleep row no longer collapses the grid). Verified at
  800×480, 1024×768, 390×844 and 1920×1080.
- Podcasts page scrolls to the episode list after selecting a show; loading
  skeletons now mirror the real show-card/episode/row layouts.

### Changed
- `streamRefresh` in the admin status is now `yandexStreamRefresh`, next to
  `zvukStreamRefresh`.
- README EN/RU restructured as a product-style guide; all screenshots refreshed.

## [0.8.0] - 2026-12-13

### Added
- Two dance podcast shows: «Русский час» (Radio Record, DJ Baldin;
  320 kbps MP3, weekly) and Don Diablo's Hexagon Radio (192 kbps MP3,
  600+ episode archive). Both appear in the Web UI Podcasts page and
  the DLNA Podcasts catalog.
- Seven more Radio Record dance shows at 320 kbps (measured from the
  MP3 frame header): Record Club Show, Record Superchart, Record
  Megamix, Record Release, Nejtrino & Baur, Gvozd (250 episodes each)
  and «Колбасный Цех» (40 episodes), plus Marusya FM (1000 episodes,
  320 kbps; Disco Marusya dance mixes, TOP-20 chart and Kino po radio
  in one publisher feed).

### Fixed
- ASOT podcast now opens: the official interview feed lives only on
  Spotify/Anchor domains, which return 403 from RU networks. The entry now
  uses the weekly A State of Trance radio show RSS (100 MP3 episodes).
- Audiobook progress tracker no longer records radio/podcast positions
  against a stale queue album: it only records when the renderer is
  actually playing that queue track (matched by stream URI).
- Podcast feeds load in parallel with short timeouts, brief failure
  caching and a fallback URL (ASOT mirrors to mapetr.moe); the Web UI
  uses a longer request timeout for podcast endpoints. One dead or
  slow feed no longer blocks the whole Podcasts page.

## [0.7.0] - 2026-12-13

### Added
- Yandex audiobooks via podcast albums: adapter `podcast` search, Web UI
  "Audiobooks" search tab, DLNA Search mixes podcast albums into results.
  Chapters play as regular tracks (MP3 192; no lossless variant exists).

## [0.6.0] - 2026-12-13

### Added
- One-command Linux installer `scripts/install.sh` (packages, Node >= 22
  tarball when missing/old, clone/update, venv, deps, optional frontend
  build, systemd service) with a `--no-ui` headless mode.
- Optional UI at runtime: `--no-ui` / `WMB_DISABLE_UI=1` serves DLNA + APIs
  only (404 for the SPA), so the bridge can run without building the frontend.
- Track like buttons now toggle (like/unlike) with a state-aware menu label;
  liked tracks are marked on load in Music.
- Detailed ARM64 installation guide (`docs/installation.md` §6–7: Raspberry Pi
  OS 64-bit and Khadas VIM2 Max on Armbian — verified end-to-end on real
  hardware 2026-12-13, including SSDP, search and playback).

### Fixed
- Search pagination: album/artist/playlist "Load more" stalled at the first
  page because provider pages for those types hold 10 items, not 20; windows
  are now filled across provider pages for any offset.
- Radio streaming proxy now holds a ~2.5 s jitter cushion between the
  upstream reader and the renderer, absorbing short stalls/reconnects on
  marginal Hi-Res feeds (e.g. Radio Club 80 24/192 from RU): measured lag
  vs realtime ≤2.1 s with zero stall intervals over 90 s.

## [0.5.1] - 2026-12-13

### Fixed
- Album/artist/playlist pages: Play-all and row playback now queue the whole
  loaded list via the new `POST /api/playback/queue/play-list` endpoint instead
  of playing a single track, so Next/Previous walk the list instead of
  reporting "End of queue" right after the first track. The same list-context
  playback now applies to Music (liked/history/chart/wave) and Search rows.
- Lossless Radio favorites now work for curated stations too (favorite ids
  persisted in the station store); previously the heart button failed with
  "Station not found" for every curated station.
- `play-list` validates its payload: items without trackId/title now yield
  a clean 400 instead of a 502.

## [0.5.0] - 2026-12-13

### Added
- Lossless Radio expanded from 8 to 34 curated stations (all verified by ffprobe and
  played on WiiM Pro): Radio Club 80 in true Hi-Res (Trance/Retro/Clasicos 24/192,
  Rock 24/96), Frequence 3 network (Dance/Gold/Urban/World 24/48), six more Radio
  Paradise FLAC channels (CD), TrancePulse (24/44.1), Distorsion FM + BDPST Rock,
  and the SECTOR network (Progressive 24/48, Jazz 24/96, Classical 24/48, five
  24/44.1 channels). New quality buckets `lossless-24` and `lossless-other` with
  corrected thresholds, new DLNA/UI genre categories Trance and Dance, stations
  sorted by verified quality. This closes the long-standing Hi-Res 24/96+ blocker:
  24/192 streams now play on the device (renderer-reported format still unavailable).
- Rotor Sessions for My Wave: the adapter creates a session once and
  continues it across requests (persisted in `.cache/yandex-wave-session.json`),
  with the legacy `rotor_station_tracks` aggregation as fallback. Feedback
  `started/finished/skip` is derived from real playback transitions on the
  WiiM and deduplicated on both sides; verified live (started/skip).
- Python unit tests for the adapter (`tests/python/`, stdlib unittest, run in CI).
- 120-minute stability soak on WiiM Pro (Radio Paradise Main, FLAC): 120/120 polls
  PLAYING, 0 failures, backend RSS flat (80 MB → 76 MB). New reusable
  `scripts/stability-soak.mjs` (polls transport/health/RSS, restores volume, stops playback).
- Hi-Res re-check on WiiM Pro: FLAC 24-bit/44.1 kHz verified playing (bridge probe +
  device state). The 24/96 and 24/192 blockers from that check were later resolved
  via Radio Club 80 — see the Lossless Radio expansion above.

### Changed
- Lossless resolution now uses the library's `tracks_file_info`
  (`transport=raw`) instead of hand-signed `get-file-info` requests; verified
  equivalent on a live track. The MP3/AAC fallback is unchanged, `encraw`
  remains unused.
- Adapter diagnostics: section failures in collection/discovery and
  file-info errors now log the exception type to stderr instead of being
  swallowed silently. Removed duplicated function definitions in the adapter.

### Fixed
- Layout stability (CLS): document locked to one viewport, stable scrollbar
  gutter, fixed-height mini player, and skeletons mirroring their real layouts.
  Measured CLS 0.0004 on every route under Slow 4G + 4x CPU.
- Yandex adapter errors now return a clean `{"error": ...}` JSON document
  instead of a Python traceback on stderr (the streaming proxy answers 502
  instead of noisy failures).

## [0.4.1] - 2026-12-11

### Added
- CSRF tokens for browser-facing mutations: `GET /api/csrf-token` issues a per-process
  HMAC token required in the `x-csrf-token` header (the SPA attaches and refreshes it
  automatically), on top of the existing Origin check.
- Host allowlist for the Web API/admin surface (loopback, LAN interfaces, `WMB_ALLOWED_HOSTS`)
  as a DNS-rebinding defense; unknown Host headers get 403.

## [0.4.0] - 2026-12-11

### Added
- Yandex genres tree (36 genres, 159 subgenres) in the Web UI Discovery tab and in DLNA
  (Discovery → Genres), joined with playable wave stations: 27 top genres and 134
  subgenres resolve to `genre:<id>` rotor stations. Audiobook genres exist in the tree
  but have no playable station/API yet.

### Fixed
- Mobile (390px) audit pass: long mono URLs in Devices "Advanced" wrap inside the card
  instead of overflowing the viewport; inputs, the settings segmented control, player
  small buttons and range thumbs reach 44px targets on coarse pointers.
- UI audit script now covers the mobile viewport (390x844 touch emulation) and
  light-theme passes (`--theme`, `--lang`), and skips deliberate ellipsis lines,
  absolutely-positioned decor and the skip link in overflow/target checks.

## [0.3.0] - 2026-12-11

### Added
- Provider registry shared by DLNA and the Web API.
- Radio streaming mode (infinite streams, ICY passthrough, reconnect, abort).
- Lossless Radio provider: curated + user stations, categories, favorites, validation,
  SSRF protection with DNS/IP checks and IP pinning, Web UI and DLNA.
- Radio Record provider: official station catalog with categories and icons,
  podcasts and episodes from the official API, Web UI and DLNA.
- PromoDJ provider: Top 100 mixes (year/month), real covers, Web UI and DLNA.
- `POST /api/playback/radio`, generic `/stream/<provider>/<id>` endpoint.
- Radio artwork in the player state; LIVE label for infinite streams.
- `GET /api/lossless/categories` and backend-driven category chips on the Lossless page.
- Stream quality in Now Playing (codec, resolution, bitrate, MIME) from provider
  catalogs and stream diagnostics; WiiM itself does not report the decoded format.
- Skeleton loaders for Radio Record stations/podcasts, Lossless, PromoDJ and episodes.
- Inline station editing and inline stream-check errors on the Lossless page.
- `LOSSLESS-WIIM-COMPATIBILITY.md`: real WiiM Pro format/HTTP matrix.
- Seven verified FLAC 16/44.1 stations (Radio Paradise mixes, Naim Radio/Jazz/Classical)
  in the Lossless Radio catalog; Radio Paradise and Naim Jazz playback PASS on WiiM Pro.
- Unit coverage for `describeStream`/`streamInfoLabel` (9 backend tests).
- Radio Record keeps the last successful catalog/podcasts/episodes when an
  upstream refresh fails (11 backend tests total in this area).

### Changed
- ContentDirectory accepts multiple provider catalogs; radio resolvers may be async.
- Playback state carries `streamInfo`; radio streams are recorded in diagnostics.
- Empty queue and empty queue preview are no longer rendered.
- Error and empty states are now mutually exclusive across catalog pages.
- Relative time and uptime use localized units in the Russian UI.
- Radio stream diagnostics carry codec/resolution/bitrate from the provider catalog;
  Monitoring shows e.g. `flac 16/44.1` instead of `?`.
- Live streams show LIVE instead of `0:00` in the mini player and queue.
- Overview uses the localized transport state instead of the raw `PLAYING`.
- Russian labels for Settings diagnostics and a relative SSDP notify time on Devices.
- 44.1 kHz shown precisely (16/44.1) in Lossless and Now Playing.
- Overview shows LIVE for infinite streams instead of a zero duration.
- Hidden labels for Monitoring/Lossless inputs; consistent X icon in the queue.
- Search tabs now re-run the search instead of rendering stale results of another type.
- Yandex search pagination: "Load more" now fetches the next provider page instead of an empty slice.
- Now Playing uses the two-column layout from 800px and fits 800x480 with almost no scrolling.
- Russian plural forms for results/tracks/stations counts (1 результат, 2 результата, 5 результатов).
- "Now Playing" added to the mobile More sheet.
- CoverArt falls back to initials on broken images; skeletons announce loading state.
- Stream diagnostics no longer infer FLAC from `application/ogg` alone (only a verified probe sets the codec).
- Design pass: stronger page title (28px), cool-tinted shadows, tabular figures in metrics,
  compact single-line mobile topbar.
- Network/provider errors are mapped to localized, human-readable messages instead of raw `fetch failed`.
- Empty states get an icon and calmer composition; duplicate search hint removed.
- AAC 96 kbps is no longer labeled "Lossy 192"; a generic Lossy status is used for sub-192 bitrates.
- Now Playing redesigned as one Tidal/Yandex-style panel: artwork beside metadata, timeline and
  transport in a single card; equal-height spacing removed, larger track title, no duplicate live label,
  compact mobile artwork so transport fits the viewport; radio icon instead of a bare initial.
- Player polish: single status/quality pill row, hidden album line when it repeats the title,
  container-scaled cover fallback, thinner progress track.
- Lossless Radio cards: wider layout from tablet up, two-line station names, bottom-pinned actions,
  localized curated genres and human-readable blocked-address errors in station forms.
- Radio Record: all 117 stations reachable via "Load more" pagination (was only the first 25),
  two-line names, bottom-pinned play buttons, swipeable category row on phones,
  station icons inverted in the light theme.
- PromoDJ: HTML entities decoded in mix titles/styles (parser), aligned duration column,
  two-line titles and inline duration on phones, friendly load-more errors, hidden 0/0 counter.
- Search: inline input+button form, locale-grouped result counts (1 055 827), two-line card titles,
  no blank subtitle on artist cards, swipeable type tabs on phones.
- Queue: inline two-step clear confirmation instead of a native dialog, auto-scroll to the current
  track on open, uniform row heights with the duration always visible on phones, and spacing between
  the clear-queue header and the list (was flush).
- Devices: spacing between the section header and the add-device form, and inside the advanced
  details section (were flush); audited all pages for similar flush adjacencies.
- Monitoring: inline two-step clear-logs confirmation instead of a native dialog, compact mobile
  log controls, and no confusing duplicated table header on phones.
- Settings: language switcher no longer stretches to full card width; diagnostics stack
  label/value on phones so long paths wrap cleanly instead of mid-word.
- Collection detail pages: back link to Music, playlist pagination ("Load more"), real
  titles/covers from the API for playlists and artists, no numeric-id headings, hidden 0/0
  counters, and friendly error toasts on Music/Search/Collection pages.
- Now Playing redesigned after WiiM Home: always-dark immersive sheet with cover-driven
  ambient background, single tan quality pill, white round play button, full-width volume,
  glass device bar at the bottom; two-column layout on wide short screens.
- Collection detail pages restyled after WiiM Home: cover-wash gradient header, glass round
  back/refresh buttons, large centered cover, big round play button, find-on-page filter;
  the playing track's equalizer now overlays its cover thumbnail.
- Mini player on phones is now a floating dark-glass pill (round cover, device name,
  track · artist, white play/pause) with a progress hairline on its top edge, floating
  above the tab bar; the scrollable content is allowed to shrink in the flex shell.
- Light theme rebuilt on true-neutral grays: no lavender cast, softer borders, stronger
  diffuse card shadows, deeper semantic colors for pills and status text.
- Accent color changed from indigo/lavender to steel blue in both themes (buttons,
  links, focus rings, progress and equalizers follow the tokens; contrast verified
  at 4.6:1 or better for every text pairing).
- Reading measure on wide screens: track lists (Music, Search, Collection), the queue
  and PromoDJ mixes are capped at 1024px like the collection header, and Settings is a
  centered 1024px column instead of stretching full width; cover images decode async.
  List-form page roots (Music, Search, Queue, PromoDJ, Collection, podcast) share the
  same 1024px measure so headers, controls and lists align on wide screens.
- Mobile touch polish: inputs use a 16px font so iOS Safari no longer auto-zooms on
  focus, `viewport-fit=cover` with safe-area padding for the tab bar, mini-player pill,
  More sheet and toasts, no tap highlight flash, no double-tap zoom delay, and contained
  overscroll in the content pane. Theme-color meta updated to the new light background.
- Input placeholders use the muted text token in both themes instead of the browser
  default, and the track-row menu now flips upward based on the scroll pane edge (on
  phones it used to open under the mini-player pill with items clipped).
- Menus and sheets now close on Escape (track row menu, player menu, mobile More sheet —
  the sheet also closes on outside click); tabular figures for queue/track times; the
  podcast back link is a full-height touch target; the lossless edit cancel button is
  labeled for screen readers. Audited Discovery, podcast episodes, devices details and
  search results at 1440px/FullHD.
- Micro-interaction pass: station/podcast cards lift on hover, row and player menus pop
  in with a short scale/fade, toasts clear the mobile tab bar and mini pill, the log-level
  select gets a custom chevron, skeletons are more visible on the light backdrop, smooth
  anchor scrolling follows reduced-motion, and the Now Playing cover loads eagerly.
  Also fixed a console error on every track-menu open (currentTarget read after await)
  and gave the find-on-page input an id/name.
- Keyboard and forms pass: track rows are focusable and play on Enter/Space, the
  add-device form explains an invalid IPv4 inline (red border + hint, aria-invalid),
  native checkboxes/radios use the accent color, and the monitoring streams grid
  columns shrink on medium screens instead of overflowing (audited at 200% zoom proxy).
- Accessibility pass: measured WCAG contrast for both themes and fixed the failures
  (light muted text darkened; dark accent text gets its own lighter token for links,
  playing-track titles and active tabs), styled WebKit scrollbars, accent text selection,
  and the page transition now respects prefers-reduced-motion. Overview log lines no longer
  force a horizontal scrollbar in the content pane.
- Wide-screen polish (1440px and FullHD audited): page content capped at 1480px and centered,
  collection header capped at 1024px, search form capped at 896px with an initial empty
  state, four-tile stat rows now stretch full width (auto-fit), overview log lines wrap
  instead of clipping, disabled buttons dimmed, and the player ambient no longer overflows
  the viewport on tall screens (sheet is positioned).
- Design-system pass across all pages: deeper indigo accent instead of pastel lavender,
  larger corner radii (cards 22px, covers 16px), pill-shaped buttons and round icon buttons,
  filled status pills (no longer stretched full-width), gradient cover fallbacks, cover and
  equalizer chip on the Queue "Now on WiiM" card, filled topbar device chip.
- Dev-mode mutations fixed: the Vite proxy now rewrites the Origin header, so the bridge's
  CSRF guard accepts POSTs from the dev server (play, queue, volume, add station previously
  failed with a raw 403 "Forbidden" in dev); cross-origin/403 errors are mapped to a
  localized message instead of the raw status text.
- Lossless Radio: station removal uses the inline two-step confirmation instead of a native
  dialog, and the summary hero uses two explicit columns (an auto-fit grid with a full-width
  note row used to squeeze both metrics into narrow wrapped columns).
- Now Playing: the favorite action works for tracks started outside our queue (the Yandex
  track id is parsed from the stream URI in `usePlayer`), and the mini player is hidden on
  the Now Playing page on wide screens where the full transport already duplicates it.
- Overview log lines wrap again: a stray `nowrap`/ellipsis rule overrode the intended wrap
  and clipped every long line.
- Reusable UI audit (`scripts/ui-audit.mjs`, Chrome DevTools MCP): every route at 1440x990
  and FullHD with horizontal-overflow, clipped-text, small-target, broken-image,
  unlabeled-input and console-error checks plus screenshots in `.cache/ui-audit/`.

## [0.2.0] - 2026-12-10

Second proof-of-concept release: modular server, Web UI/Web Player, WiiM control,
HTTPS and Docker packaging.

### Added
- Web UI and Web Player (Vue 3 + TypeScript + Vite): catalog, search, queue, devices,
  mini player / Now Playing, monitoring, settings; light/dark/system themes; en/ru i18n.
- WiiM controller: SSDP discovery, manual device add, AVTransport/RenderingControl
  commands, playback state polling and SSE updates.
- Server-side playback queue and web API (`/api/music/*`, `/api/playback/*`, `/api/devices/*`, `/api/events`).
- Optional HTTPS for the Web UI/API (`WMB_TLS_CERT`/`WMB_TLS_KEY`); DLNA stays on HTTP.
- Dockerfile and compose deployment (host network for SSDP).
- Yandex Music catalog sections: liked albums/artists/playlists, own playlists, albums,
  artists, listening history, new releases, chart, My Wave, personal playlists
  (Playlist of the Day, Premiere, ...), likes/unlikes via admin API.
- ContentDirectory Search by media class (track/album/artist/playlist) and pagination.
- Admin dashboard: status, search with like buttons, live logs, stream diagnostics.
- Optional HTTP Basic auth, CSRF origin check, rate limiting and upstream allowlist.
- Unit, integration and stability tests (43 backend, 8 frontend); GitHub Actions CI.
- systemd unit, Docker deployment and installation/configuration/security/troubleshooting docs.

### Changed
- Split the monolithic PoC server into modules with JSDoc type checking.
- Adapter calls are serialized, deduplicated, retried and cancellable; a single
  `collection`/`discovery` call replaces several adapter processes.
- Removed the local "Test Music" browse tree (local HTTP media stays for diagnostics).
- The admin page is now the Vue SPA; `/admin` redirects to `/`.

### Fixed
- Liked tracks failed with `id:album:album` request.
- Track switching timed out due to parallel Yandex requests.
- SOAP action dispatch matched `GetSearchCapabilities` as `Search`.
- Search criteria parser took the class name instead of the user query.
- Search by albums/artists/playlists returned empty results.
- Stale volume after a slider change; WiiM selection lost on restart.
- Mobile horizontal overflow on long paths; mini player scrolled out of view.

## [0.1.0] - 2026-12-10

Initial proof of concept, verified on a real WiiM Pro with WiiM Home.

### Added
- UPnP/DLNA MediaServer: SSDP advertisement and M-SEARCH, device/service descriptions,
  ContentDirectory Browse, ConnectionManager, DIDL-Lite.
- HTTP media streaming with GET/HEAD/Range (206/416) for local test files.
- Yandex Music adapter (`yandex-music`): search, liked tracks, track resolution,
  signed lossless FLAC (`get-file-info`) with MP3 fallback.
- Stream proxy for Yandex Music without transcoding, with adapter queue,
  resolve deduplication, retry and cancellation.
- Minimal admin endpoints for diagnostics.
- Project documentation for the PoC audit, test matrix and architecture decisions.
