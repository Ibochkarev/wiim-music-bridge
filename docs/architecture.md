# Architecture

```text
                    iPhone
                      |
                      v
                  WiiM Home
                      |
                Home Music Share (UPnP/DLNA control point)
                      |
                      v
              WiiM Music Bridge (this project)
          +-----------+-----------+
          |                       |
          v                       v
      Node.js                 Python
   DLNA MediaServer       Yandex Music adapter
   stream proxy           (yandex-music library)
          |                       |
          +-----------+-----------+
                      |
                HTTP Stream (Range)
                      |
                      v
                   WiiM Pro (DLNA renderer)
```

## Node.js

- SSDP (UDP 1900) advertisement + M-SEARCH responder.
- UPnP device/service descriptions, SOAP control endpoints.
- ContentDirectory (Browse/Search), ConnectionManager.
- DIDL-Lite generation and catalog tree.
- HTTP streaming: local media and provider passthrough proxy with Range/HEAD.
- Admin UI/API, diagnostics, logging.
- Python adapter lifecycle: queue, retry, dedup, cancellation.

## Python adapter

`scripts/yandex_adapter.py` is the only component that talks to Yandex Music:
auth, search, collection, playlists, albums, artists, history, discovery, My Wave,
likes, and stream resolution (signed `get-file-info` for FLAC, MP3 fallback).

Contract: stdout = exactly one JSON document, stderr = diagnostics, non-zero exit on error.

## Key decisions

- No transcoding: streams are passed through; the renderer decodes.
- Stable object IDs (`yandex:album:<id>`, ...), never list positions.
- Provider-specific logic is isolated from the DLNA layer.
- Signed URLs are cached briefly and refreshed once on upstream 401/403.
- `protocolInfo` is conservative (`audio/mpeg`) while the actual codec is announced via
  HTTP `Content-Type`; the WiiM renderer probes the stream (verified with MP3 and FLAC).

Подробнее: `docs/development/POC-AUDIT.md`, `docs/architecture/proposed-architecture.md`,
`docs/development/PROVIDERS.md`.
