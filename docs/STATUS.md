# Project Status

Снимок на 2026-12-10. Репозиторий: `github.com/Ibochkarev/wiim-music-bridge`, ветка `main`.
Последний коммит: `ef783b4`. Версия: `0.2.0` (pre-1.0). Опубликованы релизы `v0.1.0` и `v0.2.0`.
Лицензия: Apache-2.0.

Легенда: ✅ PASS · ⚠️ PARTIAL · ⛔ BLOCKED · ❌ FAIL · ⬜ NOT TESTED.

## A. Основные фазы разработки (PoC → 1.0)

| Фаза | Статус | Сделано | Доказательства | Осталось |
|---|---|---|---|---|
| 0. Аудит репозитория/PoC | ✅ PASS | Код изучен, baseline зафиксирован | `docs/development/POC-AUDIT.md` | — |
| 1. Стабилизация и структура | ✅ PASS | Модули, конфиг, lifecycle, JSDoc-типы | `src/**`, `package.json` | — |
| 2. Надёжность стриминга | ⚠️ PARTIAL | Range/206/416, refresh URL, allowlist, таймауты, abort, backpressure, тесты | `src/streaming/*`, integration-тесты | Истечение URL на реальном устройстве не воспроизведено |
| 3. Каталог и Яндекс Музыка | ⚠️ PARTIAL | Коллекция, альбомы, исполнители, плейлисты, история, релизы, чарт, волна + подборки/«встряхнуть», персональные, лайки | `src/catalog/*`, `scripts/yandex_adapter.py`, `YANDEX-FEATURE-MATRIX.md` | Жанры/feed, подкасты (P2), DLNA Search из UI WiiM |
| 4. Provider Interface | ✅ PASS | JSDoc-контракты, `PROVIDERS.md`, integration-тесты с фейковым адаптером | `src/providers/provider.mjs` | — |
| 5. Admin UI / Web UI | ✅ PASS | Vue 3 SPA: Overview, Music, Search, Queue, Devices, Monitoring, Settings, Now Playing; темы; en/ru; app-паттерны | `frontend/**`, `docs/admin-ui/*` | — |
| 6. Безопасность | ⚠️ PARTIAL | Basic auth, CSRF Origin-check, allowlist, валидация, rate limiting, HTTPS, `.env` 600 | `src/http-server.mjs`, `docs/security.md` | Полный аудит, CSRF-токены, TLS для DLNA-порта невозможен по природе |
| 7. Тестирование и QA | ⚠️ PARTIAL | 43 backend + 8 frontend тестов, стресс, 10k каталог, Docker, чистая установка, браузерный UI-свип | `tests/**`, `docs/development/TEST-REPORT.md` | Длительные прогоны на устройстве |
| 8. Deployment и упаковка | ⚠️ PARTIAL | Native/systemd, Docker image + контейнер, compose config | `deploy/*`, `docs/installation.md` | ARM64, SSDP в Docker на Linux |
| 9. Open Source подготовка | ✅ PASS | README EN/RU, Apache-2.0, CONTRIBUTING/SECURITY/CoC/CHANGELOG, шаблоны, CI, релизы v0.1.0/v0.2.0 | корень репозитория, GitHub Releases | Теги следующих версий |
| 10. Release Readiness | ⚠️ PARTIAL | Отчёт готовности | `docs/RELEASE-READINESS.md` | Закрыть блокеры ниже |

## B. Web UI / Web Player / Universal Deployment

| Фаза | Статус | Комментарий |
|---|---|---|
| 0. Аудит репозитория | ✅ PASS | `docs/product/ARCHITECTURE-AUDIT.md` |
| 1. Product Architecture | ✅ PASS | `ARCHITECTURE.md`, `API.md`, `WEB-PLAYER.md`, `DEPLOYMENT-OPTIONS.md` |
| 2. Admin UI/UX Design | ✅ PASS | `docs/admin-ui/DESIGN.md` |
| 3. Frontend Foundation | ✅ PASS | Vue 3 + TS + Vite + Router, темы, i18n, API client |
| 4. Admin UI | ✅ PASS | 8 экранов + детальные страницы |
| 5. WiiM Controller | ⚠️ PARTIAL | Discovery/state подтверждены; Play/Pause и Volume проверены на WiiM Pro; Next/Previous/Seek ждут проверки |
| 6. Playback State & Queue | ✅ PASS | Polling, SSE, очередь с persist |
| 7. Web Player | ⚠️ PARTIAL | Play Now подтверждён (FLAC 206); остальные команды — частично |
| 8. Music Experience | ⚠️ PARTIAL | Основные разделы и app-паттерны; discovery-полнота нет |
| 9. Universal Deployment | ⚠️ PARTIAL | Native и Docker (macOS) проверены; ARM64 и SSDP в Docker на Linux нет |
| 10. Khadas Audit | ⛔ BLOCKED | Нет доступа к устройству |
| 11. Khadas Deployment | ⛔ BLOCKED | После аудита |
| 12. Stability & Release | ⚠️ PARTIAL | Стресс/10k PASS; многочасовые прогоны NOT TESTED |

## C. Подтверждено фактически

- WiiM Home: обнаружение, каталог, MP3/FLAC, Liked, Next/Previous, Pause/Resume/Seek.
- Web UI: все экраны, light/dark/system, en/ru, адаптивность 1920→390 (включая 7" 1024×600 и 800×480) без horizontal overflow.
- Web Player: Play Now из браузера запускает FLAC на WiiM Pro; Play/Pause и Volume подтверждены на устройстве.
- HTTPS для Web UI (`:8443`) с доверенным mkcert-сертификатом; DLNA/медиа остаются на HTTP (`:8899`).
- Docker: образ собирается; контейнер отдаёт `/healthz`, SPA, admin API и реальный поиск.
- Чистая установка из `git archive`: `npm ci`, venv + pip, frontend build, запуск без токена.
- Тесты: 43 backend (`node:test`), 8 frontend (`vitest`); `tsc`/`vue-tsc` clean; CI зелёный на `ef783b4`.
- Релизы: `v0.1.0` (PoC) и `v0.2.0` (Web UI/Player, WiiM Controller).

## D. Блокеры до 1.0

1. Полная ручная матрица команд WiiM из Web UI (Next/Previous/Seek).
2. Длительная стабильность и истечение подписанного URL на реальном устройстве.
3. ARM64 / Khadas VIM2 Max — нужен доступ к устройству.
4. Docker SSDP/DLNA discovery на Linux host network.
5. Подкасты/аудиокниги (P2) и discovery-разделы (жанры, feed).

## E. Ближайшие шаги

1. Ручной тест Next/Previous/Seek в Web UI → закрыть блокер 1.
2. Прогон 1–2 часов воспроизведения → блокер 2.
3. Khadas read-only аудит при появлении доступа → блокер 3.
4. Docker на Linux-хосте → блокер 4.
5. Подготовка `v0.3.0` / `1.0.0` после закрытия блокеров.
