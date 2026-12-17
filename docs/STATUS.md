# Project Status

Снимок на 2026-12-13. Репозиторий: `github.com/Ibochkarev/wiim-music-bridge`, ветка `main`.
Версия: `0.9.0` (pre-1.0). Релизы: `v0.1.0`, `v0.2.0`, `v0.3.0`, `v0.4.0`, `v0.4.1`, `v0.5.0`, `v0.5.1`, `v0.6.0`, `v0.7.0`, `v0.8.0`, `v0.9.0`. Лицензия: Apache-2.0.
Коммит кода: `7df76c1` (bump версии и документальные коммиты не меняют код).

Легенда: ✅ PASS · ⚠️ PARTIAL · ⛔ BLOCKED · ❌ FAIL · ⬜ NOT TESTED.

## A. Основные фазы разработки (PoC → 1.0)

| Фаза | Статус | Сделано | Доказательства | Осталось |
|---|---|---|---|---|
| 0. Аудит репозитория/PoC | ✅ PASS | Код изучен, baseline зафиксирован | `CHANGELOG.md`, git log | — |
| 1. Стабилизация и структура | ✅ PASS | Модули, конфиг, lifecycle, JSDoc-типы | `src/**`, `package.json` | — |
| 2. Надёжность стриминга | ⚠️ PARTIAL | Range/206/416, ICY passthrough, reconnect, abort, backpressure, SSRF-safe апстрим, диагностика потоков | `src/streaming/*`, integration-тесты | Истечение подписанного URL на реальном устройстве не воспроизведено |
| 3. Каталог и Яндекс Музыка | ⚠️ PARTIAL | Коллекция, альбомы, исполнители, плейлисты, история, релизы, чарт, волна, подборки, лайки, жанры (дерево → playable wave-станции) | `src/catalog/*`, `scripts/yandex_adapter.py`, `YANDEX-FEATURE-MATRIX.md` | Аудиокниги (playable API нет: жанры `audiobooks`/`fiction` есть в дереве, но без wave-пресетов; search `type=book` не поддерживается), DLNA Search из UI WiiM |
| 4. Provider Interface | ✅ PASS | Реестр провайдеров (`src/providers/registry.mjs`), единый `/stream/<provider>/<id>`, 5 провайдеров, integration-тесты | `src/providers/*` | — |
| 5. Admin UI / Web UI | ✅ PASS | Vue 3 SPA: 11 экранов, темы, en/ru, скелетоны, inline-ошибки, редактирование станций, параметры потока в «Сейчас играет», адаптив 1920→390 | `frontend/**` | — |
| 6. Безопасность | ⚠️ PARTIAL | Basic auth, CSRF-токен + Origin-check + Host allowlist (anti-rebinding), валидация, rate limiting, HTTPS, `.env` 600, CSP | `src/http-server.mjs`, `src/security/*`, `docs/security.md` | Полный аудит (пентест); TLS для DLNA-порта невозможен по природе |
| 7. Тестирование и QA | ⚠️ PARTIAL | **183 backend + 9 python + 10 frontend** тестов, стресс, 10k каталог, Docker, чистая установка, браузерный UI-свип | `tests/**` | Длительные прогоны на устройстве |
| 8. Deployment и упаковка | ⚠️ PARTIAL | Native/systemd, Docker image + compose, ARM64 на реальном железе (Khadas VIM2 Max, Armbian: деплой, поиск, SSDP, воспроизведение) | `deploy/*`, `docs/installation.md`, `scripts/install.sh` | SSDP в Docker на Linux |
| 9. Open Source подготовка | ✅ PASS | README EN/RU, Apache-2.0, CONTRIBUTING/SECURITY/CoC/CHANGELOG, CI, релизы v0.1.0/v0.2.0/v0.3.0/v0.4.0/v0.4.1 | корень репозитория, GitHub Releases | Теги следующих версий |
| 10. Release Readiness | ⚠️ PARTIAL | Отчёт готовности, матрица совместимости WiiM | `docs/RELEASE-READINESS.md`, `LOSSLESS-WIIM-COMPATIBILITY.md` | Закрыть блокеры ниже |

## B. Поддержка провайдеров

| Провайдер | Каталог | Воспроизведение на WiiM | Источник |
|---|---|---|---|
| Yandex Music | коллекция, поиск, альбомы, чарт, волна | ✅ PASS (MP3 и FLAC-in-MP4, 206) | официальный адаптер, токен пользователя |
| Zvuk | коллекция, поиск, альбомы/исполнители/плейлисты, волна, жанры, радио по сущности, лайки | ⚠️ PARTIAL (MP3 320/128 и Range проверены по HTTP; FLAC-in-MP4 на WiiM не проверен) | неофициальное GraphQL API, токен пользователя |
| Radio Record | 117 станций, 19 категорий, подкасты и эпизоды | ✅ PASS (AAC 96, эпизод MP3) | официальный каталог/API |
| PromoDJ | Top 100 года/месяца, реальные обложки | ✅ PASS (микс MP3) | публичный HTML + подписанные URL |
| Lossless Radio | 34 курированные + пользовательские станции, категории качества/жанров, избранное | ✅ PASS (Ogg-FLAC от CD 16/44.1 до Hi-Res 24/192; новые станции отыграны на WiiM 2026-12-13) | публичные потоки, SSRF-валидация |

Матрица форматов и HTTP-поведения: `LOSSLESS-WIIM-COMPATIBILITY.md`.

## C. Подтверждено фактически

- WiiM Home: обнаружение, каталог, MP3/FLAC, Next/Previous, Pause/Resume/Seek — **11/11 команд**.
- Web UI: все экраны, light/dark/system, en/ru, локализованные единицы времени, адаптив 1920→390 (включая 7" 1024×600 и 800×480) без горизонтального overflow; аудит 1440×990 и FullHD (`scripts/ui-audit.mjs`, Chrome DevTools MCP) — без замечаний.
- Web Player: Play Now запускает поток на WiiM Pro; «Сейчас играет» показывает кодек/разрешение/битрейт из каталога и диагностики (WiiM не сообщает декодированный формат); автопереход подкастов и prefetch следующего трека проверены вживую.
- Подкасты: 13 шоу в DLNA/Web UI (включая 320 кбит/с Радио Рекорд), битрейт/длительность из MP3-заголовка, свои RSS-ленты и поиск по эпизодам; воспроизведение и автопереход эпизодов на WiiM проверены.
- HTTPS для Web UI (`:8443`) с доверенным mkcert-сертификатом; DLNA/медиа остаются на HTTP (`:8899`).
- Docker: образ собирается; контейнер отдаёт `/healthz`, SPA, admin API и реальный поиск.
- Чистая установка из `git archive`: `npm ci`, venv + pip, frontend build, запуск без токена.
- Тесты: **183 backend** (`node:test`), **9 python adapter** (`unittest`, в CI), **10 frontend** (`vitest`); `tsc`/`vue-tsc` clean; CI зелёный.
- Zvuk: GraphQL API проверен вживую (коллекция, поиск, альбом/артист/плейлист, волна, жанровые seed'ы, радио, resolve FLAC/MP3); FLAC отдаётся как FLAC-in-MP4 (`audio/mp4`), декодирование на WiiM не проверено.
- Yandex: Lossless через библиотечный `tracks_file_info` (эквивалентность проверена вживую), Rotor Sessions с feedback started/finished/skip от реальных событий WiiM; Ynison исследован, интеграция нецелесообразна (см. `docs/development/YANDEX-FEATURE-MATRIX.md`).
- Релизы: `v0.1.0` (PoC), `v0.2.0` (Web UI/Player, WiiM Controller), `v0.3.0` (Radio Record/PromoDJ/Lossless Radio, radio streaming, полировка Web UI), `v0.4.0` (дерево жанров Yandex в Web UI и DLNA, мобильные фиксы, UI-аудит 390px/светлая тема), `v0.4.1` (CSRF-токены и Host allowlist), `v0.5.0` (Rotor Sessions + библиотечный Lossless API Яндекса, CLS/скелетоны, Lossless Radio — 34 станции включая Hi-Res 24/192), `v0.5.1` (play-list очередь для альбомов/плейлистов и списков Music/Search, избранное для курируемых станций), `v0.6.0` (установщик одной командой + headless-режим без UI, джиттер-буфер радио-прокси, тоггл лайка, фикс пагинации поиска), `v0.7.0` (аудиокниги Яндекса через podcast-альбомы: поиск, DLNA, воспроизведение глав), `v0.8.0` (RSS-подкасты: 13 шоу включая Радио Рекорд 320 кбит/с, Маруся FM и Hexagon Radio; прогресс аудиокниг и эпизодов с «Продолжить» на Обзоре; таймер сна; свои RSS-ленты; prefetch следующего трека; офлайн-баннер устройства). `v0.9.0` (провайдер Звука: каталог, стриминг FLAC/MP3, волна, радио, лайки, Web UI, обложки; метрики Звука; robots/llms; исправления очереди и доступности).

## D. Блокеры до 1.0

1. Длительная стабильность (1–2 ч) для Radio Calico, Radio Record и пользовательских потоков. Radio Paradise (Main): 120-мин соук пройден (120/120 опросов PLAYING, 0 сбоев, RSS без роста; `scripts/stability-soak.mjs`, `.cache/soak/result.json`). Остальные источники не прогонялись.
2. Hi-Res 24/96 и 24/192: PASS через Radio Club 80 (24/96 Rock; 24/192 Trance/Retro/Clasicos — WiiM PLAYING 2026-12-13). FLAC 24/44.1 на WiiM — PASS (SECTOR, в каталоге с 2026-12-13). SuperStereo/Klasu Pro/Mother Earth недоступны.
3. Истечение подписанного URL на реальном устройстве: подписанный URL оставался валиден ≥16 мин паузы (пробы 206), resume после 180 с паузы работает; момент фактического истечения (>16 мин) не достигнут, refresh при 401/403 покрыт юнит-тестами прокси.
4. ARM64: PASS на Khadas VIM2 Max (Armbian, деплой + воспроизведение); Raspberry Pi отдельно не прогонялся (инструкция `docs/installation.md` §6 — по аналогии).
5. Docker SSDP/DLNA discovery на Linux host network.
6. Zvuk: FLAC-in-MP4 (`audio/mp4`) на WiiM не проверен на железе; MP3-фолбэк работает.
7. Аудиокниги Яндекса реализованы через podcast-альбомы (главы — треки MP3 192; lossless нет); общего podcast-RSS провайдера нет (P2; эпизоды Radio Record работают).

## E. Вывод

Основной сценарий (браузер или WiiM Home → мост → WiiM Pro) подтверждён на реальном устройстве для четырёх провайдеров (Звук — по HTTP, без проверки FLAC-in-MP4 на железе). Оставшиеся внешние проверки (сеть/железо) помечены как NOT TESTED/BLOCKED.
