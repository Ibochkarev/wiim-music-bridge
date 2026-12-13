# Lossless / WiiM Compatibility Matrix

Дата: 2026-12-10
Устройство: WiiM Pro (`192.168.1.183`, «Медиа комната»), bridge на macOS.
Метод: реальное воспроизведение через `http://<bridge>:8899/stream/...` с проверкой AVTransport (`GetTransportInfo`, `GetPositionInfo`) и анализом потока (curl/ffprobe) на стороне сервера.

Статусы: PASS (воспроизведение подтверждено) · PARTIAL · NOT TESTED · BLOCKED.

## Матрица

| Формат | Разрешение / битность | Источник проверки | MIME | protocolInfo (DIDL) | WiiM Pro | Примечание |
|---|---|---|---|---|---|---|
| Ogg-FLAC | 24-bit / 48 kHz | Radio Calico | `application/ogg` | `http-get:*:application/ogg:*` | **PASS** | PLAYING, позиция растёт, duration 0 |
| Ogg-FLAC | 16-bit / 44.1 kHz | Radio Paradise (Main/Chill/Rock/Eclectic), Naim Radio/Jazz/Classical | `application/ogg` | `http-get:*:application/ogg:*` | **PASS** | Radio Paradise и Naim Jazz: PLAYING, позиция растёт; остальные проверены ffprobe |
| FLAC (native) | 16/44.1 | Yandex Music (flac-mp4) | `audio/mp4` | `http-get:*:audio/mpeg:*` | PASS (FLAC играл) | Yandex отдаёт FLAC в MP4 |
| Ogg-FLAC | 24/48 | Radio Calico; Frequence 3 Dance/Gold/Urban/World; SECTOR Progressive/Classical | `application/ogg` | `http-get:*:application/ogg:*` | **PASS** | PLAYING на WiiM (2026-12-13); старт зависит от upstream |
| FLAC (Ogg) | 24/96 | Radio Club 80 Rock; SECTOR Jazz | `application/ogg` | `http-get:*:application/ogg:*` | **PASS** | ffprobe 96000 Hz/24 bit; WiiM PLAYING (2026-12-13). SuperStereo demo — AAC (не FLAC), Klasu Pro недостижим |
| FLAC (Ogg) | 24/192 | Radio Club 80 Trance/Retro/Clasicos | `application/ogg` | `http-get:*:application/ogg:*` | **PASS** | ffprobe 192000 Hz/24 bit; WiiM PLAYING (2026-12-13). Upstream из RU на грани realtime (~700 КБ/с при нужных ~570), старт медленный; с джиттер-буфером прокси (~2.5 с) лаг ≤2.1 с, сталов нет. Mother Earth закрылась в 2026 |
| FLAC (Ogg) | 24/44.1 | SECTOR Geny/Indigo/Next/Zed/Space; TrancePulse | `application/ogg` | `http-get:*:application/ogg:*` | **PASS** | Bridge probe + WiiM PLAYING (2026-12-13). Сеть SECTOR и TrancePulse с 2026-12-13 в курируемом каталоге |
| CD Quality | 16/44.1 | Radio Paradise, Naim Radio | `application/ogg` | `http-get:*:application/ogg:*` | **PASS** | 7 станций добавлены в курированный каталог |
| WAV / PCM | — | — | — | — | NOT TESTED | Нужен проверенный поток |
| MP3 | 320 / 192 | Yandex Music, PromoDJ | `audio/mpeg` | `http-get:*:audio/mpeg:*` | **PASS** | Миксы PromoDJ и треки ЯМ |
| AAC (ADTS) | 96 kbps | Radio Record | `audio/aac` | `http-get:*:audio/aac:*` | **PASS** | Станция Record |
| HLS AAC | ~112 kbps | Radio Record | `application/vnd.apple.mpegurl` | — | NOT TESTED | WiiM HLS не обещаем |

## HTTP-поведение (проверено)

| Проверка | Результат |
|---|---|
| GET | PASS |
| HEAD | PASS |
| Range / 206 | PASS (Radio Calico, PromoDJ, Yandex) |
| 416 | PASS (локальные медиа; интеграционный тест) |
| Content-Length для конечных ресурсов | PASS |
| Бесконечный поток без Content-Length | PASS (радио, duration 0 в DIDL) |
| Обложка станции в Now Playing | PASS (albumArtURI через DIDL) |
| Отображение в WiiM Home | PASS (станции и эпизоды видны в DLNA-каталоге) |

## protocolInfo

- Радио Lossless: MIME из проверки потока (`application/ogg` для Radio Calico).
- Эпизоды/миксы: `audio/mpeg`.
- Yandex: консервативно `audio/mpeg`; реальный MIME в HTTP-ответе (FLAC-in-MP4 отдаётся как `audio/mp4`).

MIME не подменяется без подтверждения; перекодирование не выполняется.

## Ограничения

- WiiM не сообщает декодированный формат (`actualQuality` пустой), поэтому «WiiM Compatible» означает подтверждённое воспроизведение, а не подтверждённое lossless-декодирование.
- Hi-Res 24/96 и 24/192: PASS через Radio Club 80 (Чили) — потоки 24/96 и 24/192 играли на WiiM Pro 2026-12-13 (статус совместимости = факт воспроизведения, не декодирования: рендерер формат не сообщает). Прежние кандидаты: SuperStereo demo — AAC 96 kHz/16-bit, Klasu Pro не резолвится, Mother Earth закрылась в 2026.
- Длительное воспроизведение (1–2 ч) в этом прогоне не проводилось.

## Что нужно для закрытия матрицы

1. Длительный (1–2 ч) прогон Hi-Res 24/192 станции с мониторингом памяти и соединений.
2. WAV/PCM-поток.
3. 1–2-часовой прогон радио с мониторингом памяти и соединений.
