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
| Ogg-FLAC | 16-bit / 44.1 kHz | Radio Paradise (Main/Chill/Rock/Eclectic), Naim Radio/Jazz/Classical | `application/ogg` | `http-get:*:application/ogg:*` | **PASS** | Radio Paradise и Naim Jazz: PLAYING, позиция растёт; остальные проверены ffprobe |
| FLAC (native) | 16/44.1 | Yandex Music (flac-mp4) | `audio/mp4` | `http-get:*:audio/mpeg:*` | PASS (FLAC играл) | Yandex отдаёт FLAC в MP4 |
| FLAC (native) | 24/48 | — | — | — | NOT TESTED | Нет проверенной станции |
| FLAC (native) | 24/96 | — | — | — | BLOCKED | SuperStereo demo — AAC 96 kHz/16-bit (не FLAC); Klasu Pro (`iradio.fi`) не резолвится/таймаутится из сети моста |
| FLAC (native) | 24/192 | — | — | — | BLOCKED | Mother Earth: хост резолвится (`178.16.177.104`), соединения не проходят из сети моста |
| FLAC (Ogg) | 24/44.1 | SECTOR Geny (probe) | `audio/ogg` | `http-get:*:audio/mpeg:*` (консервативно) | **PASS** | Bridge probe: flac/ogg 44100 Hz/24 bit; WiiM PLAYING, позиция растёт. Станция тестовая, в курированный каталог не добавлена (контент не vetted) |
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

Текущее правило:
- Радио Lossless: MIME из проверки потока (`application/ogg` для Radio Calico).
- Эпизоды/миксы: `audio/mpeg`.
- Yandex: консервативно `audio/mpeg`, реальный MIME в HTTP-ответе (FLAC-in-MP4 отдаётся как `audio/mp4`).

MIME не подменяется без подтверждения; перекодирование не выполняется.

## Ограничения

- WiiM не сообщает декодированный формат (`actualQuality` пустой), поэтому «WiiM Compatible»
  означает подтверждённое воспроизведение, а не подтверждённое lossless-декодирование.
- Hi-Res 24/96 и 24/192: достижимого FLAC-потока не нашлось. SuperStereo demo —
  AAC 96 kHz/16-bit (проверено ffprobe), не lossless. Klasu Pro (`iradio.fi`) и
  Mother Earth (`motherearth.streamserver24.com` → `178.16.177.104`) из сети моста
  не отвечают (DNS/таймауты соединений). Проверка BLOCKED.
- Длительное воспроизведение (1–2 ч) не проводилось в этом прогоне.

## Что нужно для закрытия матрицы

1. Достижимая из сети моста Hi-Res станция 24/96 или 24/192 во FLAC (24/44.1 уже PASS).
2. WAV/PCM-поток.
3. 1–2-часовой прогон радио с мониторингом памяти и соединений.
