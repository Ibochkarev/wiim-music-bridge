# Lossless Radio Research

Дата проверки: 2026-12-10
Источники: Radio Calico (официальный сайт), Audiophile.fm (официальный сайт), публичные каталоги.

## 1. Проверенные станции

| Станция | Жанр | URL | Codec | Bit Depth | Sample Rate | MIME | WiiM |
|---|---|---|---|---|---|---|---|
| Radio Calico | Rock/Pop, ad-free | `https://stream.radio-calico.com/calico` | FLAC в Ogg | **24-bit** | **48 kHz**, stereo | `application/ogg` | NOT TESTED |
| Radio Calico (roon) | разные | `http://roon.radio-calico.com:8000/roon` | FLAC в Ogg, с метаданными | 24-bit | 48 kHz | `application/ogg` | NOT TESTED |
| Audiophile.fm | каталог | https://audiophile.fm/ | — | — | — | — | источник рекомендаций, не поток |
| Hi-Res 24/96 | разные | не подтверждены | — | — | — | — | NOT TESTED |
| Hi-Res 24/192 | разные | не подтверждены | — | — | — | — | NOT TESTED |
| CD Quality 16/44.1 | разные | не подтверждены | — | — | — | — | NOT TESTED |

Метод проверки: `curl -I` / выборочный `curl -r 0-131071` + `ffprobe -show_streams` / `file`.

Факты Radio Calico:
- `HTTP/1.1 200 OK`, `Server: nginx`, `Content-Type: application/ogg`.
- ICY-заголовки: `icy-name: Radio Calico - lossless`, `icy-genre: Rock / Pop`, `icy-description: High resolution Internet radio... 48kHz/24-bit`.
- `file`: «Ogg data, FLAC audio».
- ffprobe: `codec_name=flac`, `sample_rate=48000`, `channels=2`, `bits_per_raw_sample=24`, `format_name=ogg`.
- Выборочный запрос `Range: bytes=0-131071` вернул **206**.
- Региональные ограничения заявлены на сайте Radio Calico; доступность из production-сети нужно проверить отдельно.

## 2. Ключевая ловушка: MIME ≠ кодек

`Content-Type: application/ogg` не означает Ogg Vorbis: внутри FLAC. Аналогично `audio/flac` может отдаваться в неожиданном контейнере. Определять формат нужно по magic bytes и ffprobe, а не по MIME или расширению URL.

## 3. Audiophile.fm

- Кураторский каталог Hi-Res и CD-quality интернет-станций (официальный сайт).
- Каталог грузится динамически; данные принадлежат сайту/станциям.
- Использовать только как источник рекомендаций/поиска кандидатов, не копировать каталог и не встраивать чужие потоки без разрешения.

## 4. Что ещё нужно найти

- Несколько реальных FLAC 24/96, 24/192 и 16/44.1 станций в разных жанрах (Jazz, Classical, Electronic/Ambient, Rock/Pop).
- Проверить каждую: официальный сайт, прямой URL, региональная доступность, MIME, magic bytes, ffprobe, Range, длительное воспроизведение.
- Проверить совместимость Ogg-FLAC / FLAC / WAV с WiiM Pro фактическим воспроизведением.
- Не добавлять станцию в каталог до технической проверки.

## 5. Модель для пользовательских URL (Lossless Radio)

Технические сценарии, которые backend должен различать:
- Конечный файл (Content-Length, Range, seek).
- Бесконечный поток (нет Content-Length, reconnect, без seek).
- ICY-поток (метаданные в потоке; для WiiM проксировать аудио без искажения).
- HLS-плейлист (m3u8) — исследовать отдельно, WiiM может не поддерживать.

Определение характеристик: читать ограниченный префикс потока (таймаут, лимит байт), проверять магию:
`fLaC`, `RIFF....WAVE`, `OggS`, `ID3`/MPEG sync, ADTS sync, `ftyp` (MP4).

## 6. Безопасность (обязательно для пользовательских URL)

- Разрешены только `http`/`https`.
- DNS-резолв и проверка каждого IP: запрет loopback, private, link-local, multicast, unspecified, IPv6 ULA/link-local, cloud metadata (169.254.169.254 и т.п.).
- Повторная проверка после каждого redirect (лимит redirect).
- Привязка проверенного IP к соединению (protection от DNS rebinding).
- Таймауты и лимит объёма диагностического чтения.
- Не логировать токены/креды из URL.
- Rate limiting на проверку и изменения каталога.

## 7. Статусы качества

`Lossless Verified` (подтверждён lossless-кодек и параметры передаваемого потока) ·
`Lossless Reported` · `Lossy` · `Unknown` · `Unavailable`.
Отдельно: `WiiM Compatible` / `WiiM Unverified` / `WiiM Incompatible`.
`Lossless Verified` не гарантирует качество исходного мастеринга.
