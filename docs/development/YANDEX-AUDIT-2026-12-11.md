# Yandex adapter audit (2026-12-11)

Scope: `scripts/yandex_adapter.py`, `src/providers/yandex/adapter-client.mjs`,
`src/streaming/yandex-proxy.mjs`, library `yandex-music==3.2.3` (installed and
introspected). Method: code reading + live read-only comparisons (no library
mutations: no likes, no feedback sent during the audit).

## Findings

1. **Lossless signing is duplicated and divergent.** The adapter hand-signs
   `get-file-info` with `DEFAULT_SIGN_KEY` and header
   `X-Yandex-Music-Client: YandexMusicAndroid/24023621`. The library's
   `Client.tracks_file_info()` hits the same endpoint with `DESKTOP_SIGN_KEY`
   and `YandexMusicDesktopAppWindows/5.95.0`. Live comparison on track
   `13101513`: both return `flac-mp4`, same CDN host/path, same object size
   (35,465,223 bytes), Range `206` works on both. The library path is
   equivalent, so the hand-rolled signing can be dropped.
2. **Library semantics differ in one important way:** with
   `quality="lossless"` the server returns the *best available* file when no
   lossless exists (verified: track `15762606` → `aac-mp4` 256 kbps). The
   adapter must gate on `codec.startswith("flac")` and otherwise fall through
   to the existing MP3/AAC path, preserving current behaviour.
3. **`encraw` is not usable in the streaming path.** The library returns a
   `key`; decryption happens inside `FileDownloadInfo.download_bytes()` via
   the `cryptography` extra. Our Node proxy pipes bytes raw, so `encraw`
   would stream encrypted audio to WiiM. Stay on `transport="raw"`; do not
   add the `crypto` extra.
4. **Rotor sessions work read-only.** `rotor_session_new("user:onyourwave")`
   returned a session id, batch id and 5 tracks; `rotor_session_tracks()`
   with the issued ids as `queue` returned the next batch
   (`unknown_session=False`, no overlap). The adapter is a one-shot process
   per command, so session state must be persisted (file in the cache dir)
   keyed by station; a missing/unknown session must fall back to the legacy
   `rotor_station_tracks()` aggregation.
5. **Feedback events need real playback signals.** `trackFinished` must come
   from the natural-end detection that already exists in
   `src/playback/state.mjs` (`ended` → `onTrackEnd`), not from URL fetches.
   `skip` is inferred when the playing track changes/stops well before its
   duration. `trackStarted` fires on the first PLAYING observation of a
   session-issued track id. Dedupe is required on both sides (Node tracker
   and the persisted Python state).
6. **Ynison is out of scope for the playback path.** It is a websocket
   protocol where the client presents a `device_id` (by default derived from
   the token); multiple clients with the same id displace each other
   (`YnisonDeviceDisplacedError`). Requires extra deps (`betterproto`,
   `websockets>=13`, i.e. `yandex-music[ynison]`), which are not installed.
   Representing WiiM as a Ynison device would add a second control plane
   next to the working DLNA path with no proven benefit. Research only.
7. **Duplicated function definitions** in the adapter (`cmd_history`,
   `cmd_collection`, `cmd_new_releases`, `cmd_chart` are defined twice,
   verbatim). Harmless (last definition wins) but confusing; remove the
   first copies.
8. **Silent exception swallowing** in `cmd_collection`/`cmd_discovery`
   section loaders and `get_lossless_url`: sections degrade to empty lists
   without any diagnostic. Keep the degradation, add stderr diagnostics
   (adapter stderr is the diagnostics channel; stdout stays pure JSON).

## Decision table

| Area | Decision |
|---|---|
| Lossless URL | Library `tracks_file_info(transport="raw")`, gate `codec` starts with `flac`, else existing MP3/AAC fallback |
| `encraw` / crypto extra | Not used |
| My Wave | Rotor session with persisted state + legacy fallback; feedback `started/finished/skip` from real playback transitions, deduped |
| Ynison | Research document only, no integration, no new deps |
| Error handling | Section-level degradation kept, stderr diagnostics added; feedback failures are non-fatal |
| Schema mismatch | Library default handling kept; adapter already defensively `getattr`s models |
