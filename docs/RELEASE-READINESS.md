# Release Readiness

Дата: 2026-12-10
Версия: 0.2.0
Проверенный commit: `fe58935` (код); форматы и статусы провайдеров — по состоянию на эту дату.
Recommended version: **NOT READY для 1.0.0**, следующий разумный шаг — `0.3.0` / `1.0.0-rc`.

## CI и QA

| Проверка | Результат |
|---|---|
| GitHub Actions | PASS (последние прогоны зелёные) |
| Backend tests | **84/84 PASS** |
| Frontend tests | **10/10 PASS** |
| Typecheck (root + web) | PASS |
| Production build | PASS |

## Провайдеры и реальное воспроизведение

| Провайдер | Каталог | Воспроизведение на WiiM Pro |
|---|---|---|
| Yandex Music | PASS | PASS — MP3 и FLAC-in-MP4, Range 206 |
| Radio Record | PASS — 117 станций, 19 категорий, подкасты/эпизоды | PASS — AAC 96, эпизод MP3 |
| PromoDJ | PASS — Top 100 года/месяца, реальные обложки | PASS — микс MP3 |
| Lossless Radio | PASS — курированные и пользовательские станции | PASS — Ogg-FLAC 24/48 (Radio Calico) |

Матрица форматов/protocolInfo: `LOSSLESS-WIIM-COMPATIBILITY.md`.

## Матрица платформ

| Платформа | Native | Docker | Статус |
|---|---|---|---|
| macOS arm64 | PASS | PARTIAL (bridge network) | проверено |
| Linux x64 | PARTIAL (CI) | NOT TESTED (SSDP) | нужен реальный хост |
| Linux ARM64 | NOT TESTED | PARTIAL (образ + запуск в arm64 VM) | реальное железо не проверено |
| Khadas VIM2 Max | BLOCKED | BLOCKED | нет доступа |

## WiiM Controller

Матрица 11/11 PASS на реальном WiiM Pro: Play Now, Add to queue, Next, Previous, Seek,
Pause, Resume, Set Volume, Mute, Unmute, Stop. Документ: `WIIM-CONTROLLER-VALIDATION.md`.

Web UI работает независимо и одновременно с WiiM Home; «Сейчас играет» показывает кодек,
разрешение и битрейт из каталога/диагностики (сам рендерер их не сообщает).

## Длительные тесты и URL expiry

| Проверка | Статус |
|---|---|
| 100 последовательных / 10 параллельных запросов | PASS |
| 1 / 2 часа воспроизведения радио | NOT TESTED (внешние потоки недоступны: DNS не отвечает) |
| URL expiry на устройстве | NOT TESTED; логика refresh покрыта integration-тестом |

## Hi-Res

24/96 и 24/192 — NOT TESTED/BLOCKED: кандидаты (SuperStereo, Mother Earth) недоступны из текущей сети.
В каталог добавляются только проверенные станции; выдуманные характеристики не показываются.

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
Публичные потоки проходят SSRF-валидацию (DNS/IP, приватные сети, redirect re-validation, IP pinning).
Остаточные риски документированы (Basic auth без TLS и др.).

## Известные ограничения

- Renderer не сообщает фактический кодек → `Lossless Reported`, не Verified.
- `protocolInfo` консервативный; фактический MIME в HTTP-ответе.
- Очередь сервера не синхронизирована с очередью WiiM Home.
- Hi-Res 24/96/192 и CD 16/44.1 не подтверждены на реальном устройстве.
- Подкасты/аудиокниги общего назначения (P2); эпизоды Radio Record работают.
- DLNA Search из UI WiiM Home не наблюдался.

## Открытые проблемы

1. Длительная стабильность не проверена.
2. URL expiry на реальном устройстве не воспроизведён.
3. Hi-Res-станции 24/96 и 24/192 не найдены/недоступны.
4. Docker SSDP/DLNA на Linux не проверен.
5. ARM64/Khadas на реальном железе не проверены.
6. Dev-only npm advisories.

## Breaking changes

Нет по сравнению с 0.2.0 (внутренние изменения API/статики).

## Release Gate для 1.0.0

| Условие | Статус |
|---|---|
| Основной сценарий работает | PASS |
| WiiM Home не нарушен | PASS |
| Web Player основные команды | PASS (11/11) |
| Все 4 провайдера играют на WiiM | PASS |
| Streaming без критических проблем | PARTIAL (длительные прогоны нет) |
| Hi-Res подтверждён на устройстве | OPEN (BLOCKED: сеть) |
| URL expiry проверен или согласован | OPEN |
| Security: нет critical/high | PASS |
| Native install | PASS (macOS, clean install) |
| Docker на заявленных платформах | OPEN (Linux не проверен) |
| ARM64 статус определён | PARTIAL |
| CI зелёный | PASS |
| Documentation соответствует | PASS |

## Рекомендация

Выпуск `1.0.0` пока не обоснован: не закрыты длительная стабильность, URL expiry на устройстве, Hi-Res и Docker на Linux. Всё остальное проверено и задокументировано.
