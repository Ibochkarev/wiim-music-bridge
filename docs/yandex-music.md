# Yandex Music

Провайдер Яндекс Музыки работает через Python-адаптер `scripts/yandex_adapter.py`
(библиотека [`yandex-music`](https://github.com/MarshalX/yandex-music-api)).

## Авторизация

Токен хранится в `.env` как `YANDEX_MUSIC_TOKEN` (права `600`), в логи и API не попадает.
Как получить токен: `docs/configuration.md`.

## Каталог в WiiM Home

```text
Yandex Music
├── My Collection
│   ├── Liked Tracks
│   ├── Liked Albums
│   ├── Liked Artists
│   ├── Liked Playlists
│   ├── My Playlists
│   └── Listening History
├── Discovery
│   ├── New Releases
│   ├── Chart
│   ├── My Wave
│   ├── Genres
│   └── Made for You (Плейлист дня, Премьера, ...)
└── Search: <query>
```

Названия контейнеров локализуются через `WMB_LANGUAGE` (`en`/`ru`).

## Форматы и качество

- FLAC через библиотечный `tracks_file_info` (`quality=lossless`, `transport=raw`),
  если сервис его отдаёт; ручная подпись больше не используется.
- Иначе лучший MP3/AAC (`get_download_info`), обычно MP3 320, иногда 192.
  Важно: при `quality=lossless` сервер возвращает лучший доступный вариант,
  поэтому адаптер принимает только кодеки `flac*` и иначе уходит в MP3-путь.
- `encraw` не используется: мост проксирует байты как есть и не расшифровывает.
- Аудиокниги доступны как podcast-альбомы: поиск (вкладка «Аудиокниги» в Web UI;
  DLNA Search подмешивает их к трекам), главы открываются как альбом и играют
  обычными треками (MP3 192, lossless-варианта нет).
- Без перекодирования: что отдал сервис, то и уходит на WiiM.
- «Моя волна» работает на Rotor Sessions: адаптер создаёт сессию один раз и
  продолжает её между запросами (состояние в `.cache/yandex-wave-session.json`),
  при недоступности сессий — прежняя агрегация `rotor_station_tracks`.
  Feedback (started/finished/skip) отправляется по реальным событиям
  воспроизведения, а не по факту выдачи URL.
- Подробнее: `docs/audio-quality.md`, `docs/development/YANDEX-FEATURE-MATRIX.md`.

## Ограничения

- API неофициальный: может меняться, не обещаем бессрочную совместимость.
- Не все треки доступны lossless.
- Лайки переключаются из Web UI (Music/Search/Now Playing); backend — admin-эндпоинты
  `POST /admin/yandex/like|unlike`. В DLNA UI лайков нет.
- Матрица функций: `docs/development/YANDEX-FEATURE-MATRIX.md`.
