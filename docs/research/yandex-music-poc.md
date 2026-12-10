# Phase 4 — Yandex Music Integration PoC

Статус: **в работе** (browse/play/search через DLNA подтверждены на WiiM Pro; lossless-путь проверен локально, на WiiM Pro ещё не подтверждён)

Дата: 2026-12-10

## Цель
Подключить Yandex Music как provider adapter и воспроизвести треки через DLNA bridge на WiiM Pro.

## Реализация

- `scripts/yandex_adapter.py` (Python, `yandex-music`) — CLI-адаптер:
  - `search <query>` — поиск треков;
  - `liked --limit N` — любимые треки;
  - `resolve <trackId>` — прямая ссылка на поток.
- `src/` (модули DLNA/stream/catalog; после Stage 1 монолит `src/dlna-server.mjs` разделён):
  - контейнер `Yandex Music` в корне DMS (`yandex:root`);
  - папки `Liked Tracks` (`yandex:liked`) и `Search: <query>` (`yandex:search`);
  - SOAP `Search` пробует вернуть треки ЯМ, если в criteria есть строка в кавычках;
  - stream-proxy `/yandex/stream/{trackId}` — passthrough без перекодирования, `GET/HEAD/Range`;
  - диагностика: `/admin/yandex/search?q=...`, `/admin/yandex/resolve?id=...`;
  - очередь вызовов адаптера + дедупликация одновременных resolve + retry;
  - отмена resolve, если рендерер уже отключился (skip/stop).
- Токен: только локально в `.env` (`YANDEX_MUSIC_TOKEN`), в логи не выводится.

## Lossless

`get_download_info()` отдаёт только lossy (MP3/AAC). FLAC берётся отдельно:
подписанный запрос к `https://api.music.yandex.net/get-file-info`
(`quality=lossless`, `codecs=flac,...`, `transports=raw`, HMAC-SHA256 `sign`).

- Если FLAC есть: codec `flac-mp4` (FLAC в MP4-контейнере), отдаётся с `Content-Type: audio/mp4`.
- Если FLAC нет: Яндекс возвращает AAC/MP3 даже на lossless-запрос → fallback на лучший MP3 (обычно 320, иногда 192).

## Подтверждено фактически

Локально (Mac, curl/ffprobe):
- `Browse` `yandex:root` / `yandex:liked` / `yandex:search` возвращает DIDL-Lite.
- `HEAD/GET Range` на `/yandex/stream/{id}` → `206`, корректный `Content-Range`.
- FLAC-трек (158480148): `codec=flac-mp4`, проксированный поток по ffprobe — `flac`, 44100 Hz, stereo, 16-bit, ~1005 kbps.
- MP3-трек (35505245): `codec=mp3 320 kbps`, `Content-Type: audio/mpeg`.

На WiiM Pro (подтверждено пользователем):
- поиск `Miyagi` загрузился, трек воспроизвёлся;
- после обновления: Liked Tracks загружаются (была ошибка формирования `id:album` — исправлено);
- переключение треков: устранены таймауты (параллельные resolve душили API Яндекса → очередь+дедуп+retry).

## Не подтверждено
- Инструментальная проверка декодированного формата на WiiM Pro (`actualQuality` пустой).
- Как WiiM Pro реагирует на `Content-Type: audio/mp4` при DIDL `protocolInfo` `audio/mpeg` (воспроизведение FLAC на слух подтверждено пользователем).
- Многочасовые прогоны, большие каталоги, истечение URL.

## Ограничения / риски
- Неофициальное API: URL подписанные и временные (кэш 5 минут).
- Треки без FLAC объективно будут lossy.
- `protocolInfo` в DIDL пока консервативный `http-get:*:audio/mpeg:*` (кодек узнаётся только при resolve).
- Качество на рендерере не измерено (Phase 5).
