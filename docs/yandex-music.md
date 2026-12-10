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
│   └── Made for You (Плейлист дня, Премьера, ...)
└── Search: <query>
```

Названия контейнеров локализуются через `WMB_LANGUAGE` (`en`/`ru`).

## Форматы и качество

- FLAC через подписанный `get-file-info` (`quality=lossless`), если сервис его отдаёт.
- Иначе лучший MP3/AAC (`get_download_info`), обычно MP3 320, иногда 192.
- Без перекодирования: что отдал сервис, то и уходит на WiiM.
- Подробнее: `docs/audio-quality.md`.

## Ограничения

- API неофициальный: может меняться, не обещаем бессрочную совместимость.
- Не все треки доступны lossless.
- Лайки/дизлайки меняются только через admin API (`/admin/yandex/like|unlike`), не из DLNA UI.
- Матрица функций: `docs/development/YANDEX-FEATURE-MATRIX.md`.
