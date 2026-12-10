# POC Audit — WiiM Music Bridge

Дата: 2026-12-10
Статус: завершён (Gate 0 подтверждён владельцем: «начинай»)

## 1. Фактическое состояние репозитория

- Git-репозиторий отсутствовал; ветки/history/status отсутствуют.
- `package.json` отсутствует; npm-зависимостей нет (Node-код на встроенных модулях).
- Основные файлы: `src/dlna-server.mjs` (872 строки), `scripts/yandex_adapter.py` (194), `scripts/smoke-http-server.mjs` (153).
- Python: `.venv` с `yandex-music 3.2.3` (+ транзитивные `requests`, `PySocks`; `aiohttp` установлен, но не используется).
- Файла зависимостей Python нет.
- `.env` существует (`YANDEX_MUSIC_TOKEN`); `.env.example` нет.
- `.gitignore` покрывает `.env`, логи, `.cache`, `node_modules`, аудио-ассеты; не покрывает `__pycache__/`.
- Окружение разработки: macOS arm64, Node v24.14.1, Python 3.14.5, ffmpeg/ffprobe.

## 2. Архитектура фактически

```text
WiiM Home (iPhone) --UPnP Browse--> dlna-server.mjs (Node)
WiiM Pro --HTTP GET/Range--> dlna-server.mjs --spawn--> yandex_adapter.py --> Yandex Music API
                                        |
                                        +--> signed stream URL --> HTTP proxy --> WiiM Pro
```

Один файл `dlna-server.mjs` смешивает: конфиг, SSDP, UPnP description, SOAP, ContentDirectory, ConnectionManager, DIDL, локальный и Yandex-каталог, очередь адаптера, resolve/retry/cancel, stream proxy, admin endpoints, логирование.

## 3. Baseline

| Сценарий | Статус | Комментарий |
|---|---|---|
| SSDP discovery | PASS | Реальные устройства в LAN |
| WiiM Home discovery | PASS | Подтверждено пользователем |
| Device Description / Browse / DIDL | PASS | Подтверждено пользователем |
| HTTP GET / HEAD / Range / Pagination / UUID | PASS | Локально (206, Content-Range) |
| MP3 / FLAC playback | PASS | Подтверждено на WiiM Pro |
| Liked Tracks | PASS | Подтверждено |
| Next / Previous / Pause / Resume / Seek | PASS | Подтверждено |
| Yandex Search | PARTIAL | Работал контейнер `Search: <query>`, не DLNA `Search` (WiiM Home его не вызывал) |
| URL expiration | NOT TESTED | Нет обработки 401/403 |
| Long-running stability | NOT TESTED | |
| Large catalogs | NOT TESTED | Максимум 20 элементов |
| Network recovery | NOT TESTED | |

## 4. Проблемы

### P0
1. `protocolInfo` в DIDL всегда `audio/mpeg`, хотя FLAC отдаётся как `audio/mp4` (FLAC в MP4).
2. Нет обработки истечения подписанных URL (401/403 → повторный resolve).
3. DLNA `Search`: `SearchCaps` пустой, `SearchResponse` игнорирует `StartingIndex/RequestedCount`, не валидирует criteria.
4. Upstream `fetch` без таймаута/abort и без проверки redirect-хостов.
5. Admin endpoints без аутентификации.
6. Секреты/конфиг: нет `.env.example`, прав доступа; возможна утечка подписанных URL в тексте ошибок.

### P1
7. Hardcoded `HOST=192.168.1.108`, `YANDEX_DEFAULT_QUERY='Miyagi'`, путь `.venv/bin/python`.
8. `childCount` контейнеров вручную, `SystemUpdateID` всегда 1, событий нет.
9. Нет graceful shutdown (сокеты, child-процессы).
10. Хрупкая пагинация (split DIDL по строкам); в Search пагинации нет.
11. Нет `package.json`, `requirements.txt`, тестов, `LICENSE`, структуры.
12. Мёртвый код: `import os`, `trackById()`.
13. `aiohttp` в venv не используется.

### P2
14. Логи без уровней/ротации/редакции.
15. SSDP `BOOTID` постоянный; ST только точным совпадением; MX игнорируется.
16. Возможный hang на `res.once('drain')` при обрыве соединения.
17. Обложки не проксируются (внешний Яндекс-хост).
18. Fixtures-политика не определена.

## 5. Search discrepancy

- WiiM Home 3.6.13 (build 26111913) отправлял только `ContentDirectory:Browse`.
- `Search`, `GetSearchCapabilities`, `GetSortCapabilities`, `GetSystemUpdateID` не вызывались ни разу.
- «Поиск Miyagi» — собственный контейнер `Search: Miyagi`, наполняемый через `/admin/yandex/search?q=...`.
- DLNA Search в WiiM Home не доказан и не опровергнут. Нужен эксперимент с непустым `SearchCaps`.

## 6. Yandex Music: используется и доступно

Используется: `tracks`, `search(type_='track')`, `users_likes_tracks`, `get_download_info`, подписанный `get-file-info` (FLAC).

`yandex-music 3.2.3` содержит 298 публичных методов, в т.ч.:
- Коллекция: `users_likes_tracks/albums/artists/playlists`, `users_playlists*`, `users_dislikes*`, `music_history`.
- Поиск: `search`, `search_suggest` по типам track/album/artist/playlist/podcast/audiobook.
- Альбомы/исполнители: `albums_with_tracks`, `artists_direct_albums`, `artists_tracks`, `artists_similar`, `artists_discography_albums`.
- Discovery: `landing`, `feed`, `chart`, `genres`, `new_releases`, `metatags`.
- My Wave: `rotor_station_list`, `rotor_station_tracks`, `rotor_session_new/next`, `rotor_session_feedback*`, `rotor_wave_settings` (требует исследования).
- Подкасты/аудиокниги: `podcasts` и связанные методы (P2).

## 7. Что менять / не трогать

**Не трогать:** SSDP-схему, DIDL-структуру контейнеров, passthrough stream proxy (Range, backpressure, abort), очередь адаптера с дедупом/retry/cancel, lossless-путь через `get-file-info`, Python adapter на `yandex-music`.

**Менять:** структуру файлов, конфиг (без hardcoded IP), protocolInfo/MIME, URL expiry, Search, lifecycle, admin security, тесты, упаковку, документацию.

## 8. План разработки 1.0

| Этап | Содержание | Gate |
|---|---|---|
| 0 | Аудит (этот документ) | PASS |
| 1 | Stabilization: git, package.json, requirements, .env.example, модульная структура, конфиг, graceful shutdown, логирование | syntax + smoke + WiiM discovery |
| 2 | Streaming reliability: protocolInfo/MIME, URL expiry, upstream timeout/abort/allowlist, 416, drain-hang, тесты | автотесты + WiiM MP3/FLAC |
| 3 | Catalog & Yandex: стабильные ID, Search, коллекция, плейлисты, альбомы, исполнители, история, пагинация, кэш | WiiM Browse/Search/Play |
| 4 | Provider interface (`PROVIDERS.md`) | integration tests |
| 5 | Admin UI (vanilla HTML/CSS/JS) | security review |
| 6 | Security: admin auth, SSRF-allowlist, валидация, секреты | checklist |
| 7 | Testing: unit/integration/DLNA/streaming/stability, `TEST-REPORT.md` | CI + hardware matrix |
| 8 | Deployment: Linux x64/ARM64, systemd, Khadas VIM2 Max | чистая установка |
| 9 | Open source: README EN/RU, LICENSE, CONTRIBUTING, SECURITY, CoC, CHANGELOG, templates, CI | CI green |
| 10 | Release readiness: `RELEASE-READINESS.md`, 1.0.0 | approve владельца |

## 9. Лицензия (рекомендация)

Зависимости: `yandex-music` — LGPL-3.0 (используется как библиотека); npm-зависимостей нет.
- MIT — максимальная простота и распространение.
- Apache-2.0 — плюс патентная защита и trademark-пункт.
- GPL-3.0 — если нужен copyleft.

Рекомендация: Apache-2.0 (или MIT). Окончательный выбор — за владельцем.

## 10. Риски

- Неофициальные API Яндекс Музыки могут измениться.
- FLAC-in-MP4 + protocolInfo требует проверки на WiiM без регрессии MP3.
- DLNA Search может быть недоступен в UI WiiM Home.
- Khadas VIM2 Max может требовать старых версий Node/Python.
- Ручные hardware-тесты блокируют этапы и требуют участия владельца.
