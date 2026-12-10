# Pre-Release Validation Report

Дата: 2026-12-10
Проект: WiiM Music Bridge (`github.com/Ibochkarev/wiim-music-bridge`, `main`)

## 1. Executive Summary

Проведена pre-release валидация существующего проекта. Ядро работает: WiiM Home находит DLNA-сервер, Web UI и Web Player функционируют, все основные команды WiiM Pro подтверждены на реальном устройстве (11/11), ARM64-образ собирается и запускается в arm64 Linux-среде, security review не выявил критических или высоких проблем.

Полноценный выпуск `1.0.0` пока не обоснован: не закрыты длительная стабильность (1/4/8 ч), истечение подписанного URL на реальном устройстве и Docker SSDP/DLNA на Linux. Khadas недоступен в этой среде.

## 2. Проверенная версия и commit

- Version: `0.2.0`
- Baseline: `9b6b28e`; последующие проверки на `b87cd2a` и текущих изменениях (security headers).
- CI: GitHub Actions зелёный.

## 3. Общая таблица фаз

| Этап | Задача | Статус |
|---|---|---|
| 0 | Repository audit | PASS |
| 1 | WiiM Controller matrix | PASS (11/11) |
| 2 | Streaming stability / URL expiry | PARTIAL (короткие прогоны PASS; длительные NOT TESTED) |
| 3 | Docker Linux SSDP/DLNA | BLOCKED (нет Linux-хоста) |
| 4 | ARM64 | PARTIAL (образ и запуск в arm64 VM; реальное железо NOT TESTED) |
| 5 | Khadas audit | BLOCKED (нет доступа) |
| 6 | Security review | PASS (нет critical/high; документированные остаточные риски) |
| 7 | Regression QA | PASS |
| 8 | Release readiness | PARTIAL |
| 9 | Final report | этот документ |

Легенда: PASS / PARTIAL / FAIL / NOT TESTED / BLOCKED / NOT APPLICABLE.

## 4. WiiM Controller Validation

- Статус: **PASS** (11/11).
- Дата: 2026-12-10.
- Окружение: WiiM Pro `192.168.1.183`, bridge `https://192.168.1.108:8443`, macOS.
- Метод: Web API + чтение AVTransport.
- Результат: Play Now, Add to queue, Next, Previous, Seek, Pause, Resume, Set Volume, Mute, Unmute, Stop.
- Артефакт: `WIIM-CONTROLLER-VALIDATION.md`, скрипт `tests/hardware/wiim-matrix.py`.
- Ограничения: одновременная работа с WiiM Home и поведение при потере сети не проверены в этом прогоне.

## 5. Streaming Stability

- Статус: **PARTIAL**.
- Проверено: 100 последовательных Range-запросов, 10 параллельных, 30 оборванных клиентов без накопления listener'ов, полная загрузка трека = Content-Length, 10k каталог.
- Не проверено: 1/4/8-часовые прогоны, RSS/heap под нагрузкой на устройстве.
- Артефакт: `docs/development/TEST-REPORT.md`.

## 6. URL Expiry

- Статус: **PARTIAL**.
- Реализовано: refresh по upstream 401/403 (один раз), кэш 5 мин, дедупликация resolve.
- Доказательство: integration-тест (401 → invalidate → re-resolve → 206).
- Не проверено: фактическое истечение URL во время воспроизведения на WiiM.

## 7. Docker Linux Validation

- Статус: **BLOCKED**.
- Причина: в среде только Docker Desktop на macOS, нет Linux-хоста с WiiM.
- Проверено на macOS: образ собирается, контейнер отдаёт `/healthz`, SPA, admin API и реальный поиск.
- Нужно: Linux host, `network_mode: host`, проверить SSDP discovery и воспроизведение. Инструкция: `docs/deployment/DEPLOYMENT-OPTIONS.md`.

## 8. ARM64 Compatibility

- Статус: **PARTIAL**.
- Проверено: `docker buildx build --platform linux/arm64` → образ; запуск контейнера в arm64 Linux VM Docker Desktop: `/healthz` 200, SPA 200, SSDP NOTIFY.
- Не проверено: реальное ARM-железо, DLNA discovery, производительность.
- Артефакт: `ARM64-VALIDATION.md`.

## 9. Khadas Audit

- Статус: **BLOCKED**.
- Причина: нет доступа к устройству в этой среде.
- План read-only аудита: `docs/installation.md` (ARM-раздел) и `docs/deployment/DEPLOYMENT-OPTIONS.md`.
- Никаких изменений ОС/данных устройства не выполнялось.

## 10. Security Review

- Статус: **PASS** (нет critical/high), остаточные риски документированы.
- Исправлено: CSP, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`.
- Production-зависимости: 0 уязвимостей; dev-only moderate.
- Артефакт: `SECURITY-REVIEW.md`.
- Не является пентестом.

## 11. Automated QA

| Проверка | Результат |
|---|---|
| Backend `npm test` | 43/43 PASS |
| Frontend `vitest` | 8/8 PASS |
| Root `tsc --noEmit` | PASS |
| Web `vue-tsc --noEmit` | PASS |
| `vite build` | PASS |
| Clean install из `git archive` | PASS (macOS) |
| CI | PASS |
| `npm audit --omit=dev` | 0 |

## 12. Known Issues

- Renderer не сообщает фактический кодек → `Lossless Reported`, не `Lossless Verified`.
- `protocolInfo` консервативный `audio/mpeg` при фактическом MIME в HTTP.
- Серверная очередь не синхронизирована с очередью WiiM Home.
- DLNA Search из UI WiiM Home не наблюдался.
- Basic auth без HTTPS не шифруется (рекомендуется TLS).
- Dev-only npm advisories.
- Подкасты/аудиокниги, жанры/feed не реализованы (P2).

## 13. Remaining Blockers

1. Длительная стабильность (1/4/8 ч) не проверена.
2. URL expiry на реальном устройстве не воспроизведён.
3. Docker SSDP/DLNA на Linux не проверен (нет хоста).
4. ARM64 на реальном железе не проверен.
5. Khadas VIM2 Max недоступен.

## 14. Release Readiness

Полный отчёт: `docs/RELEASE-READINESS.md`.
Gate `1.0.0` не выполнен: открыты пункты 13.1–13.4. Всё остальное (сценарий, WiiM Home, Web Player, security, native install, CI, документация) — PASS.

## 15. Recommendation

**NOT READY FOR 1.0.0** (но близко).

Что нужно перед 1.0.0:
1. 1-часовой (минимум) прогон воспроизведения с мониторингом памяти и соединений.
2. Проверка истечения URL на устройстве или явно согласованное ограничение.
3. Docker-проверка SSDP/DLNA на Linux-хосте.
4. Решение по ARM64: заявить как unsupported или проверить на реальном железе.
5. Khadas не обязателен для 1.0.0 — статус `BLOCKED` документирован.

После закрытия 1–3 можно выпускать `1.0.0` (или `0.3.0` → `1.0.0-rc`).
