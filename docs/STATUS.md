# Project Status

Снимок на 2026-12-10. Репозиторий: `github.com/Ibochkarev/wiim-music-bridge`, ветка `main`.
Последний коммит на момент снимка: `c0f095d`. Версия: `0.2.0` (pre-1.0).

Легенда: ✅ PASS · ⚠️ PARTIAL · ⛔ BLOCKED · ❌ FAIL · ⬜ NOT TESTED.

## A. Основные фазы разработки (PoC → 1.0)

| Фаза | Статус | Сделано | Доказательства | Осталось |
|---|---|---|---|---|
| 0. Аудит репозитория/PoC | ✅ PASS | Код изучен, baseline зафиксирован | `docs/development/POC-AUDIT.md` | — |
| 1. Стабилизация и структура | ✅ PASS | Монолит разбит на модули, конфиг без hardcoded IP, graceful shutdown | `src/**`, коммиты `8ea87a9`, `6977ce3` | — |
| 2. Надёжность стриминга | ⚠️ PARTIAL | Range/206/416, refresh URL по 401/403, allowlist, таймауты, abort, backpressure | `src/streaming/*`, integration-тесты | Истечение URL на реальном устройстве не воспроизведено |
| 3. Каталог и Яндекс Музыка | ⚠️ PARTIAL | Коллекция, альбомы, исполнители, плейлисты, история, релизы, чарт, волна, персональные | `src/catalog/*`, `scripts/yandex_adapter.py` | Жанры/feed, подкасты (P2), категории поиска в UI WiiM |
| 4. Provider Interface | ✅ PASS | JSDoc-контракты, документ, integration-тесты | `src/providers/provider.mjs`, `docs/development/PROVIDERS.md` | — |
| 5. Admin UI | ✅ PASS | Vue 3 SPA, 8 экранов, темы, i18n | `frontend/**`, `docs/admin-ui/*` | — |
| 6. Безопасность | ⚠️ PARTIAL | Basic auth (опц.), CSRF, allowlist, валидация, rate limiting, HTTPS, `.env` 600 | `src/http-server.mjs`, `docs/security.md` | Полный аудит/пентест, CSRF-токены |
| 7. Тестирование и QA | ⚠️ PARTIAL | 43 backend + 8 frontend, стресс, 10k каталог, Docker, чистая установка | `tests/**`, `docs/development/TEST-REPORT.md` | Длительные прогоны на устройстве |
| 8. Deployment и упаковка | ⚠️ PARTIAL | Native/systemd, Docker image + контейнер проверены, compose валиден | `deploy/*`, `docs/installation.md` | ARM64, SSDP в Docker на Linux |
| 9. Open Source подготовка | ⚠️ PARTIAL | README EN/RU, Apache-2.0, CONTRIBUTING/SECURITY/CoC/CHANGELOG, шаблоны, CI | корень репозитория, `.github/` | Тег и релиз не созданы |
| 10. Release Readiness | ⚠️ PARTIAL | Отчёт готовности | `docs/RELEASE-READINESS.md` | Закрыть блокеры ниже |

## B. Web UI / Web Player / Universal Deployment

| Фаза | Статус | Комментарий |
|---|---|---|
| 0. Аудит репозитория | ✅ PASS | `docs/product/ARCHITECTURE-AUDIT.md` |
| 1. Product Architecture | ✅ PASS | `ARCHITECTURE.md`, `API.md`, `WEB-PLAYER.md`, `DEPLOYMENT-OPTIONS.md` |
| 2. Admin UI/UX Design | ✅ PASS | `docs/admin-ui/DESIGN.md` |
| 3. Frontend Foundation | ✅ PASS | Vue 3 + TS + Vite + Router, темы, i18n, API client |
| 4. Admin UI | ✅ PASS | Overview/Music/Search/Queue/Devices/Monitoring/Settings/Now Playing |
| 5. WiiM Controller | ⚠️ PARTIAL | Discovery/state/volume подтверждены на WiiM Pro; Play Now из Web UI подтверждён |
| 6. Playback State & Queue | ✅ PASS | Polling, SSE, серверная очередь с persist |
| 7. Web Player | ⚠️ PARTIAL | Pause/Next/Prev/Seek/Volume ждут ручной проверки на устройстве |
| 8. Music Experience | ⚠️ PARTIAL | Основные разделы; discovery-полнота нет |
| 9. Universal Deployment | ⚠️ PARTIAL | Native и Docker (macOS) проверены; ARM64 и SSDP в Docker на Linux нет |
| 10. Khadas Audit | ⛔ BLOCKED | Нет доступа к устройству |
| 11. Khadas Deployment | ⛔ BLOCKED | После аудита |
| 12. Stability & Release | ⚠️ PARTIAL | Стресс/10k PASS; многочасовые прогоны NOT TESTED |

## C. Подтверждено фактически

- WiiM Home: обнаружение сервера, каталог, MP3/FLAC, Liked Tracks, Next/Previous, Pause/Resume, Seek.
- Web UI: 8 страниц, light/dark/system, en/ru, мини-плеер; Play Now из браузера запускает FLAC на WiiM Pro.
- HTTPS для Web UI (`:8443`) с доверенным mkcert-сертификатом; DLNA/медиа остаются на HTTP (`:8899`).
- Docker: образ `wiim-music-bridge:local` собирается; контейнер отдаёт `/healthz`, SPA, admin API и реальный поиск (macOS, bridge network).
- Чистая установка из `git archive`: `npm ci`, venv + pip, frontend build, запуск без токена.
- Оптимизация: коллекция одним процессом адаптера (~5.2 с), кэш ~27 мс, без лишнего `Client.init()`.
- Тесты: 43 backend (`node:test`), 8 frontend (`vitest`); `tsc`/`vue-tsc` — clean.
- CI GitHub Actions зелёный на `3f8073a`; более поздние docs-коммиты ожидают прогон.

## D. Блокеры до 1.0

1. Ручная матрица команд WiiM из Web UI (Pause/Next/Previous/Seek/Volume).
2. Длительная стабильность и истечение подписанного URL на реальном устройстве.
3. ARM64 / Khadas VIM2 Max — нужен доступ к устройству.
4. Docker SSDP/DLNA discovery на Linux host network.
5. Подкасты/аудиокниги (P2) и discovery-разделы (жанры, feed).

## E. Ближайшие шаги

1. Ручной тест Web Player на WiiM Pro → закрыть блокер 1.
2. Прогон 1–2 часов воспроизведения → блокер 2.
3. Khadas read-only аудит при появлении доступа → блокер 3.
4. Docker на Linux-хосте → блокер 4.
5. Подготовка тега `1.0.0` после закрытия блокеров.
