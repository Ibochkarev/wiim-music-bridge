# Test Matrix — WiiM Music Bridge PoC

Статусы: `NOT RUN` / `PASS` / `PARTIAL` / `FAIL` / `BLOCKED` / `NOT TESTED` (ручной, не выполнен)

## Phase 0 — Environment / Audit

| ID | Проверка | Тип | Статус | Комментарий |
|---|---|---|---|---|
| P0-ENV-001 | Node/Python/ffmpeg доступны на Mac | auto | PASS | Node 24.14.1, Python 3.14.5, ffmpeg/ffprobe есть |
| P0-NET-001 | Mac и WiiM Pro в одной LAN | auto/manual | PASS | Mac 192.0.2.108, WiiM 192.0.2.183 |
| P0-NET-002 | SSDP M-SEARCH видит WiiM Pro | auto | PASS | Ответ от 192.0.2.183 (MediaRenderer Linkplay) |
| P0-NET-003 | HTTP доступ к WiiM description.xml | auto | PASS | `http://192.0.2.183:49152/description.xml` |
| P0-NET-004 | WiiM HTTP API `getStatusEx` отвечает | auto | PASS | JSON получен |
| P0-NET-005 | WiiM HTTP API player/meta команды подтверждены | auto/manual | PARTIAL | `getStatusEx` ок, `getPlayerStatusEx/getMetaInfo` пусто |
| P0-NET-006 | Firewall macOS не блокирует входящие | manual | NOT TESTED | Нужна проверка при запуске сервера |
| P0-NET-007 | VPN не мешает multicast/bind | manual | NOT TESTED | Default route через utun4 наблюдался |

## Phase 1 — Open Network Stream Smoke

| ID | Проверка | Тип | Статус | Комментарий |
|---|---|---|---|---|
| P1-HTTP-001 | Локальный HTTP сервер отдаёт тестовый файл (GET/HEAD/Range) | auto | PASS | Скрипт проверен локально (200/206) |
| P1-WIIM-001 | WiiM Home принимает URL в Open Network Stream | manual | NOT TESTED | UI-пункт не найден пользователем в 3.6.13; обход через DLNA успешен |
| P1-WIIM-002 | WiiM Pro воспроизводит тестовый локальный файл | manual | PASS | Подтверждено через Phase 2 DLNA playback (WiiM Pro 192.0.2.183, Lavf UA) |
| P1-WIIM-003 | Seek/Pause/Resume на тестовом файле | manual | PASS | Подтверждено пользователем на WiiM Pro |
| P1-YM-001 | WiiM Pro воспроизводит прямой URL Яндекс Музыки | manual | NOT TESTED | Только после получения легального URL/токена |

## Phase 2 — Minimal DLNA MediaServer

| ID | Проверка | Тип | Статус | Комментарий |
|---|---|---|---|---|
| P2-SSDP-001 | SSDP advertisements/M-SEARCH ответы корректны | auto | PASS | SSDP notify/M-SEARCH работают; LAN клиенты запросили device.xml |
| P2-UPNP-001 | Device/Service description валидны | auto | PASS | device/CD/CM XML отдаются; WiiM Home сделал Browse |
| P2-DLNA-001 | ContentDirectory Browse (root/containers/items) | auto | PASS | Локальный curl + реальный WiiM Home Browse по root/music/album |
| P2-WIIM-001 | WiiM Home видит сервер в Home Music Share | manual | PASS | Подтверждено пользователем |
| P2-WIIM-002 | WiiM Home открывает каталог и видит треки | manual | PASS | Подтверждено пользователем |
| P2-WIIM-003 | WiiM Pro играет тестовый трек через DMS | manual | PASS | Подтверждено пользователем; лог показывает GET 206 от 192.0.2.183 |

## Phase 3+ (заготовка)

| ID | Проверка | Тип | Статус | Комментарий |
|---|---|---|---|---|
| P3-SEARCH-001 | WiiM Home вызывает ContentDirectory Search | manual/auto-log | NOT RUN | В текущей сессии Search не наблюдался; SearchCaps пустой; нужен целевой тест |
| P4-YM-001 | Воспроизведение трека Яндекс Музыки через bridge | manual | PASS | Search: Miyagi -> трек воспроизведён на WiiM Pro (подтверждено пользователем) |
| P4-YM-002 | Liked Tracks загружаются | manual/auto | PASS | Был краш `id:album:album`; исправлено, подтверждено в WiiM Home |
| P4-YM-003 | Переключение треков (Next/Prev) без таймаутов | manual | PASS | Очередь+дедуп+retry+отмена; подтверждено пользователем несколько раз подряд |
| P5-FLAC-001 | Lossless resolve (FLAC из get-file-info) | auto | PASS | ffprobe: flac 44.1kHz/16-bit stereo |
| P5-FLAC-002 | FLAC-треки реально играют на WiiM Pro | manual | PASS | Подтверждено пользователем на слух |
| P5-AUDIO-001 | Сопоставление source/stream/renderer качества | manual+auto | PARTIAL | Source+stream: FLAC 44.1/16 подтверждён ffprobe; renderer `actualQuality` пустой (декодированный формат инструментально не доказан) |
| P5-AUDIO-002 | Полная загрузка трека через прокси = Content-Length | auto | PASS | 17 244 810 байт, ffprobe flac |
| P6-STAB-002 | 8 разных треков подряд через прокси | auto | PASS | 8/8 → 206, 2–4.6 с/трек |
| P6-STAB-003 | UUID устройства переживает перезапуск | auto | PASS | `.cache/device-uuid.txt` |
| P6-STAB-004 | Пагинация ContentDirectory | auto | PASS | StartingIndex=5, RequestedCount=3 → 3 из 20 |
| P6-STAB-001 | Серия стабильностных сценариев | manual+auto | NOT RUN |  |
| P7-UNIT-001 | Unit-тесты (DIDL, range, search criteria, upstream allowlist) | auto | PASS | 17 тестов, `npm test` |
| P7-INT-001 | Integration: adapter client (dedup, cancel, retry) | auto | PASS | 4 теста с фейковым адаптером |
| P7-INT-002 | Integration: HTTP/DLNA server (descriptions, Browse, Search, media Range/416, stream proxy) | auto | PASS | 5 тестов, ephemeral port |
| P7-CI-001 | GitHub Actions CI (Node 22/24, Python, secrets check) | auto | PASS | CI зелёный на GitHub |
| P7-INT-003 | Rate limiting защищённых endpoints, DLNA не лимитируется | auto | PASS | 429 после лимита |
| P7-INT-004 | Class-based ContentDirectory Search | auto | PASS | album class -> провайдерные items |
| P8-WEB-001 | Web UI SPA: `/`, `/queue`, assets, MIME, SPA fallback | auto | PASS | integration test static handler |
| P8-HTTPS-001 | HTTPS для Web UI, DLNA остаётся HTTP | auto+manual | PASS | 302 на web-пути; device.xml/media без редиректа |
| P8-DOCKER-001 | Docker image build + container run (healthz, SPA, API) | auto | PASS | macOS bridge network |
| P8-DOCKER-002 | Docker SSDP/DLNA discovery на Linux host network | manual | NOT TESTED | нужен Linux + WiiM |
| P8-CLEAN-001 | Чистая установка по документации (npm ci, venv, build, запуск) | auto | PASS | macOS, без токена |
| P9-KHADAS-001 | Khadas VIM2 Max compatibility audit | manual | BLOCKED | нет доступа к устройству |
