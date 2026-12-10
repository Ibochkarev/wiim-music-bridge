# Lossless / WiiM Compatibility Matrix

Дата: 2026-12-10
Устройство: WiiM Pro (`192.168.1.183`, «Медиа комната»), bridge на macOS.
Метод: реальное воспроизведение через `http://<bridge>:8899/stream/...` с проверкой
AVTransport (`GetTransportInfo`, `GetPositionInfo`), плюс анализ потока (curl/ffprobe)
на стороне сервера.

Статусы: PASS (воспроизведение подтверждено) · PARTIAL · NOT TESTED · BLOCKED.

## Матрица

| Формат | Разрешение / битность | Источник проверки | MIME | protocolInfo (DIDL) | WiiM Pro | Примечание |
|---|---|---|---|---|---|---|
| Ogg-FLAC | 24-bit / 48 kHz | Radio Calico | `application/ogg` | `http-get:*:application/ogg:*` | **PASS** | PLAYING, позиция растёт, duration 0 |
| FLAC (native) | 16/44.1 | Yandex Music (flac-mp4) | `audio/mp4` | `http-get:*:audio/mpeg:*` | PASS (FLAC играл) | Yandex отдаёт FLAC в MP4 |
| FLAC (native) | 24/48 | — | — | — | NOT TESTED | Нет проверенной станции |
| FLAC (native) | 24/96 | — | — | — | NOT TESTED | Hi-Res станция не найдена/недоступна |
| FLAC (native) | 24/192 | — | — | — | NOT TESTED | Hi-Res станция не найдена/недоступна |
| CD Quality | 16/44.1 | — | — | — | NOT TESTED | Нужна проверенная станция |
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

Текущее правило:
- Радио Lossless: MIME из проверки потока (`application/ogg` для Radio Calico).
- Эпизоды/миксы: `audio/mpeg`.
- Yandex: консервативно `audio/mpeg`, реальный MIME в HTTP-ответе (FLAC-in-MP4 отдаётся как `audio/mp4`).

MIME не подменяется без подтверждения; перекодирование не выполняется.

## Ограничения

- WiiM не сообщает декодированный формат (`actualQuality` пустой), поэтому «WiiM Compatible»
  означает подтверждённое воспроизведение, а не подтверждённое lossless-декодирование.
- Hi-Res 24/96 и 24/192: кандидаты (SuperStereo, Mother Earth) недоступны из текущей сети
  (DNS не отвечает), проверка BLOCKED.
- Длительное воспроизведение (1–2 ч) не проводилось в этом прогоне.

## Что нужно для закрытия матрицы

1. Проверенная Hi-Res станция 24/96 и 24/192 (после восстановления DNS).
2. CD-quality 16/44.1 и WAV-поток.
3. 1–2-часовой прогон радио с мониторингом памяти и соединений.
