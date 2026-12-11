# Ynison research (2026-12-11)

Scope: `yandex_music.ynison` in `yandex-music==3.2.3`, read-only source
inspection. No integration, no extra dependencies installed.

## What Ynison is

Ynison is Yandex Music's live player-state protocol over websocket: all of a
user's devices publish/subscribe playback state, so play/pause/next/volume
sync across devices. In the library:

- `YnisonClient` / `YnisonClientAsync` — long-lived connections with state
  listeners (`on_state`, `on_error`), `connect()/disconnect()/session()`,
  and command methods `pause()`, `resume()`, `next_track()`,
  `previous_track()`, `set_volume()`.
- `simple` / `simple_async` — one-shot helpers (`get_state`,
  `get_current_track`, `get_devices`, `pause`, ...) that open a fresh
  websocket, do one action and close.
- The subpackage is **not** imported by the main package; it needs the
  `yandex-music[ynison]` extra (`betterproto`, `websockets>=13`), which is
  not installed in this project.
- Every client presents a `device_id`; the default is deterministically
  derived from the OAuth token. Two clients with the same `device_id`
  displace each other (`YnisonDeviceDisplacedError`).

## Answers to the research questions

1. **Can WiiM Pro be represented as a separate Ynison device?**
   Technically a bridge process could register a virtual device (its own
   `device_id`) and mirror commands to DLNA. But that presents a *software*
   device speaking for the WiiM; it is not the WiiM joining the ecosystem,
   and sharing the token-derived default id would displace the user's real
   clients.
2. **Can playback state be synchronized with Yandex Music?**
   Yes — that is Ynison's purpose — but the bridge would have to translate
   DLNA state (polled UPnP snapshots, no fine-grained events) into Ynison
   state updates and vice versa. Coarse and lossy compared to the device's
   own clients.
3. **Can Ynison drive real playback through the existing DLNA path?**
   Only by relaying: Ynison command -> bridge -> DLNA AVTransport. Adds a
   second control plane over the path that already works from Web UI and
   WiiM Home.
4. **Can Ynison be a source of queue/state?**
   It exposes the *current* playable and device list, not a browsable queue
   or catalog. The DLNA ContentDirectory remains the catalog.
5. **Protocol limitations**
   - Extra deps (`betterproto`, `websockets`) not in requirements.
   - `device_id` displacement: careless use kicks the user's other clients.
   - One-shot `simple` helpers open a websocket per action (slow vs DLNA).
   - State is coarse (current track/device), no seek-bar fidelity beyond
     what the publisher sends.
6. **Relation to DLNA catalog and WiiM API**
   Orthogonal. DLNA = catalog + rendering control on the LAN; WiiM API =
   device control; Ynison = cross-device state sync in Yandex's cloud.
   Nothing in the current architecture needs the third plane.
7. **Practical benefit for this project**
   None proven. Cross-device sync (start on phone, continue on WiiM) is
   already effectively handled by the user picking the bridge in WiiM Home.
   Ynison would add deps, a long-lived websocket, and displacement risk.

## Recommendation

Do not integrate Ynison into the playback path. Revisit only if a concrete
requirement appears (e.g. "resume the exact Yandex app playback on WiiM")
and after a separate PoC with its own `device_id`, never the token-derived
default. No imitation of official Yandex devices, no auth bypass attempts.
