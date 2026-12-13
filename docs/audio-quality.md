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

`Lossless Verified` как статус трека/рендерера не используется — нет инструментального
подтверждения декодирования на устройстве. Не путать с полем качества lossless-станций
(`lossless-verified`): оно означает только проверку пробы потока.

## Факты (2026-12-13)

- FLAC-треки Яндекса: ffprobe проксированного потока → `flac-mp4`, 44.1 kHz, 16-bit;
  lossless-радио: Ogg-FLAC от CD 16/44.1 до Hi-Res 24/192 (Radio Club 80).
- MP3-треки: `audio/mpeg`, 320/192 kbps по данным API.
- Воспроизведение FLAC и MP3 на WiiM Pro подтверждено; Hi-Res 24/96 и 24/192 через
  Radio Club 80 — PLAYING (уровень рендерера не раскрывается, см. выше).

Подробные таблицы: `LOSSLESS-WIIM-COMPATIBILITY.md`.
