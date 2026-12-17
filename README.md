# WiiM Music Bridge

Bring your music services into **WiiM Home** through a local UPnP/DLNA bridge.

WiiM Home can already see a DLNA server, but it has no native integration for
many music services. This project runs a small local server that exposes them
as a standard **UPnP/DLNA MediaServer** (SSDP, ContentDirectory,
ConnectionManager, DIDL-Lite) and proxies the audio to your **WiiM** renderer.
Open *Browse → Home Music Share* in WiiM Home and everything is there.

> **Status:** pre-1.0 · latest release **v0.8.0** · Zvuk provider on main (unreleased)
> · verified on a real WiiM Pro with WiiM Home. The Web UI/Web Player is under
> active development.

![Now Playing](assets/readme/now-playing.png)

## Features

**DLNA server & streaming**

- UPnP/DLNA MediaServer: SSDP, ContentDirectory (Browse/Search), ConnectionManager, DIDL-Lite.
- HTTP streaming with `GET/HEAD/Range` and seek, never transcode.
- Lossless FLAC when the service provides it, MP3 fallback otherwise.
- Radio mode: infinite streams, ICY passthrough, reconnect and a jitter buffer.

**Music providers** (see the table below)

- Yandex Music, Zvuk, Radio Record, Lossless Radio, PromoDJ and RSS podcasts.

**Web UI + Web Player** (`/`)

- Catalog, search, queue, devices, monitoring and settings in one Vue 3 SPA.
- Zvuk page: collection, search and personal wave next to the Yandex Music pages.
- Now Playing with artwork, quality info, timeline and a sleep timer.
- Continue-listening shelf: album/audiobook and podcast episode progress.
- Add your own podcast RSS feeds; search across podcast episodes.
- Light/dark/system themes, EN/RU, responsive from Full HD down to phones.

**WiiM control**

- SSDP discovery, manual device add, AVTransport and RenderingControl
  (play/pause/stop/next/previous/seek/volume/mute), playback state over SSE.

**Deployment**

- Node.js + Python, no database; the built frontend is served by the same process.
- Optional HTTPS for the Web UI/API (DLNA and media stay on HTTP).
- Optional HTTP Basic auth for admin and control APIs.
- macOS, Linux, ARM64; Docker (Linux host networking); one-command Linux installer.

## Supported providers

| Provider | What you get | Source |
| --- | --- | --- |
| **Yandex Music** | Search, liked tracks/albums/artists/playlists, own playlists, albums, artists, history, new releases, chart, personal playlists, My Wave, genres tree, audiobooks (as podcast albums) | unofficial API via Python adapter |
| **Zvuk** | Search, liked tracks, own playlists, albums, artists, history, personal wave with genre seeds, entity radio | unofficial GraphQL API (token) |
| **Radio Record** | Stations grouped by category, podcasts and episodes | official API |
| **Lossless Radio** | 34 curated internet radio stations, probe-verified from CD quality up to Hi-Res 24/192, plus your own stations | curated catalog + ffprobe probe |
| **PromoDJ** | Top 100 mixes for the year or month, streamed through the bridge | official site |
| **Podcasts (RSS)** | 13 shows out of the box (A State of Trance, Русский час, Marusya FM, Hexagon Radio, Record Club Show and more Radio Record dance shows at 320 kbps) plus any feed you add | publisher RSS |

Zvuk setup, catalog tree and limitations: [`docs/zvuk.md`](docs/zvuk.md).

## Quick start

### Requirements

- Node.js >= 22
- Python 3.10+ with the packages from `requirements.txt`
- A LAN where DLNA multicast is allowed

### Install (native)

```bash
git clone https://github.com/Ibochkarev/wiim-music-bridge.git
cd wiim-music-bridge

npm ci
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm run build -w wiim-music-bridge-web

cp .env.example .env    # add YANDEX_MUSIC_TOKEN and/or ZVUK_TOKEN
npm start
```

### One-command Linux install

```bash
sudo ./scripts/install.sh        # packages, Node, venv, build, systemd
sudo ./scripts/install.sh --no-ui  # headless: DLNA + APIs only
```

### Docker

```bash
docker compose -f deploy/compose.yaml up -d --build
```

Host networking is required for SSDP/multicast. On Docker Desktop (macOS/Windows)
DLNA discovery is not supported - use a native install there.

Full guides: [`docs/installation.md`](docs/installation.md) (Linux/systemd,
Raspberry Pi 64-bit, Khadas VIM2 Max on Armbian - verified on real hardware,
Docker).

## Connecting from WiiM Home

1. Open WiiM Home on your phone (same LAN).
2. **Browse → Home Music Share → WiiM Music Bridge**.
3. Open a provider (e.g. **Yandex Music**) and browse or play.

The Web UI Search page searches Yandex Music; the query also becomes the
`Search: <query>` folder in WiiM Home (re-enter the folder to refresh).
Zvuk has its own page (`/zvuk`) with collection, search and wave.

## Running

```bash
npm run build:web   # production SPA (frontend/dist) served by the Node server
npm start
# or
node src/main.mjs --port 8899 --name "WiiM Music Bridge"
```

The server prints its LAN URL, e.g. `http://192.168.1.10:8899`. The Web UI is on
the same port; with TLS enabled it is also served over HTTPS on `:8443`
(DLNA and media stay on HTTP for the renderer). If a VPN is active and the wrong
interface is detected, set `WMB_ADVERTISE_IP`.

Development UI: `npm run dev:web` (Vite on :5173 with a proxy to the bridge).

## Configuration

All settings live in `.env` (CLI flags override some of them):

```env
YANDEX_MUSIC_TOKEN=...
ZVUK_TOKEN=...                  # optional: the `auth` cookie value from zvuk.com
ZVUK_QUALITY=lossless           # lossless (FLAC first) | high (MP3 320) | normal (MP3 128)
WMB_LANGUAGE=en                 # en | ru catalog titles
WMB_ADMIN_PASSWORD=...           # protects /admin
```

How to obtain each token: [`docs/configuration.md`](docs/configuration.md).

Optional HTTPS for the Web UI/API: run `scripts/gen-self-signed-cert.sh`
(or use a trusted local cert from `mkcert`) and set `WMB_TLS_CERT` / `WMB_TLS_KEY`.

Full reference: [`docs/configuration.md`](docs/configuration.md).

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
                  Music Providers
             (Yandex: Python, Zvuk: Node)
                      |
                 HTTP Stream
                      |
                      v
                   WiiM Pro
```

The browser is a remote control: audio always flows from the provider through the
bridge to the WiiM renderer, never through the browser.

Node.js handles DLNA/UPnP, the catalog tree, HTTP streaming and the admin API.
The Python adapter is the only component that talks to Yandex Music; Zvuk (GraphQL),
the radio providers and podcasts are native Node modules in `src/providers/`.

## Supported devices

- **WiiM Pro** - verified: discovery, browse, playback, full transport matrix
  (play/pause/next/previous/seek/volume/mute/stop).
- Other WiiM/Linkplay devices with DLNA Home Music Share are likely to work but
  are untested.

## Audio quality

Quality is reported at three levels:

- **Source reported** - what the provider says (`flac-mp4`, `mp3` 320/192...).
  Zvuk serves FLAC as FLAC-in-MP4 (`audio/mp4`) and MP3 otherwise.
- **Stream observed** - what the proxy actually sends (ffprobe-verified FLAC
  44.1 kHz/16-bit or MP3, byte count matches `Content-Length`).
- **Renderer reported** - WiiM does not expose the decoded format
  (`actualQuality` is empty).

That is why tracks say **Lossless Reported**, never "Lossless Verified"
(stations carry a separate probe-verified quality field). Details:
[`docs/audio-quality.md`](docs/audio-quality.md) and
[`LOSSLESS-WIIM-COMPATIBILITY.md`](LOSSLESS-WIIM-COMPATIBILITY.md).

## Screenshots

Web UI at 1440×900, dark theme.

| | |
| --- | --- |
| ![Overview](assets/readme/overview.png) Overview | ![Music](assets/readme/music.png) Music |
| ![Podcasts](assets/readme/podcasts.png) Podcasts | ![Radio Record](assets/readme/radio-record.png) Radio Record |

<details>
<summary>All sections</summary>

![Search](assets/readme/sections/search.png)

![Queue](assets/readme/sections/queue.png)

![Devices](assets/readme/sections/devices.png)

![Monitoring](assets/readme/sections/monitoring.png)

![Settings](assets/readme/sections/settings.png)

![PromoDJ](assets/readme/sections/promodj.png)

![Lossless Radio](assets/readme/sections/lossless.png)

![Album](assets/readme/sections/collection.png)

![Podcast episodes](assets/readme/sections/podcast.png)

</details>

<details>
<summary>Yandex Music capabilities</summary>

![Liked music](assets/readme/yandex/liked.png)

![Discovery](assets/readme/yandex/discovery.png)

![Genres](assets/readme/yandex/genres.png)

![Chart](assets/readme/yandex/chart.png)

![My playlists](assets/readme/yandex/playlists.png)

![Listening history](assets/readme/yandex/history.png)

![Album](assets/readme/yandex/album.png)

![Artist](assets/readme/yandex/artist.png)

![Audiobooks search](assets/readme/yandex/audiobooks.png)

</details>

<details>
<summary>Zvuk capabilities</summary>

![Collection](assets/readme/zvuk/collection.png)

![Search](assets/readme/zvuk/search.png)

![Album](assets/readme/zvuk/album.png)

![Wave](assets/readme/zvuk/wave.png)

</details>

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

Current test counts: 185 backend, 9 Python adapter, 10 frontend.

## Roadmap

- [x] Provider registry (Yandex, Zvuk, Radio Record, PromoDJ, Lossless Radio, Podcasts)
- [x] Zvuk: catalog, streaming (FLAC when available), wave, entity radio, likes, Web UI
- [ ] Zvuk FLAC-in-MP4 playback on WiiM hardware
- [x] Search categories (albums/artists/playlists) in ContentDirectory Search
- [x] Yandex genres tree in Web UI Discovery and DLNA
- [x] Docker image and compose deployment (SSDP inside Docker still needs a Linux host check)
- [x] Yandex audiobooks via podcast albums (MP3 chapters, no lossless)
- [x] Verified ARM64 deployment (Khadas VIM2 Max on Armbian)
- [x] RSS podcast provider with custom feeds, episode search and 13 dance shows
- [x] Continue-listening progress for albums/audiobooks and podcast episodes
- [x] Sleep timer, next-track prefetch, signed-URL refresh counters
- [ ] Live URL-expiry reproduction on the renderer
- [ ] Docker SSDP check on a Linux host

See [`CHANGELOG.md`](CHANGELOG.md) and [`docs/STATUS.md`](docs/STATUS.md) for the current state.

## Limitations

- Unofficial Yandex Music and Zvuk APIs: they can change or break without notice.
- Zvuk serves FLAC inside an MP4 container (`audio/mp4`); FLAC-in-MP4 playback on WiiM is not verified on hardware yet, MP3 320 is the fallback.
- FLAC is not available for every track; MP3 fallback is used.
- Audiobooks come from Yandex as podcast albums (MP3 chapters; no lossless
  variant exists there).
- Podcast archives are limited by the publishers' RSS: Acast exposes only the
  recent PRISMATIC episodes, for example.
- DLNA `Search` from the WiiM Home UI has not been observed; folder-based search
  is used.
- `protocolInfo` for tracks (Yandex and Zvuk) is conservative (`audio/mpeg`); radio
  items announce their real MIME.
- No transcoding, ever: if a format is unavailable, a different available format
  is used.

## Troubleshooting

[`docs/troubleshooting.md`](docs/troubleshooting.md): server not visible,
playback issues, search, VPN, port conflicts.

## Security

- Admin endpoints use HTTP Basic auth when `WMB_ADMIN_PASSWORD` is set; keep the
  service on your LAN.
- No port forwarding, no UPnP port mapping.
- The token stays in `.env` (chmod 600) and is never logged.
- See [`SECURITY.md`](SECURITY.md) to report a vulnerability privately.

## Contributing

Issues and PRs are welcome: [`CONTRIBUTING.md`](CONTRIBUTING.md),
[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md). Please keep the stack
(Node.js + Python) and avoid unnecessary dependencies.

## License

Apache License 2.0 - see [`LICENSE`](LICENSE).

## Disclaimer

This is an independent project. It is not affiliated with, endorsed by, or
supported by WiiM, Linkplay, Yandex, or Zvuk (Sber). Music playback requires your
own valid subscription and account.
