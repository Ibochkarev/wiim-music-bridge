# Audio quality

Проект не заявляет о lossless/hi-res без фактической проверки. Качество описывается на трёх уровнях:

1. **Source reported** — что сообщил провайдер (`flac-mp4`, `mp3` 320/192, подписанный lossless URL).
2. **Stream observed** — что реально уходит по HTTP: `Content-Type`, `Content-Range`, полный размер,
   ffprobe перехваченного потока.
3. **Renderer reported** — что сообщил рендерер. WiiM Pro отдаёт текущий URI/метаданные через
   UPnP AVTransport, но `song:actualQuality` пустой, а HTTP API на порту 80 закрыт.

## Статусы

| Статус | Значение |
|---|---|
| `Lossless Reported` | источник и поток подтверждают lossless, рендерер декодирование не подтвердил |
| `Lossy 320 kbps` / `Lossy 192 kbps` | лучший доступный MP3 |
| `Unknown` | нет данных |
| `Unavailable` | трек недоступен |

`Lossless Verified` не используется, пока нет инструментального подтверждения декодирования на устройстве.

## Факты (2026-12-10)

- FLAC-треки: ffprobe проксированного потока → `flac, 44100 Hz, stereo, 16-bit`, полная загрузка
  совпадает с `Content-Length`.
- MP3-треки: `audio/mpeg`, 320/192 kbps по данным API.
- Воспроизведение FLAC и MP3 на WiiM Pro подтверждено на слух.

Подробные таблицы: `docs/research/audio-quality-test.md`.
