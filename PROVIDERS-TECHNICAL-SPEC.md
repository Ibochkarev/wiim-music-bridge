# Providers Technical Spec

Дата: 2026-12-10
Статус: черновик, требует подтверждения владельца до реализации.
Основание: `PROVIDERS-AUDIT.md`, `PROMODJ-RESEARCH.md`, `RADIO-RECORD-RESEARCH.md`, `LOSSLESS-RADIO-RESEARCH.md`.

## 1. Цели и не-цели

Цели: три провайдера (PromoDJ, Radio Record, Lossless Radio) через существующую инфраструктуру,
общий streaming backend, общий Web Player, DLNA-каталоги.

Не-цели: три отдельных плеера, новая БД, микросервисы, обход авторизации/подписки,
транскодирование по умолчанию, изменение существующего Yandex-провайдера.

## 2. Модели контента

```text
Track (конечный ресурс)      duration, seek, range, resume
RadioStation (бесконечный)   без duration/seek/progress, reconnect, ICY
LosslessStation              RadioStation + codec/container/sampleRate/bitDepth/
                             bitrate/channels/qualityStatus/wiimStatus
Podcast                      id, title, author, cover, description, rss
Episode (Track-подобный)     duration, seek, range, resume
```

Поле `kind`: `track | radio | podcast | episode | lossless-station`.

## 3. Provider Interface

Существующий `ProviderCatalog` расширяется минимально:

```text
ProviderCatalog
  ├── id                    "yandex" | "promodj" | "radiorecord" | "lossless-radio"
  ├── enabled
  ├── rootContainer()       DIDL-контейнер провайдера в корне DLNA
  ├── metadata(objectId)    BrowseMetadata
  ├── browse(objectId, startingIndex, requestedCount)
  └── search(query, options)  опционально
```

ContentDirectory получает **реестр** каталогов (`registerCatalog()`), а не один `yandexCatalog`.
Корень DLNA содержит контейнеры всех включённых провайдеров. Существующий Yandex-каталог
регистрируется как есть.

Stream resolution остаётся через `MusicProvider.resolve(trackId)`.

## 4. Streaming backend: radio-режим

- Новый маршрут `/stream/<provider>/<id>`: URL ресурса берётся из серверного каталога
  провайдера (клиент не передаёт URL).
- Для `radio`: не предполагать Content-Length, не требовать Range, длинный idle-timeout,
  ICY passthrough без изменения аудиоданных, reconnect upstream при обрыве,
  abort при отключении рендерера.
- Для конечных `track`/`episode`: текущее поведение (Range/206/416, Content-Length).
- Существующий `/yandex/stream/<trackId>` сохраняется.

## 5. DLNA-структура

```text
WiiM Music Bridge
├── Yandex Music (существующий)
├── PromoDJ
│   ├── Top 100
│   ├── Archive (если доступен)
│   └── Mixes
├── Radio Record
│   ├── Radio Stations
│   ├── Podcasts
│   │   └── <Podcast> / <Episode>
│   └── Playlists (только если API/условия позволяют)
└── Lossless Radio
    ├── Hi-Res 24/192 · 24/96 · 24/48
    ├── CD Quality 16/44.1
    ├── Jazz · Classical · Electronic/Ambient · Rock/Pop
    └── My Favorites
```

Публикуются только реально доступные разделы. Радио-элементы DIDL без `duration`; конечные
эпизоды/миксы с `duration` и `protocolInfo` по фактическому MIME.

## 6. Web API

```text
GET  /api/providers                          список и статусы
GET  /api/promodj/top100?offset&limit
GET  /api/promodj/mix/:id
GET  /api/radiorecord/stations?category
GET  /api/radiorecord/podcasts
GET  /api/radiorecord/podcast/:id/episodes
GET  /api/lossless/stations?category
GET  /api/lossless/stations/:id
POST /api/lossless/stations                 { url, name, genre, ... }
PATCH /api/lossless/stations/:id
DELETE /api/lossless/stations/:id
POST /api/lossless/stations/:id/validate
POST /api/lossless/stations/:id/favorite
GET  /api/lossless/summary                  максимум подтверждённого качества
```

Существующие `/api/music/*`, `/api/playback/*`, `/api/devices/*`, `/api/events` сохраняются.

## 7. Web UI

- `/promodj` — Top 100 / архив / карточки миксов.
- `/radiorecord` — карточки станций (официальные изображения), категории, подкасты и эпизоды.
- `/lossless` — сводка качества, категории по разрешению и жанрам, избранное, карточки станций.
- `/lossless/stations/:id` — технические детали, проверка, статусы.
- Форма добавления/редактирования пользовательской станции.
- Общий мини-плеер; без браузерного аудио.
- Все строки через i18n (en/ru), существующая дизайн-система.

## 8. Хранение

- `WMB_DATA_DIR` (новый, default `./data`): `lossless-stations.json`, `lossless-favorites.json`.
- `.cache` остаётся для runtime (UUID, queue, search query).
- Каталоги PromoDJ/Radio Record не хранить целиком; кэш на несколько минут.
- Запись — атомарная (временный файл + rename), версия схемы в JSON.

## 9. Безопасность

- SSRF-валидация пользовательских URL (см. `LOSSLESS-RADIO-RESEARCH.md` §6).
- URL станций хранятся на сервере; renderer получает только `/stream/<provider>/<id>`.
- Credentials потока (если появятся) не передаются во frontend/DLNA; хранить в data-каталоге с правами 600.
- Не логировать URL с токенами.
- Rate limit на добавление/проверку станций.
- Существующие Basic auth, CSRF, allowlist, CSP сохраняются.

## 10. Ошибки и reconnect

Единый формат: `{ ok: false, error: { code, message } }` с кодами:
`source_unavailable`, `unsupported_format`, `ssrf_blocked`, `invalid_url`, `provider_error`,
`timeout`, `not_authorized`, `premium_required`.

Reconnect радио: повторное подключение с backoff при обрыве upstream, лимит попыток,
возобновление с нового соединения (без seek). Ошибка источника не должна ронять сервер.

## 11. План тестирования

- Unit: модели, DIDL, probe magic bytes, SSRF-валидатор (private/loopback/metadata/redirect/DNS rebinding), статусы качества.
- Integration: mock HTTP radio (бесконечный поток, ICY, обрыв, reconnect), mock PromoDJ HTML, mock Radio Record API (fixtures).
- Security: SSRF-набор, path traversal, rate limit, отсутствие секретов в ответах/логах.
- Hardware (WiiM Pro): Radio Calico Ogg-FLAC 24/48, CD-quality FLAC, 24/96, 24/192 если найден, Radio Record AAC, подкаст-эпизод, PromoDJ mix.
- Regression: существующий Yandex-сценарий, WiiM Home, Web Player.

## 12. Порядок реализации

1. Общая инфраструктура: registry каталогов, radio-режим, SSRF-fetcher, probe, storage, i18n-ключи.
2. Lossless Radio (данные собственные; сразу безопасность).
3. Radio Record (официальный API + каталог, AAC, подкасты).
4. PromoDJ (HTML-парсинг, MP3, signed URL).
5. QA + документация + отчёт.

## 13. Открытые вопросы к владельцу

1. Подтвердить реестр провайдеров и radio-режим.
2. Подтвердить `WMB_DATA_DIR` вместо хранения пользовательских станций в `.cache`.
3. Подтвердить порядок Lossless → Radio Record → PromoDJ.
4. Юридическая приемлемость работы с публичными страницами PromoDJ/Radio Record.
5. Подкасты Radio Record реализовать в первой версии или отложить?
