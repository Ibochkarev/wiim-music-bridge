# Product Architecture

Статус: предложение (Phase 1). Утверждается владельцем до реализации.
Основание: `docs/product/ARCHITECTURE-AUDIT.md`.

## 1. Цели

- Сохранить работающий сценарий A (WiiM Home → DLNA → WiiM Pro).
- Добавить сценарий B (Web UI как пульт: каталог, очередь, управление WiiM Pro).
- Универсальное развёртывание: native + systemd, Docker, Docker Compose.
- Не привязываться к Khadas, конкретной ОС или NAS.

Не цели: браузерное воспроизведение, мультирум, сложные пользователи/роли, микросервисы.

## 2. Компоненты

```text
                     LOCAL NETWORK
                           |
               +-----------+-----------+
               |                       |
           WiiM Home                Web Browser
               |                       |
           UPnP/DLNA                HTTP + SSE
               |                       |
               +-----------+-----------+
                           |
                           v
                   WiiM Music Bridge (один Node-процесс)
                           |
    +----------------------+----------------------+
    |                      |                      |
    v                      v                      v
 DLNA Server          Web API               WiiM Controller
 (существующий)       (новый)               (новый)
    |                      |                      |
    |                      v                      v
    |               Playback State          WiiM Pro (UPnP)
    |               Playback Queue
    |                      |
    +----------------------+
                           |
                   Music Providers
                   (Yandex adapter, Python)
                           |
                    Audio Streaming
                           |
                        WiiM Pro
```

### 2.1 Логические зоны (один процесс)

| Зона | Ответственность |
|---|---|
| DLNA Server | SSDP, описания, ContentDirectory, DIDL, HTTP media |
| Streaming | Range/HEAD/passthrough/refresh URL |
| Provider Manager | вызовы Python-адаптера, очередь, retry, dedup, cache |
| Music Catalog | дерево объектов, стабильные ID, пагинация |
| Web API | JSON API для SPA, SSE |
| WiiM Controller | discovery, AVTransport, RenderingControl |
| Playback State | polling WiiM, state machine, snapshot для UI |
| Playback Queue | серверная очередь |
| Diagnostics | логи, потоки, статус |
| Admin API | существующие `/admin/*` |

## 3. Структура кода

```text
src/
├── main.mjs                 # wiring + lifecycle
├── http-server.mjs          # маршруты: DLNA/stream/admin/web-api/static SPA
├── config/config.mjs
├── dlna/                    # без изменений по существу
├── catalog/
├── providers/
├── streaming/
├── wiim/                    # NEW
│   ├── discovery.mjs        # SSDP control point + manual devices
│   ├── device.mjs           # description cache, service endpoints
│   ├── av-transport.mjs     # SOAP AVTransport
│   ├── rendering-control.mjs# volume/mute
│   └── controller.mjs       # единый фасад WiiM Controller
├── playback/                # NEW
│   ├── state.mjs            # poller + state machine
│   ├── queue.mjs            # серверная очередь
│   └── events.mjs           # SSE hub
├── api/                     # NEW
│   ├── music.mjs
│   ├── playback.mjs
│   ├── devices.mjs
│   └── events.mjs
├── admin/admin.mjs
└── utils/log.mjs

frontend/                    # NEW, npm workspace
├── index.html
├── vite.config.ts
├── tsconfig.json
├── package.json
└── src/  (main.ts, App.vue, router, pages, components, services, types, styles)

deploy/
├── wiim-music-bridge.service
├── Dockerfile
├── compose.yaml
└── .dockerignore
```

## 4. WiiM Controller

- Discovery: SSDP `M-SEARCH` `ST=urn:schemas-upnp-org:device:MediaRenderer:1` с отдельного
  ephemeral UDP-сокета (сокет DLNA-сервера на :1900 не трогаем). Плюс ручное добавление
  устройства по IP (`http://<ip>:49152/description.xml`).
- Устройство: кэш `friendlyName`, `modelName`, `UDN`, service endpoints.
- Команды AVTransport: `SetAVTransportURI`, `Play`, `Pause`, `Stop`, `Next`, `Previous`,
  `Seek`, `GetTransportInfo`, `GetPositionInfo`, `GetMediaInfo`, `GetCurrentTransportActions`.
- RenderingControl: `GetVolume`, `SetVolume`, `GetMute`, `SetMute` (v1 по согласованию).
- Каждая команда: таймаут, понятная ошибка, повторное чтение состояния после команды.
- Команды не считаются поддержанными на основании SCPD: проверяются на реальном WiiM Pro.

## 5. Playback State

```text
UNKNOWN -> OFFLINE -> ONLINE(IDLE) -> PLAYING/PAUSED/STOPPED -> ...
```

- Poller: `GetTransportInfo` + `GetPositionInfo` каждые 2 с при активном Web UI,
  реже (5 с) без него; интервалы конфигурируемые.
- Snapshot: `{ deviceId, online, transportState, trackUri, trackTitle, trackArtist,
  trackDurationSec, positionSec, volume, muted, updatedAt, source: 'wiim' }`.
- Источник истины «что играет»: WiiM. Источник истины «что дальше в Web UI»: серверная очередь.
- SSE `/api/events`: события `state`, `queue`, `device`, `playbackError`.

## 6. Queue

- Серверная очередь (in-memory + опционально persisted JSON в `.cache/queue.json`).
- Поля элемента: `id`, `provider`, `trackId`, `title`, `artist`, `album`, `cover`, `durationSec`.
- Действия: play now, append, remove, move, clear, next, previous.
- Запуск трека: `SetAVTransportURI` на наш `http://<bridge>/yandex/stream/<trackId>` с DIDL
  метаданными, затем `Play`.
- Очередь WiiM (из WiiM Home) и серверная очередь независимы; UI показывает текущий трек WiiM
  и серверную очередь отдельно. Автоматический «догон» изменений из WiiM Home не имитируется.

## 7. Web API

Полный контракт: `docs/product/API.md`. Существующие `/admin/*` сохраняются.
Новые группы: `/api/music/*`, `/api/playback/*`, `/api/devices/*`, `/api/events` (SSE).

## 8. Frontend

- Vue 3 + TypeScript + Vite + Vue Router + Lucide, собственные компоненты.
- SPA раздаётся Node-сервером из production-сборки.
- Маршруты SPA: `/`, `/music`, `/search`, `/queue`, `/devices`, `/monitoring`, `/settings`,
  `/now-playing`. API-пути имеют приоритет над SPA fallback.
- Темы: CSS variables, light/dark/system, сохранение в localStorage.
- API-клиент: единый модуль (timeout, AbortController, обработка 401/403/offline).
- **Мультиязычность (i18n)**:
  - языки v1: `en` (fallback), `ru`; расширение — добавлением словаря;
  - определение: сохранённый выбор → `navigator.language` → `en`;
  - переключение в Settings, сохранение в localStorage;
  - собственный лёгкий слой (`src/i18n/{en,ru,index}.ts`) с типизированными ключами,
    без тяжёлой i18n-библиотеки;
  - `Intl.DateTimeFormat` / `Intl.NumberFormat` с текущей локалью для дат и чисел;
  - технические идентификаторы (trackId, URI, коды ошибок) не переводятся;
  - названия DLNA-контейнеров задаёт backend через `WMB_LANGUAGE` (независимо от языка UI);
  - ошибки API: стабильный `error.code` локализуется клиентом, `error.message` — fallback.

## 9. Безопасность

- Basic auth (как сейчас) распространяется на admin и control API.
- POST-запросы: проверка `Origin`/`Sec-Fetch-Site` (CSRF), без сложных токенов.
- Никаких секретов во frontend, логах, SSE.
- Только LAN по умолчанию; без port forwarding.
- Валидация всех параметров (track ID, queue ID, device IP, seek seconds).

## 10. Конфигурация

- `.env` (существующие переменные) + новые: `WMB_WIIM_DEVICE` (IP или discovery),
  `WMB_POLL_INTERVAL_MS`, `WMB_WEB_PORT` (по умолчанию тот же порт).
- Без изменения формата существующих переменных.

## 11. Отказоустойчивость

- Недоступный WiiM не ломает DLNA и Web UI (состояние `OFFLINE`).
- Ошибка провайдера не ломает сервер; очередь и состояние сохраняются.
- Рестарт: UUID и очередь переживают перезапуск; DLNA снова обнаружен.
- SPA fallback не перехватывает `/device.xml`, `/upnp/*`, `/yandex/stream/*`, `/admin/*`, `/api/*`.

## 12. Не-цели v1

Мультирум/группы, пользователи и роли, браузерное воспроизведение, запись истории прослушивания
на диск, PlayQueue-интеграция, подкасты/аудиокниги.
