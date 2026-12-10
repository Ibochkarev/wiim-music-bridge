# API

Статус: предложение (Phase 1). Реализуется поэтапно; существующие `/admin/*` сохраняются.

## 0. Общие правила

- JSON везде, кроме SSE, media-потоков и HTML-страниц.
- Same-origin: SPA и API на одном Node-сервере.
- Авторизация: HTTP Basic (как сейчас) для `/admin/*` и `/api/*`, если задан `WMB_ADMIN_PASSWORD`.
- Ошибки: `{ "ok": false, "error": { "code": "wiim_offline", "message": "..." } }`.
  `code` стабилен и локализуется клиентом; `message` — английский технический fallback.
- HTTP-коды: 400 (валидация), 401 (auth), 404 (нет объекта), 409 (конфликт состояния),
  502 (ошибка WiiM/провайдера), 504 (таймаут).
- POST: проверка `Origin`/`Sec-Fetch-Site` (CSRF). Тело ограничено.
- Все команды WiiM идут через backend; frontend не обращается к UPnP WiiM напрямую.
- Секреты (токен) никогда не возвращаются.

## 1. System (существующее)

### `GET /healthz`

```json
{ "ok": true, "version": "0.2.0" }
```

Без Basic auth (только локальный статус, без секретов и данных) — для Docker healthcheck и
systemd watchdog. Не раскрывает конфигурацию.

### `GET /admin/api/status`

```json
{
  "ok": true,
  "version": "0.2.0",
  "friendlyName": "WiiM Music Bridge",
  "baseUrl": "http://192.0.2.10:8899",
  "uptimeSec": 123,
  "node": "v24.14.1",
  "python": "/path/.venv/bin/python",
  "mediaDir": "/path/assets",
  "language": "ru",
  "adminAuth": true,
  "yandex": { "enabled": true, "activeChildren": 0, "cachedTracks": 3, "inflightTracks": 0 },
  "ssdp": { "running": true, "host": "192.0.2.10", "lastNotifyAt": "2026-12-10T05:56:26.131Z" },
  "recentStreams": [ { "at": "...", "trackId": "158480148", "codec": "flac-mp4", "bitrate": null, "status": 206, "contentType": "audio/mp4", "range": "bytes=0-" } ]
}
```

### `GET /admin/api/logs`
`{ "ok": true, "logs": [ { "at": "...", "level": "info", "message": "..." } ] }` (ring buffer 500)

### `POST /admin/api/logs/clear`
`{ "ok": true }`

## 2. Music (новое)

Общий формат списка:

```json
{
  "ok": true,
  "items": [
    { "id": "yandex:track:158480148", "provider": "yandex", "kind": "track",
      "trackId": "158480148", "title": "snake", "artist": "skyfall beats",
      "album": "snake", "cover": "https://...", "durationSec": 180 }
  ],
  "total": 20, "offset": 0, "limit": 20
}
```

| Endpoint | Параметры | Источник |
|---|---|---|
| `GET /api/music/search` | `q`, `type=track|album|artist|playlist`, `offset`, `limit` | adapter `search` |
| `GET /api/music/liked` | `offset`, `limit` | `liked` |
| `GET /api/music/albums` | `offset`, `limit` | `liked-albums` |
| `GET /api/music/artists` | `offset`, `limit` | `liked-artists` |
| `GET /api/music/playlists` | `offset`, `limit` | `playlists` |
| `GET /api/music/history` | `offset`, `limit` | `history` |
| `GET /api/music/wave` | `limit` | `wave` |
| `GET /api/music/discovery` | — | `new-releases`, `chart`, `personal` |
| `GET /api/music/album/:id` | `offset`, `limit` | `album` |
| `GET /api/music/artist/:id` | `offset`, `limit` | `artist` |
| `GET /api/music/playlist/:owner/:kind` | `offset`, `limit` | `playlist` |

`kind` в ответе: `track`, `album`, `artist`, `playlist`. Для альбома/плейлиста треки
запрашиваются о��дельным endpoint'ом.

## 3. Playback (новое)

### `GET /api/playback/state`

```json
{
  "ok": true,
  "device": { "id": "wiim-192.0.2.20", "name": "Медиа комната", "model": "WiiM Pro Receiver", "online": true },
  "transport": { "state": "PLAYING", "status": "OK" },
  "track": { "uri": "http://192.0.2.10:8899/yandex/stream/158480148", "title": "snake", "artist": "skyfall beats", "durationSec": 180 },
  "positionSec": 12,
  "volume": 30,
  "muted": false,
  "updatedAt": "2026-12-10T06:00:00.000Z",
  "stale": false
}
```

При недоступном WiiM: `device.online=false`, `transport.state="UNKNOWN"`, `stale=true`.

### Queue

| Endpoint | Тело | Поведение |
|---|---|---|
| `GET /api/playback/queue` | — | `{ok, items:[{id, provider, trackId, title, artist, album, cover, durationSec}], currentIndex}` |
| `POST /api/playback/queue` | `{trackId, provider?, title, artist, album?, cover?, durationSec?}` | добавить в конец |
| `POST /api/playback/queue/play` | элемент | play now (заменить текущий) |
| `DELETE /api/playback/queue/:id` | — | удалить |
| `POST /api/playback/queue/clear` | — | очистить |
| `POST /api/playback/queue/move` | `{id, toIndex}` | переставить |

### Commands

| Endpoint | Тело | Проверка |
|---|---|---|
| `POST /api/playback/play` | — | `PLAYING` |
| `POST /api/playback/pause` | — | `PAUSED_PLAYBACK` |
| `POST /api/playback/stop` | — | `STOPPED` |
| `POST /api/playback/next` | — | новый TrackURI/состояние |
| `POST /api/playback/previous` | — | новый TrackURI/состояние |
| `POST /api/playback/seek` | `{positionSec}` | позиция из GetPositionInfo |
| `POST /api/playback/volume` | `{volume}` (0–100) | повторный GetVolume |
| `POST /api/playback/mute` | `{muted}` | повторный GetMute |

Ответ команды: `{ok:true, state:<как /api/playback/state>}` или ошибка.
Команды, не подтверждённые устройством, не считаются успешными.

## 4. Devices (новое)

| Endpoint | Тело | Ответ |
|---|---|---|
| `GET /api/devices` | — | `{ok, devices:[{id, ip, name, model, online, selected}]}` |
| `POST /api/devices/discover` | — | `{ok, found: n}` (SSDP MediaRenderer) |
| `POST /api/devices` | `{ip}` | `{ok, device}` (ручное добавление по description.xml) |
| `GET /api/devices/:id` | — | `{ok, device}` |
| `POST /api/devices/:id/select` | — | `{ok, selected: id}` |

`id` устройства стабилен: UDN или `wiim-<ip>` до получения UDN.

## 5. Events (SSE)

`GET /api/events` → `text/event-stream`.

```text
event: state
data: { ...как /api/playback/state... }

event: queue
data: { "ok": true, "items": [...], "currentIndex": 0 }

event: device
data: { "ok": true, "devices": [...] }

event: playbackError
data: { "ok": false, "error": { "code": "wiim_offline", "message": "..." } }
```

- Heartbeat комментарий каждые 15 с.
- Клиент переподключается (EventSource) автоматически.
- SSE не заменяет REST: начальное состояние всегда через `GET`.

## 6. Существующие Yandex endpoints (сохраняются)

| Endpoint | Назначение |
|---|---|
| `GET /admin/yandex/search?q=` | поиск + установка query DLNA-папки |
| `GET /admin/yandex/resolve?id=` | resolve потока |
| `POST /admin/yandex/like?id=` / `unlike` | избранное |

## 7. Ограничения контракта

- Состояние WiiM — polling, возможна задержка до интервала опроса.
- Очередь сервера не синхронизирована с очередью WiiM Home (см. `WEB-PLAYER.md`).
- Фактический декодированный формат на WiiM недоступен (`Lossless Reported`).
- Громкость/mute зависят от подтверждённой поддержки RenderingControl.
