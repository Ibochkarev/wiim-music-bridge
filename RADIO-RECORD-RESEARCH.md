# Radio Record Research

Дата проверки: 2026-12-10
Официальный сайт: https://www.radiorecord.ru/
API-документация: https://apidoc2.radiorecord.ru/ (OpenAPI: `https://apidoc2.radiorecord.ru/openapi.yaml`)
API-сервер: `https://app-api.radiorecord.ru/api/`

## 1. Официальный API (проверено)

OpenAPI 3.0.0 «Record API», version 1.0.0, описаны теги: Auth, Profile, Stations, Podcasts, Events, Media, Favorites, Payment, Admin, Site.
Схема авторизации: `BearerAuth` (http bearer). Анонимные методы помечены как `ROLE_ANON`, пользовательские требуют токен.

| Endpoint | Метод | Назначение | Авторизация | Ответ | Доступность |
|---|---|---|---|---|---|
| `/station/` | GET | данные станции | нет | JSON `{result:{popular:[],history:[]}}` | проверено: без `id` → 422; `id=1` → 200 |
| `/podcasts/` | GET | список подкастов | нет | JSON `{result:[{id,name,description,cover_*,rss,rss_prefix,...}]}` | проверено: 10 подкастов |
| `/label/` | GET | список label | нет | JSON | по спецификации |
| `/proxy/list/` | GET | прокси для iTunes | нет | JSON | по спецификации |
| `/auth/` | POST | авторизация | нет | токен | по спецификации |
| `/profile/` | GET/POST | профиль | Bearer | JSON | по спецификации |
| `/favorites/{id}/` | POST/DELETE | избранное | Bearer | JSON | по спецификации |
| `/panel/purgeall/` | GET | сброс кеша | Bearer | JSON | по спецификации |

Особенности:
- `GET /api/station/?id=<id>` возвращает популярные треки и историю станции, а не описание станции.
- `GET /api/podcasts/` отдаёт каталог подкастов с обложками и RSS-полями.
- Схемы ответов в OpenAPI не детализированы (`200: OK`), поэтому фактическую структуру нужно снимать запросами.
- Ограничения частоты запросов в спецификации не описаны явно.

## 2. Каталог станций

- Официальный HTML сайта содержит встроенный JSON-массив станций:
  `[id, slug, "Name", …, [[catId,"CHILL"],…], pageUrl, [[streamUrl,"hls"|"aac"],…], slug, coverUrl, iconUrl, …]`.
- Официальные изображения: `https://www.radiorecord.ru/upload/stations_images/<slug>_image600_gray_outline.png` и обложки `.../upload/iblock/...`.
- Каталог динамический: не хардкодить список.
- Категории станций присутствуют в записи (`[[276,"CHILL"],[992,"Сон"]]`).

## 3. Потоки (проверено фактическими запросами)

| Станция | URL | Codec | Bitrate | MIME | Качество | Проверка |
|---|---|---|---|---|---|---|
| Record (main) | `https://radiorecord.hostingradio.ru/rr_main96.aacp` | AAC-LC (ADTS) | 96 kbps | `audio/aac` | AAC 96 | HTTP 200, `icy-metadata:1`, ffprobe 44.1 kHz stereo |
| 112 станций | `https://radiorecord.hostingradio.ru/<slug>96.aacp` | AAC | 96 | `audio/aac` | AAC 96 | каталог сайта |
| 112 станций | `https://radiorecord.hostingradio.ru/<slug>64.aacp` | AAC | 64 | `audio/aac` | AAC 64 | каталог сайта |
| 26 станций | `https://radiorecord.hostingradio.ru/<slug>32.aacp` | AAC | 32 | `audio/aac` | AAC 32 | каталог сайта |
| 117 станций | `https://hls-01-radiorecord.hostingradio.ru/record-<slug>/playlist.m3u8` | AAC (mp4a.40.2/.5/.29) | варианты 112/64/32 | HLS | HLS AAC | плейлист содержит 3 варианта |
| MP3 | — | — | — | — | — | не обнаружен |

Выводы:
- Максимальное доступное качество: **AAC ~96 kbps direct / ~112 kbps через HLS**. Lossless отсутствует.
- Для WiiM Pro использовать direct AAC (`*.aacp`), HLS не обещать без проверки.
- ICY-метаданные поддерживаются.

## 4. Подкасты

- Каталог: `GET /api/podcasts/` (id, name, description, cover_horizontal/vertical/itunes, rss, rss_prefix, talk_show, apple_categories).
- Эпизоды: через RSS-ленты подкастов (`rss`/`rss_prefix`) либо дополнительный endpoint (в OpenAPI его нет).
- Эпизод — конечный аудиоресурс: duration, seek, Range.

## 5. Юридические ограничения

- Условия использования сайта/API и права на контент нужно соблюдать.
- Не обходить Premium/подписку, авторизацию и технические ограничения.
- Использовать официальные изображения в разумных пределах, с указанием источника.
- Проксирование потоков для личного использования в LAN; повторную публикацию контента не делать.
- Если условия запрещают стороннее использование API, зафиксировать как блокер.

## 6. План интеграции

1. `RadioRecordProvider` в Python-адаптере: каталог станций (из официального API/HTML), подкасты (API), эпизоды (RSS), стримы (direct AAC).
2. Streaming backend: radio-режим (бесконечный AAC-поток, ICY).
3. Web UI: карточки станций, страница подкаста, эпизоды.
4. DLNA: `Radio Record / Radio Stations / Podcasts / Playlists (если доступно)`.
5. Тесты: fixtures API, проверка MIME/кодека, reconnect, WiiM Pro.
