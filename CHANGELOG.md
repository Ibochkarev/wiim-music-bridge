# Changelog

All notable changes to this project are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versioning follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Web UI and Web Player (Vue 3 + TypeScript + Vite): catalog, search, queue, devices,
  mini player / Now Playing, monitoring, settings; light/dark/system themes; en/ru i18n.
- WiiM controller: SSDP discovery, manual device add, AVTransport/RenderingControl
  commands, playback state polling and SSE updates.
- Server-side playback queue and web API (`/api/music/*`, `/api/playback/*`, `/api/devices/*`, `/api/events`).
- Dockerfile and compose deployment (host network for SSDP).
- DLNA MediaServer (SSDP, ContentDirectory, ConnectionManager, DIDL-Lite).
- HTTP streaming proxy with Range/HEAD support and no transcoding.
- Yandex Music provider: search, liked tracks/albums/artists/playlists, own playlists,
  albums, artists, listening history, new releases, chart, My Wave, personal playlists
  (Playlist of the Day, Premiere, ...), likes/unlikes via admin API.
- Lossless FLAC resolution via signed `get-file-info` with MP3 fallback.
- Admin UI (`/admin`): status, search with like buttons, live logs, stream diagnostics.
- Optional HTTP Basic auth for admin endpoints.
- Unit and integration tests; GitHub Actions CI.
- systemd unit and installation/configuration/security/troubleshooting docs.

### Changed
- Split the monolithic PoC server into modules with JSDoc type checking.
- Adapter calls are serialized, deduplicated, retried and cancellable.
- Removed the local "Test Music" browse tree (local HTTP media stays for diagnostics).

### Fixed
- Liked tracks failed with `id:album:album` request.
- Track switching timed out due to parallel Yandex requests.
- SOAP action dispatch matched `GetSearchCapabilities` as `Search`.
- Search criteria parser took the class name instead of the user query.

## [0.1.0] - 2026-12-10

Initial proof of concept: DLNA server discoverable by WiiM Home, Yandex Music
browse/playback on WiiM Pro.
