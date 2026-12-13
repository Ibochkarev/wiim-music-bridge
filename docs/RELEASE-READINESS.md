# Release Readiness

Дата: 2026-12-11
Версия: 0.7.0
Проверенный commit: `df5a9a5` (код); форматы и статусы провайдеров — на эту дату.
Recommended version: **NOT READY для 1.0.0**; `0.7.0` — pre-1.0 релиз. Следующий шаг: `1.0.0-rc` после закрытия блокеров ниже.

## CI и QA

| Проверка | Результат |
|---|---|
| GitHub Actions | PASS (последние прогоны зелёные) |
| Backend tests | **110/110 PASS** |
| Frontend tests | **10/10 PASS** |
| Typecheck (root + web) | PASS |
| Production build | PASS |

## Провайдеры и реальное воспроизведение

| Провайдер | Каталог | Воспроизведение на WiiM Pro |
|---|---|---|
| Yandex Music | PASS | PASS — MP3 и FLAC-in-MP4, Range 206 |
| Radio Record | PASS — 117 станций, 19 категорий, подкасты/эпизоды | PASS — AAC 96, эпизод MP3 |
| PromoDJ | PASS — Top 100 года/месяца, реальные обложки | PASS — микс MP3 |
| Lossless Radio | PASS — 34 курированные и пользовательские станции | PASS — Ogg-FLAC от CD 16/44.1 до Hi-Res 24/192 (Radio Club 80; все новые станции отыграны на WiiM 2026-12-13) |

Матрица форматов/protocolInfo: `LOSSLESS-WIIM-COMPATIBILITY.md`.

## Матрица платформ

| Платформа | Native | Docker | Статус |
|---|---|---|---|
| macOS arm64 | PASS | PARTIAL (bridge network) | проверено |
| Linux x64 | PARTIAL (CI) | NOT TESTED (SSDP) | нужен реальный хост |
| Linux ARM64 | PASS (Khadas VIM2 Max) | PARTIAL (образ + запуск в arm64 VM) | проверено на железе: деплой, поиск, SSDP, воспроизведение |
| Khadas VIM2 Max | PASS | BLOCKED | Armbian 26.8.1: healthz/search/SSDP/playback проверены 2026-12-13 |

## WiiM Controller

Матрица 11/11 PASS на реальном WiiM Pro: Play Now, Add to queue, Next, Previous, Seek, Pause, Resume, Set Volume, Mute, Unmute, Stop.

Web UI работает независимо от WiiM Home; «Сейчас играет» показывает кодек, разрешение и битрейт из каталога/диагностики (рендерер их не сообщает).

## Длительные тесты и URL expiry

| Проверка | Статус |
|---|---|
| 100 последовательных / 10 параллельных запросов | PASS |
| 2 часа воспроизведения радио | PASS на Radio Paradise (120 мин, 120/120 опросов PLAYING, 0 сбоев); остальные источники — частично |
| URL expiry на устройстве | NOT TESTED; логика refresh покрыта integration-тестом |

## Hi-Res

CD 16/44.1 — PASS на реальном WiiM (Radio Paradise, Naim Jazz). FLAC 24/44.1 — PASS (SECTOR Geny: bridge probe + WiiM PLAYING; сеть SECTOR в каталоге с 2026-12-13). 24/96 и 24/192 — PASS через Radio Club 80 (Rock 24/96; Trance/Retro/Clasicos 24/192 играли на WiiM Pro 2026-12-13; у Trance старт ~15 с).
В каталог добавляются только проверенные станции; выдуманные характеристики не показываются.

## Docker Linux

Не проверен на Linux-хосте: образ собирается и работает на Docker Desktop (macOS), но SSDP/multicast требует host network (инструкция: `docs/installation.md` §10).

## ARM64

PASS на Khadas VIM2 Max (Armbian 26.8.1, aarch64): деплой, healthz, поиск, SSDP-анонсы и воспроизведение проверены 2026-12-13 (`docs/installation.md` §7). Образ `linux/arm64` дополнительно собирается и запускается в arm64 VM. Raspberry Pi отдельно не прогонялся.

## Security

`docs/security.md`: критических/высоких проблем не выявлено; есть CSP и security-заголовки.
Публичные потоки проходят SSRF-валидацию (DNS/IP, приватные сети, redirect re-validation, IP pinning).
Остаточные риски документированы (Basic auth без TLS и др.).

## Известные ограничения

- Renderer не сообщает фактический кодек → `Lossless Reported`, не Verified.
- `protocolInfo` для Yandex-треков консервативный (`audio/mpeg`); для радио — фактический MIME станции в HTTP-ответе и DIDL.
- Очередь сервера не синхронизирована с очередью WiiM Home.
- Hi-Res 24/96/192 подтверждён воспроизведением на устройстве (Radio Club 80, 2026-12-13; рендерер формат не сообщает); длинные прогоны Hi-Res не проводились.
- Подкасты/аудиокниги общего назначения (P2); эпизоды Radio Record работают.
- DLNA Search из UI WiiM Home не наблюдался.

## Открытые проблемы

1. Длительная стабильность проверена частично: 120-мин соук Radio Paradise (Main) FLAC на WiiM Pro пройден (120 опросов PLAYING, 0 сбоев, RSS без роста; `scripts/stability-soak.mjs`). Radio Calico, Radio Record и пользовательские потоки не прогонялись.
2. URL expiry: подписанный URL жив ≥16 мин паузы (пробы 206), resume после 180 с работает; фактическое истечение не воспроизведено (refresh при 401/403 покрыт тестами прокси).
3. Hi-Res 24/96 и 24/192 доступны через Radio Club 80 (проверено на устройстве). SuperStereo/Klasu Pro/Mother Earth недоступны из сети моста.
4. Docker SSDP/DLNA на Linux не проверен.
5. Raspberry Pi отдельно не прогонялся (ARM64 проверен на Khadas VIM2 Max; инструкция для Pi — по аналогии).
6. Dev-only npm advisories.

## Breaking changes

Нет по сравнению с 0.6.0 (внутренние изменения API/статики).

## Release Gate для 1.0.0

| Условие | Статус |
|---|---|
| Основной сценарий работает | PASS |
| WiiM Home не нарушен | PASS |
| Web Player основные команды | PASS (11/11) |
| Все 4 провайдера играют на WiiM | PASS |
| Streaming без критических проблем | PARTIAL (120-мин соук Radio Paradise PASS; другие источники не прогонялись) |
| CD 16/44.1 подтверждён на устройстве | PASS |
| Hi-Res подтверждён на устройстве | PASS (Radio Club 80 24/96 и 24/192, воспроизведение подтверждено 2026-12-13) |
| URL expiry проверен или согласован | OPEN |
| Security: нет critical/high | PASS |
| Native install | PASS (macOS, clean install) |
| Docker на заявленных платформах | OPEN (Linux не проверен) |
| ARM64 статус определён | PASS (Khadas VIM2 Max; Raspberry Pi — по инструкции) |
| CI зелёный | PASS |
| Documentation соответствует | PASS |

## Рекомендация

`1.0.0` пока не готов: не закрыты длительная стабильность остальных источников, URL expiry на устройстве и Docker на Linux. Остальное проверено и задокументировано.
