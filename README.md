# WiiM Music Bridge

A local UPnP/DLNA bridge that lets you browse and play music services on **WiiM** devices through the familiar **WiiM Home** app.

WiiM Home has no native integration for many music services. This project exposes them as a standard **UPnP/DLNA MediaServer**, so WiiM Home's *Home Music Share* can browse the catalog and the WiiM renderer plays the audio. The first provider is **Yandex Music**.

> Status: pre-1.0 (latest release: v0.5.1). Verified on a real WiiM Pro with WiiM Home across all four providers; the Web UI/Web Player is under active development.

## Features

- UPnP/DLNA MediaServer: SSDP, ContentDirectory (Browse/Search), ConnectionManager, DIDL-Lite.
- Yandex Music catalog: search, liked tracks/albums/artists/playlists, own playlists, albums, artists, listening history, new releases, chart, personal playlists (Playlist of the Day, Premiere, ...), My Wave.
- HTTP audio streaming with `GET/HEAD/Range`, seek support, no transcoding.
- Lossless FLAC when the service provides it, MP3 fallback otherwise.
- Radio streaming mode: infinite streams with ICY passthrough and reconnect; LIVE label
  and stream quality (codec/resolution/bitrate) shown in Now Playing.
- Stable object IDs, provider-side pagination, in-memory caching.
- Web UI + Web Player (Vue 3 + TypeScript + Vite) at `/`: catalog, search, queue, device
  selection, mini player / Now Playing, monitoring and settings. Light/dark/system themes,
  EN/RU interface, responsive from FullHD down to phones.
- WiiM controller: SSDP discovery, manual device add, AVTransport and RenderingControl
  (play/pause/stop/next/previous/seek/volume/mute), playback state over SSE.
- Optional HTTP Basic auth for admin and control APIs.
- Optional HTTPS for the Web UI/API (DLNA and media stay on HTTP for the renderer).
- Node.js + Python; no database. The Vue frontend is built at development time and served by the same Node process.

## Screenshots

Web UI at 1440×990 (dark theme):

![Now Playing](assets/readme/now-playing.png)

![Overview](assets/readme/overview.png)

![Radio Record stations](assets/readme/radio-record.png)

![Music collection](assets/readme/music.png)

<details>
<summary>All sections</summary>

![Search](assets/readme/sections/search.png)

![Queue](assets/readme/sections/queue.png)

![Devices](assets/readme/sections/devices.png)

![Monitoring](assets/readme/sections/monitoring.png)

![Settings](assets/readme/sections/settings.png)

![PromoDJ](assets/readme/sections/promodj.png)

![Lossless Radio](assets/readme/sections/lossless.png)

![Playlist](assets/readme/sections/collection.png)

![Podcast episodes](assets/readme/sections/podcast.png)

</details>

## Architecture

```text
                    iPhone
                      |
                      v
                  WiiM Home
                      |
                Home Music Share
                      |
                      v
              WiiM Music Bridge
       +--------------+--------------+
       |              |              |
       v              v              v
  DLNA Server     Web API      WiiM Controller
       |              |              |
       |         Playback State      |
       |         Playback Queue      |
       +--------------+--------------+
                      |
              Music Providers (Python)
                      |
                HTTP Stream
                      |
                      v
                   WiiM Pro
```

The browser is a remote control: audio always flows from the provider through the
bridge to the WiiM renderer, never through the browser.

Node.js handles DLNA/UPnP, the catalog tree, HTTP streaming and the admin API.
The Python adapter is the only component that talks to Yandex Music.

## Supported devices

- **WiiM Pro** (verified: discovery, browse, playback, full transport matrix — play/pause/next/previous/seek/volume/mute/stop).
- Other WiiM/Linkplay devices with DLNA Home Music Share are likely to work but are untested.

## Supported providers

- **Yandex Music** (primary; unofficial API): collection, search, albums, artists,
  playlists, history, discovery, My Wave.
- **Radio Record**: stations grouped by category, podcasts and episodes (official API).
- **Lossless Radio**: 34 curated internet radio stations with ffprobe-verified
  codec/resolution from CD quality up to true Hi-Res 24/192 (playback confirmed
  on WiiM Pro for stations marked compatible), plus user-added stations with
  SSRF-safe URL validation.
- **PromoDJ**: Top 100 mixes for the year or month, streamed through the bridge.

## Requirements

- Node.js >= 22
- Python 3.10+ with the packages from `requirements.txt`
- A LAN where DLNA multicast is allowed

## Installation

```bash
git clone https://github.com/Ibochkarev/wiim-music-bridge.git
cd wiim-music-bridge

npm ci
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm run build -w wiim-music-bridge-web

cp .env.example .env    # add YANDEX_MUSIC_TOKEN
npm start
```

See `docs/installation.md` for the full guide: Linux/systemd and step-by-step
ARM64 installs (Raspberry Pi 64-bit, Khadas VIM2 Max on Armbian — verified on
real hardware). On Linux, `sudo ./scripts/install.sh` does the whole setup;
add `--no-ui` for a headless DLNA-only install (no frontend build).

### Docker (quick start, Linux)

```bash
docker compose -f deploy/compose.yaml up -d --build
```

Host networking is required for SSDP/multicast. On Docker Desktop (macOS/Windows) DLNA
discovery is not supported - use native installation there. Details:
`docs/installation.md` §10.

## Configuration

All settings live in `.env` (CLI flags override some of them):

```env
YANDEX_MUSIC_TOKEN=...
WMB_LANGUAGE=en                 # en | ru catalog titles
WMB_ADMIN_PASSWORD=...           # protects /admin
```

Full reference: `docs/configuration.md`.

## Running

```bash
npm run build:web   # production SPA (frontend/dist) served by the Node server
npm start
# or
node src/main.mjs --port 8899 --name "WiiM Music Bridge"
```

Development UI: `npm run dev:web` (Vite on :5173 with a proxy to the bridge on :8899).

Optional HTTPS for the Web UI/API (DLNA stays on HTTP): `scripts/gen-self-signed-cert.sh`
(or a trusted local cert via `mkcert`), then set `WMB_TLS_CERT` / `WMB_TLS_KEY` in `.env`
(Web UI on `https://<ip>:8443`).

The server prints its LAN URL, e.g. `http://192.168.1.10:8899`. If a VPN is active and the
wrong interface is detected, set `WMB_ADVERTISE_IP`.

## Connecting from WiiM Home

1. Open WiiM Home on your phone (same LAN).
2. **Browse → Home Music Share → WiiM Music Bridge**.
3. Open **Yandex Music** and browse or play.

Use the Web UI Search page to search Yandex Music; the query also becomes the
`Search: <query>` folder in WiiM Home (re-enter the folder to refresh).

## Audio quality

Quality is reported at three levels:

- **Source reported** — what Yandex says (`flac-mp4`, `mp3` 320/192...).
- **Stream observed** — what the proxy actually sends (ffprobe-verified FLAC 44.1 kHz/16-bit
  or MP3, byte count matches `Content-Length`).
- **Renderer reported** — WiiM does not expose the decoded format (`actualQuality` is empty).

We therefore say **Lossless Reported** for tracks, never "Lossless Verified"
(stations carry a separate probe-verified quality field). Details:
`docs/audio-quality.md` and `LOSSLESS-WIIM-COMPATIBILITY.md`.

## Limitations

- Unofficial Yandex Music API: it can change or break without notice.
- FLAC is not available for every track; MP3 fallback is used.
- DLNA `Search` from the WiiM Home UI has not been observed; folder-based search is used.
- `protocolInfo` for Yandex tracks is conservative (`audio/mpeg`); radio items announce their real MIME.
- Audiobooks are not implemented yet (roadmap); Radio Record podcasts and episodes are supported.
- No transcoding, ever: if a format is unavailable, a different available format is used.

## Development

```bash
npm test                 # backend unit + integration tests (node:test)
npm run typecheck        # JSDoc types (tsc --noEmit)
npm run test -w wiim-music-bridge-web
npm run typecheck:web
npm run dev:web          # Vite dev server with proxy to :8899
node scripts/ui-audit.mjs  # UI audit at 1440x990 + 1920x1080 via Chrome DevTools MCP
#                          (needs the bridge and Vite dev server running; screenshots
#                           and report.json land in .cache/ui-audit/)
```

## Troubleshooting

`docs/troubleshooting.md` (server not visible, playback issues, search, VPN, port conflicts).

## Security

- Admin endpoints use HTTP Basic auth when `WMB_ADMIN_PASSWORD` is set; keep the service in your LAN.
- No port forwarding, no UPnP port mapping.
- The token stays in `.env` (chmod 600) and is never logged.
- See `SECURITY.md` to report a vulnerability privately.

## Roadmap

- [x] Radio Record podcasts and episodes in the catalog and player; general audiobooks still P2
- [x] Search categories (albums/artists/playlists) in ContentDirectory Search (WiiM Home UI support unverified)
- [x] Provider registry (Yandex, Radio Record, PromoDJ, Lossless Radio); more services e.g. Zvuk still P2
- [x] Yandex genres tree in Web UI Discovery and DLNA, mapped to playable wave stations
- [x] Docker image and compose deployment (SSDP inside Docker still needs a Linux host check)
- [ ] Audiobooks and Zvuk: no usable unofficial API found yet (see `docs/STATUS.md`)
- [x] Verified ARM64 deployment (Khadas VIM2 Max on Armbian: healthz, search, SSDP, playback)

See `CHANGELOG.md` and [`docs/STATUS.md`](docs/STATUS.md) for the current state.

## Contributing

Issues and PRs are welcome: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`.
Please keep the stack (Node.js + Python) and avoid unnecessary dependencies.

## License

Apache License 2.0 — see [`LICENSE`](LICENSE).

## Disclaimer

This is an independent project. It is not affiliated with, endorsed by, or supported by
WiiM, Linkplay, or Yandex. Music playback requires your own valid subscription and account.
