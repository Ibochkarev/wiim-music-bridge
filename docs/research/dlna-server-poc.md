# Phase 2 — Minimal DLNA MediaServer PoC

Статус: **PASS (критический gate пройден на реальном устройстве)**

Дата проверки: 2026-12-10

## Цель
Поднять минимальный UPnP/DLNA MediaServer, который WiiM Home увидит в Home Music Share и с которого WiiM Pro сможет проиграть тестовый трек.

## Реализация (PoC)

Точка входа: `src/main.mjs` (Node.js, без внешних npm-зависимостей; модули в `src/`).

Реализовано:
- SSDP UDP socket (1900), multicast membership на LAN IP `192.168.1.108`
- SSDP `NOTIFY alive` (периодически) + ответы на `M-SEARCH`
- HTTP server (`192.168.1.108:8899`)
- UPnP device description (`/device.xml`, `MediaServer:1`, `DMS-1.50`)
- ContentDirectory SCPD + control (`Browse`, `Search` stub, caps, system update id)
- ConnectionManager SCPD + control (GetProtocolInfo / GetCurrentConnectionIDs / GetCurrentConnectionInfo)
- DIDL-Lite (container/album/item + `res protocolInfo`)
- HTTP media endpoint с `GET/HEAD/Range`, `Accept-Ranges`, `ContentFeatures.DLNA.ORG`, `transferMode.dlna.org`

Статический каталог:
- `Test Music` (container)
  - `Test Album` (musicAlbum)
    - `test-tone-440hz.mp3` (musicTrack)

## Локальные проверки (автоматизированные)

- `node --check` по всем модулям `src/` — OK
- `GET /device.xml` — OK
- SOAP Browse `ObjectID=0` — OK (возвращён container `Test Music`)
- SOAP Browse `ObjectID=album:1` — OK (возвращён item `test-tone-440hz` с `res` URL)
- Media `HEAD` + `Range: bytes=0-9` — `206 Partial Content` OK

## Реальный тест (WiiM Home / WiiM Pro) — PASS

Подтверждено пользователем:
- Сервер `WiiM Music Bridge` появился в Home Music Share: **да**
- Каталог открылся: **да**
- Трек воспроизвёлся на WiiM Pro: **да**

## Наблюдения по логу (фактические)

Источник лога: `/tmp/wmb-dlna.log`

- WiiM Home (iPhone, `192.168.1.188`, UA `WiiMHome/26111913 ... Darwin/27.3.0`) запросил `/device.xml` и `/contentdirectory.xml`.
- WiiM Home вызвал `ContentDirectory:Browse`:
  - `ObjectID="0" BrowseDirectChildren StartingIndex=0 RequestedCount=0 Filter="*"`
  - `ObjectID="0" BrowseDirectChildren StartingIndex=0 RequestedCount=500 Filter="*"` (дважды)
  - `ObjectID="music:1" BrowseDirectChildren StartingIndex=0 RequestedCount=500`
  - `ObjectID="album:1" BrowseDirectChildren StartingIndex=0 RequestedCount=500`
- WiiM Pro (`192.168.1.183`, UA `Lavf/58.76.100`) запросил media:
  - `GET /media/1/test-tone-440hz.mp3` с `Range bytes=0-289688/289689` (206)
  - повторный `GET` с тем же Range (206)
- `Search` запросов не наблюдалось.
- `GetSearchCapabilities/GetSortCapabilities/GetSystemUpdateID` запросов не наблюдалось.
- ConnectionManager control вызовов не наблюдалось.

## Ограничения / риски

- `SearchCaps` сейчас пустой (поэтому отсутствие Search в UI пока не интерпретируем как невозможность).
- DIDL минимальный (нет duration/artwork/bitrate/PN профиля DLNA) — надо расширять осторожно.
- Тест был на одном коротком MP3 (tone). Нужны тесты на реальных треках/formatах.
- Не проверены seek/pause/next/prev/queue на этом этапе формально (пользователь подтвердил playback).

## Renderer-reported (WiiM Pro, UPnP AVTransport)

Запрошено напрямую у WiiM Pro (`http://192.168.1.183:49152/upnp/control/rendertransport1`):

- `GetTransportInfo` → `CurrentTransportState=PAUSED_PLAYBACK`, `CurrentTransportStatus=OK`.
- `GetPositionInfo` → `TrackURI=http://192.168.1.108:8899/yandex/stream/23311184.mp3`, `TrackDuration=00:04:16`, `RelTime=00:00:00`.
- `GetMediaInfo` → `CurrentURIMetaData` содержит `ytrack:23311184`, `dc:title=Invisible Sun`, `upnp:artist=The Prodigy`.
- `song:actualQuality` в метаданных **пустой** — WiiM не сообщает фактический кодек/качество через UPnP.
- HTTP API WiiM на порту 80 (`httpapi.asp`) в ходе проверки отвечал `connection refused` (порт закрыт), UPnP на 49152 работает.

## Стабильность (проверено)

- UUID устройства сохраняется между перезапусками (`.cache/device-uuid.txt`).
- Пагинация ContentDirectory: `StartingIndex=5, RequestedCount=3` → `NumberReturned=3`, `TotalMatches=20`.
- Полная загрузка FLAC-трека через прокси: 17 244 810 байт = `Content-Length`; ffprobe: flac, 44100 Hz, stereo, 16-bit.
- SSDP `NOTIFY alive` отправляется каждые 30 с.

## Вывод
Базовая гипотеза подтверждена: **WiiM Home видит наш DMS и WiiM Pro может проигрывать HTTP-аудио с нашего сервера через DLNA browse/playback flow**.
