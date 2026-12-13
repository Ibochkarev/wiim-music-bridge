# Project Status

Снимок на 2026-12-13. Репозиторий: `github.com/Ibochkarev/wiim-music-bridge`, ветка `main`.
Версия: `0.5.1` (pre-1.0). Опубликованы релизы `v0.1.0`, `v0.2.0`, `v0.3.0`, `v0.4.0`, `v0.4.1`, `v0.5.0`, `v0.5.1`. Лицензия: Apache-2.0.
Коммит кода на момент обновления: `2d3769c` (bump версии и документальные коммиты не меняют код).

Легенда: ✅ PASS · ⚠️ PARTIAL · ⛔ BLOCKED · ❌ FAIL · ⬜ NOT TESTED.

## A. Основные фазы разработки (PoC → 1.0)

| Фаза | Статус | Сделано | Доказательства | Осталось |
|---|---|---|---|---|
| 0. Аудит репозитория/PoC | ✅ PASS | Код изучен, baseline зафиксирован | `docs/development/POC-AUDIT.md` | — |
| 1. Стабилизация и структура | ✅ PASS | Модули, конфиг, lifecycle, JSDoc-типы | `src/**`, `package.json` | — |
| 2. Надёжность стриминга | ⚠️ PARTIAL | Range/206/416, ICY passthrough, reconnect, abort, backpressure, SSRF-safe апстрим, диагностика потоков | `src/streaming/*`, integration-тесты | Истечение подписанного URL на реальном устройстве не воспроизведено |
| 3. Каталог и Яндекс Музыка | ⚠️ PARTIAL | Коллекция, альбомы, исполнители, плейлисты, история, релизы, чарт, волна, подборки, лайки, жанры (дерево → playable wave-станции) | `src/catalog/*`, `scripts/yandex_adapter.py`, `YANDEX-FEATURE-MATRIX.md` | Аудиокниги (playable API нет: жанры `audiobooks`/`fiction` есть в дереве, но без wave-пресетов; search `type=book` не поддерживается), DLNA Search из UI WiiM |
| 4. Provider Interface | ✅ PASS | Реестр провайдеров (`src/providers/registry.mjs`), единый `/stream/<provider>/<id>`, 4 провайдера, integration-тесты | `src/providers/*`, `PROVIDERS-IMPLEMENTATION-REPORT.md` | — |
| 5. Admin UI / Web UI | ✅ PASS | Vue 3 SPA: 11 экранов, темы, en/ru, скелетоны, inline-ошибки, редактирование станций, параметры потока в «Сейчас играет», адаптив 1920→390 | `frontend/**`, `docs/admin-ui/*` | — |
| 6. Безопасность | ⚠️ PARTIAL | Basic auth, CSRF-токен + Origin-check + Host allowlist (anti-rebinding), валидация, rate limiting, HTTPS, `.env` 600, CSP | `src/http-server.mjs`, `src/security/*`, `SECURITY-REVIEW.md` | Полный аудит (пентест); TLS для DLNA-порта невозможен по природе |
| 7. Тестирование и QA | ⚠️ PARTIAL | **110 backend + 8 python + 10 frontend** тестов, стресс, 10k каталог, Docker, чистая установка, браузерный UI-свип | `tests/**`, `docs/development/TEST-REPORT.md` | Длительные прогоны на устройстве |
| 8. Deployment и упаковка | ⚠️ PARTIAL | Native/systemd, Docker image + compose, ARM64 на реальном железе (Khadas VIM2 Max, Armbian: деплой, поиск, SSDP, воспроизведение) | `deploy/*`, `docs/installation.md`, `ARM64-VALIDATION.md`, `scripts/install.sh` | SSDP в Docker на Linux |
| 9. Open Source подготовка | ✅ PASS | README EN/RU, Apache-2.0, CONTRIBUTING/SECURITY/CoC/CHANGELOG, CI, релизы v0.1.0/v0.2.0/v0.3.0/v0.4.0/v0.4.1 | корень репозитория, GitHub Releases | Теги следующих версий |
| 10. Release Readiness | ⚠️ PARTIAL | Отчёт готовности, матрица совместимости WiiM | `docs/RELEASE-READINESS.md`, `LOSSLESS-WIIM-COMPATIBILITY.md` | Закрыть блокеры ниже |

## B. Поддержка провайдеров

| Провайдер | Каталог | Воспроизведение на WiiM | Источник |
|---|---|---|---|
| Yandex Music | коллекция, поиск, альбомы, чарт, волна | ✅ PASS (MP3 и FLAC-in-MP4, 206) | официальный адаптер, токен пользователя |
| Radio Record | 117 станций, 19 категорий, подкасты и эпизоды | ✅ PASS (AAC 96, эпизод MP3) | официальный каталог/API |
| PromoDJ | Top 100 года/месяца, реальные обложки | ✅ PASS (микс MP3) | публичный HTML + подписанные URL |
| Lossless Radio | 8 курированных + пользовательские станции, категории, избранное | ✅ PASS (Ogg-FLAC 24/48 Radio Calico; 16/44.1 Radio Paradise и Naim) | публичные потоки, SSRF-валидация |

Матрица форматов и HTTP-поведения: `LOSSLESS-WIIM-COMPATIBILITY.md`.

## C. Web UI / Web Player / Universal Deployment

| Фаза | Статус | Комментарий |
|---|---|---|
| 0. Аудит репозитория | ✅ PASS | `docs/development/POC-AUDIT.md` |
| 1. Product Architecture | ✅ PASS | `ARCHITECTURE.md`, `API.md`, `WEB-PLAYER.md`, `DEPLOYMENT-OPTIONS.md` |
| 2. Admin UI/UX Design | ✅ PASS | `docs/admin-ui/DESIGN.md` |
| 3. Frontend Foundation | ✅ PASS | Vue 3 + TS + Vite + Router, темы, i18n, API client |
| 4. Admin UI | ✅ PASS | 11 экранов, скелетоны, состояния ошибка/пусто не пересекаются |
| 5. WiiM Controller | ✅ PASS | Матрица **11/11** на реальном WiiM Pro: Play Now, Add queue, Next, Previous, Seek, Pause, Resume, Volume, Mute, Unmute, Stop |
| 6. Playback State & Queue | ✅ PASS | Polling + SSE, очередь с persist; пустая очередь не показывается |
| 7. Web Player | ✅ PASS | Управление и качество потока в «Сейчас играет» (FLAC · 24/48 подтверждено вживую) |
| 8. Music Experience | ⚠️ PARTIAL | Каталог всех 4 провайдеров, поиск, избранное; discovery Yandex не полон |
| 9. Universal Deployment | ⚠️ PARTIAL | Native (Linux x64/arm64, macOS) и Docker (macOS) проверены; SSDP в Docker на Linux нет |
| 10. Khadas Audit | ✅ PASS | Устройство доступно, аудит и деплой выполнены 2026-12-13 (Armbian 26.8.1, aarch64) |
| 11. Khadas Deployment | ✅ PASS | Мост развёрнут в `/opt/wiim-music-bridge`, healthz/поиск/SSDP/воспроизведение проверены |
| 12. Stability & Release | ⚠️ PARTIAL | Стресс/10k PASS; многочасовые прогоны NOT TESTED |

## D. Подтверждено фактически

- WiiM Home: обнаружение, каталог, MP3/FLAC, Next/Previous, Pause/Resume/Seek — **11/11 команд**.
- Web UI: все экраны, light/dark/system, en/ru, локализованные единицы времени,
  адаптив 1920→390 (включая 7" 1024×600 и 800×480) без горизонтального overflow;
  скриптовый аудит 1440×990 и FullHD (`scripts/ui-audit.mjs`, Chrome DevTools MCP) — чисто.
- Web Player: Play Now запускает поток на WiiM Pro; «Сейчас играет» показывает кодек/разрешение/битрейт
  из каталога и диагностики (WiiM не сообщает декодированный формат).
- HTTPS для Web UI (`:8443`) с доверенным mkcert-сертификатом; DLNA/медиа остаются на HTTP (`:8899`).
- Docker: образ собирается; контейнер отдаёт `/healthz`, SPA, admin API и реальный поиск.
- Чистая установка из `git archive`: `npm ci`, venv + pip, frontend build, запуск без токена.
- Тесты: **110 backend** (`node:test`), **8 python adapter** (`unittest`, в CI), **10 frontend** (`vitest`); `tsc`/`vue-tsc` clean; CI зелёный.
- Yandex: Lossless через библиотечный `tracks_file_info` (эквивалентность проверена вживую), Rotor Sessions с feedback started/finished/skip от реальных событий WiiM; аудит и исследование Ynison — `docs/development/YANDEX-AUDIT-2026-12-11.md`, `YANDEX-YNISON-RESEARCH.md`.
- Релизы: `v0.1.0` (PoC), `v0.2.0` (Web UI/Player, WiiM Controller), `v0.3.0` (провайдеры Radio Record/PromoDJ/Lossless Radio, radio streaming, полировка Web UI) и `v0.4.0` (дерево жанров Yandex в Web UI и DLNA, мобильные фиксы, UI-аудит 390px/светлая тема), `v0.4.1` (CSRF-токены и Host allowlist), `v0.5.0` (Rotor Sessions + библиотечный Lossless API Яндекса, CLS/скелетоны, Lossless Radio — 34 станции включая Hi-Res 24/192), `v0.5.1` (play-list очередь для альбомов/плейлистов и списков Music/Search, избранное для курируемых станций).

## E. Блокеры до 1.0

1. Длительная стабильность (1–2 ч) для Radio Calico, Radio Record и пользовательских потоков.
   120-мин соук на Radio Paradise (Main) пройден: 120/120 опросов PLAYING, 0 сбоев, RSS не растёт
   (`scripts/stability-soak.mjs`, итог `.cache/soak/result.json`). Остальные источники не прогонялись.
2. Hi-Res 24/96 и 24/192: PASS через Radio Club 80 (24/96 Rock; 24/192 Trance/Retro/Clasicos — WiiM PLAYING 2026-12-13); FLAC 24/44.1 на WiiM — PASS (SECTOR, в каталоге с 2026-12-13). SuperStereo/Klasu Pro/Mother Earth по-прежнему недоступны.
3. Истечение подписанного URL на реальном устройстве не воспроизведено.
4. ARM64 проверен на Khadas VIM2 Max (Armbian, деплой + воспроизведение); Raspberry Pi отдельно не прогонялся — инструкция `docs/installation.md` §6 написана по аналогии.
5. Docker SSDP/DLNA discovery на Linux host network.
6. Подкасты/аудиокниги общего назначения (P2; эпизоды Radio Record уже работают).

## F. Вывод

Основной сценарий (браузер или WiiM Home → мост → WiiM Pro) работает и подтверждён на реальном
устройстве для всех четырёх провайдеров. Остались внешние проверки, требующие сети и железа;
они честно помечены как NOT TESTED/BLOCKED и не претендуют на «Verified».
