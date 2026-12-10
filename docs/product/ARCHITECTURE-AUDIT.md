# Architecture Audit

Дата: 2026-12-10
Версия: 0.2.0 (`main`, commit c77d814 на момент аудита)
Статус: аудит завершён; архитектурные решения ждут согласования владельца.

## 1. Окружение и baseline

- macOS arm64, Node.js 24.14.1, Python 3.14.5, `yandex-music 3.2.3`.
- `npm test`: 26/26 PASS (17 unit + 9 integration).
- `npm run typecheck` (`tsc --noEmit`): PASS.
- Git working tree чистый, CI GitHub Actions зелёный.
- Runtime-npm-зависимостей нет; devDependencies: `typescript`, `@types/node`.
- Тестовое оборудование: WiiM Pro `192.168.1.183` («Медиа комната»), WiiM Home на iPhone.

## 2. Текущая структура

```text
src/
├── main.mjs                  entrypoint + lifecycle
├── http-server.mjs           маршруты HTTP (DLNA, stream, admin, landing)
├── config/config.mjs         CLI/.env, autodetect LAN IP, UUID
├── dlna/                     SSDP, device/SCPD, SOAP, DIDL, ContentDirectory, ConnectionManager
├── catalog/                  local + Yandex catalog tree, labels (en/ru)
├── providers/yandex/         adapter client (queue, retry, dedup, cancel, cache)
├── providers/provider.mjs    JSDoc-контракты
├── streaming/                media, yandex proxy, range, upstream allowlist, diagnostics
├── admin/admin.mjs           admin page + JSON API
└── utils/log.mjs             leveled logging + ring buffer
scripts/yandex_adapter.py     единственный компонент, ходящий в Yandex Music
tests/unit, tests/integration, tests/fixtures
deploy/wiim-music-bridge.service
docs/                         все документы проекта
```

## 3. Что работает (подтверждено)

DLNA discovery и Browse в WiiM Home; воспроизведение MP3 и FLAC на WiiM Pro; избранное,
альбомы, исполнители, плейлисты, история, новые релизы, чарт, персональные плейлисты,
«Моя волна»; Next/Previous/Pause/Resume/Seek; HTTP Range/206/416; passthrough без
перекодирования. Подробности: `docs/development/TEST-REPORT.md`.

## 4. WiiM Pro: фактические UPnP-возможности

Device: `WiiM Pro Receiver`, `Медиа комната`, `uuid:FF98F09C-2F4A-C84F-990C-96DCFF98F09C`,
`http://192.168.1.183:49152/description.xml`.

| Сервис | Control URL | Подтверждённые действия (SCPD) |
|---|---|---|
| AVTransport:1 | `/upnp/control/rendertransport1` | 19 actions: GetCurrentTransportActions, GetDeviceCapabilities, GetMediaInfo (включая NextURI/NextURIMetaData), GetPositionInfo, GetTransportInfo, GetTransportSettings, Next, Previous, Play, Pause, Stop, Seek, SetAVTransportURI и др. |
| RenderingControl:1 | `/upnp/control/rendercontrol1` | GetVolume/SetVolume, GetMute/SetMute, GetChannel, Equalizer, ListPresets/SelectPreset |
| ConnectionManager:1 | `/upnp/control/renderconnmgr1` | стандартные действия |
| PlayQueue:1 (Wiimu) | `/upnp/control/PlayQueue1` | проприетарный: CreateQueue, ReplaceQueue, AppendQueue, BrowseQueue, PlayQueueWithIndex, RemoveTracksInQueue, LoopMode |
| QPlay:1 (Tencent) | `/upnp/control/QPlay1` | не используется |

Проверено вручную ранее: `GetTransportInfo` → `PAUSED_PLAYBACK/OK`; `GetPositionInfo` →
реальный `TrackURI` на наш прокси и `TrackDuration`. HTTP API на порту 80 в момент проверки
был недоступен (`connection refused`).

Вывод: для Web Player достаточно AVTransport + RenderingControl. PlayQueue не используем в v1
(проприетарный, недокументированный контракт) — только фиксируем в roadmap.

## 5. Разрыв между PoC и целевым продуктом

| Область | Сейчас | Нужно |
|---|---|---|
| WiiM Controller | нет | discovery, ручное добавление, AVTransport/RenderingControl, таймауты |
| Playback state | нет | polling + состояние + SSE в браузер |
| Queue | нет | серверная очередь, play now/next/prev, reorder/remove |
| Web API | только admin | `/api/music/*`, `/api/playback/*`, `/api/devices/*`, `/api/events` |
| Web UI | inline HTML | Vue 3 + TS + Vite SPA, темы, адаптивность |
| Deployment | native + systemd | + Dockerfile, compose, healthcheck, docs |
| Platform | macOS/Linux CI | Khadas ARM64 не проверен |

## 6. Ограничения, которые нельзя обойти

- Renderer не сообщает фактический декодированный кодек (`actualQuality` пустой) → качество
  остаётся `Lossless Reported`.
- Очередь WiiM Home и серверная очередь не синхронизируются автоматически; сервер видит
  фактическое состояние только через AVTransport polling.
- UPnP events от WiiM могут быть нестабильны → нужен polling fallback.
- Khadas VIM2 Max в этой среде недоступен; аудит платформы откладывается до доступа к
  устройству (сейчас LibreELEC, что не подходит для Node/Python-сервиса без отдельного плана).
- Docker + SSDP multicast: на Linux рекомендуется host networking; на Docker Desktop
  (macOS/Windows) multicast ограничен и должен быть документирован.

## 7. Риски

1. Регрессия DLNA при добавлении SPA-маршрутов (порядок маршрутов, MIME, fallback).
2. Расхождение состояния очередей при одновременном использовании WiiM Home и Web UI.
3. Команды AVTransport могут вести себя иначе, чем описано в SCPD → каждая проверяется
   на устройстве.
4. Рост devDependencies (Vue/Vite/Vitest) — допустим при явном требовании.
5. Ограниченная память Khadas при сборке frontend → сборка не на устройстве.

## 8. Рекомендуемый порядок работ

```text
Phase 0  этот аудит
Phase 1  product architecture docs (STOP на согласование)
Phase 2  admin UI design
Phase 3  frontend foundation
Phase 4  admin UI
Phase 5  WiiM controller (hardware-проверка)
Phase 6  playback state & queue
Phase 7  web player
Phase 8  music experience
Phase 9  universal deployment (Docker + native)
Phase 10 Khadas audit (read-only, нужен доступ)
Phase 11 Khadas deployment (после согласования)
Phase 12 stability & release readiness
```

## 9. Решения, требующие владельца

1. Утвердить архитектуру (`ARCHITECTURE.md`).
2. `PlayQueue` не используем в v1.
3. Docker Compose как «быстрый старт» + native/systemd равноправно.
4. Громкость/mute в v1 (WiiM поддерживает RenderingControl).
5. Доступ к Khadas для Phase 10.
