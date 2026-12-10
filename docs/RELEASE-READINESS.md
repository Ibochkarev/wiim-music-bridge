# Release Readiness

Дата: 2026-12-10
Версия: 0.2.0
Проверенный commit: `b87cd2a` (плюс security headers)
Recommended version: **NOT READY для 1.0.0**, следующий разумный шаг — `0.3.0` / `1.0.0-rc`.

## CI и QA

| Проверка | Результат |
|---|---|
| GitHub Actions | PASS (последние прогоны зелёные) |
| Backend tests | 43/43 PASS |
| Frontend tests | 8/8 PASS |
| Typecheck (root + web) | PASS |
| Production build | PASS (~284 KB, main 51 KB gzip) |

## Матрица платформ

| Платформа | Native | Docker | Статус |
|---|---|---|---|
| macOS arm64 | PASS | PARTIAL (bridge network) | проверено |
| Linux x64 | PARTIAL (CI) | NOT TESTED (SSDP) | нужен реальный хост |
| Linux ARM64 | NOT TESTED | PARTIAL (образ + запуск в arm64 VM) | реальное железо не проверено |
| Khadas VIM2 Max | BLOCKED | BLOCKED | нет доступа |

## WiiM Controller

Матрица 11/11 PASS на реальном WiiM Pro (Play Now, Next, Previous, Seek, Pause, Resume, Volume, Mute, Unmute, Stop, Add to queue).
Документ: `WIIM-CONTROLLER-VALIDATION.md`.

## Длительные тесты и URL expiry

| Проверка | Статус |
|---|---|
| 100 последовательных / 10 параллельных запросов | PASS |
| 1 / 4 / 8 часов воспроизведения | NOT TESTED (нужно устройство и время) |
| URL expiry на устройстве | NOT TESTED; логика refresh покрыта integration-тестом |

## Docker Linux

BLOCKED: в среде только Docker Desktop на macOS. Инструкция для проверки:
`docs/deployment/DEPLOYMENT-OPTIONS.md`.

## ARM64

Образ `linux/arm64` собирается и запускается (arm64 Linux VM): healthz, SPA, SSDP notify.
Реальное ARM-железо и DLNA discovery: NOT TESTED. Документ: `ARM64-VALIDATION.md`.

## Khadas VIM2 Max

BLOCKED: нет доступа. Аудит будет `KHADAS-AUDIT.md` после доступа.

## Security

`SECURITY-REVIEW.md`: критических/высоких проблем нет; добавлены CSP и security-заголовки.
Остаточные риски документированы (Basic auth без TLS и др.).

## Известные ограничения

- Renderer не сообщает фактический кодек → `Lossless Reported`, не Verified.
- `protocolInfo` консервативный `audio/mpeg`, фактический MIME в HTTP.
- Очередь сервера не синхронизирована с очередью WiiM Home.
- Подкасты/аудиокниги, жанры/feed не реализованы (P2).
- DLNA Search из UI WiiM Home не наблюдался.

## Открытые проблемы

1. Длительная стабильность не проверена.
2. URL expiry на реальном устройстве не воспроизведён.
3. Docker SSDP/DLNA на Linux не проверен.
4. ARM64/Khadas на реальном железе не проверены.
5. Dev-only npm advisories.

## Breaking changes

Нет по сравнению с 0.2.0 (внутренние изменения API/статики).

## Release Gate для 1.0.0

| Условие | Статус |
|---|---|
| Основной сценарий работает | PASS |
| WiiM Home не нарушен | PASS |
| Web Player основные команды | PASS (11/11) |
| Streaming без критических проблем | PARTIAL (длительные прогоны нет) |
| URL expiry проверен или согласован | OPEN |
| Security: нет critical/high | PASS |
| Native install | PASS (macOS, clean install) |
| Docker на заявленных платформах | OPEN (Linux не проверен) |
| ARM64 статус определён | PARTIAL |
| CI зелёный | PASS |
| Documentation соответствует | PASS |

## Рекомендация

Выпуск `1.0.0` пока не обоснован: не закрыты длительная стабильность, URL expiry на устройстве и Docker на Linux. Всё остальное проверено и задокументировано.
