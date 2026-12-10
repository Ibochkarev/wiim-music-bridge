# Phase 5 — Audio Quality Test

Статус: **в работе** (источник и поток проверены, рендерер кодек не сообщает)

## Методика
Для каждого трека фиксировать три уровня:
1. **Source reported** (Yandex API metadata/codec/bitrate/quality)
2. **Stream observed** (HTTP headers, ffprobe, размер/байты, отсутствие транскодирования)
3. **Renderer reported** (WiiM/LinkPlay status API, если доступно)

## Факты (2026-12-10)

| Track | Source reported | Stream observed | Renderer reported | Итоговый статус |
|---|---|---|---|---|
| 158480148 | `flac-mp4`, lossless URL | `audio/mp4`, 206; ffprobe: flac, 44100 Hz, stereo, 16-bit, ~1005 kbps; полная загрузка = Content-Length | `actualQuality` пустой | **Lossless Reported** |
| 84816285 | `flac-mp4`, lossless URL | `audio/mp4`, 206; ffprobe: flac, 44100 Hz, stereo, 16-bit | `actualQuality` пустой | **Lossless Reported** |
| 35505245 | `mp3`, 320 kbps | `audio/mpeg`, 206 | не проверено | Lossy (у трека нет FLAC) |
| 71853643 | `mp3`, 192 kbps | `audio/mpeg` | не проверено | Lossy |

Важно: наличие FLAC индивидуально для трека. Если Яндекс не отдаёт FLAC, будет MP3 320/192.

## Renderer reported
WiiM Pro через UPnP AVTransport отдаёт текущий URI/метаданные (`ytrack:...`, `dc:title`, `upnp:artist`) и состояние (`PAUSED_PLAYBACK`/`PLAYING`), но поле `song:actualQuality` пустое, а HTTP API WiiM на порту 80 закрыт (`connection refused`). Инструментально подтвердить декодированный формат на рендерере сейчас нельзя.

## Стабильность потоков (проверено)
- 8 разных треков подряд через прокси: **8/8 → 206**, 2–4.6 с на трек.
- Полная загрузка FLAC-трека: 17 244 810 байт = `Content-Length`, ffprobe — flac 44.1 kHz/16-bit stereo.

## Что осталось
- Ручной тест: FLAC-треки действительно играют на WiiM Pro — **подтверждено пользователем** (звук есть). Инструментально декодированный формат на рендерере всё ещё не доказан (`actualQuality` пустой).
- Если понадобится строгое доказательство качества на рендерере — искать другой путь (свой тестовый рендерер с логированием декодирования).

Допустимые статусы: `Lossless Verified`, `Lossless Reported`, `Hi-Res`, `High Quality`, `Lossy`, `Transcoded`, `Unknown`, `Unsupported`.
