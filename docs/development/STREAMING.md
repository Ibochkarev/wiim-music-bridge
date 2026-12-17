# Streaming

Как WiiM Music Bridge передаёт аудио на WiiM без перекодирования.

## Схема

```text
WiiM Pro --HTTP GET/HEAD + Range--> Node proxy (/yandex/stream/<trackId>)
                                        |  /zvuk/stream/<trackId>
                                        |
                                        +--> provider client: resolve(trackId)
                                        |        -> signed direct URL + codec
                                        |
                                        +--> fetch(direct URL, forwarded Range)
                                        |
                                        v
                                    Provider CDN (Yandex / Zvuk)
```

- URL трека: `http://<bridge>:8899/yandex/stream/<trackId>` или `/zvuk/stream/<trackId>`
  (без расширения; допускается `.mp3/.flac/.m4a/.aac`, для Звука также `.mp4`).
- Прокси принимает только track ID провайдера (`[A-Za-z0-9:_-]{1,64}`), не произвольный URL.
- Общее ядро — `src/streaming/provider-proxy.mjs`; тонкие обёртки маршрутов:
  `yandex-proxy.mjs`, `zvuk-proxy.mjs`. Каждый провайдер передаёт свой upstream allowlist.
- Upstream allowlist (проверяется финальный URL после redirect): для Яндекса
  `*.yandex.net`, `*.yandex.ru`, `*.yandex.com`; для Звука `*.zvuk.com`
  (реально наблюдаются `cdn-progressive.zvuk.com`, `cdn68.zvuk.com`, `cdn67.zvuk.com`).

## HTTP

- `GET`, `HEAD`; `Range` пробрасывается upstream.
- Коды/заголовки upstream (`200/206/416`, `Content-Length`, `Content-Range`, `Accept-Ranges`,
  `Content-Type`, `ETag`, `Last-Modified`) передаются клиенту.
- `ContentFeatures.DLNA.ORG: *`, `transferMode.dlna.org: Streaming`, `Server: WiiM-Music-Bridge/...`.
- Backpressure: запись ждёт `drain`.
- При отключении рендерера upstream чтение отменяется (`reader.cancel`, abort).
- Таймауты: 20 с на заголовки upstream, 30 с на чтение блока.
- Локальные файлы (`/media/...`) отдают `200/206/400/416` по `src/streaming/range.mjs`.

## Форматы

| Источник | Codec (API) | HTTP Content-Type | Примечание |
|---|---|---|---|
| FLAC в MP4 | `flac-mp4` | `audio/mp4` | ffprobe: flac, 44.1 kHz, stereo, 16-bit |
| FLAC | `flac` | `audio/flac` | |
| MP3 | `mp3` | `audio/mpeg` | 320/192 kbps |

`protocolInfo` для Yandex-треков пока `http-get:*:audio/mpeg:*`: кодек известен только
после resolve, а WiiM корректно проигрывает потоки, ориентируясь на реальные байты
(подтверждено на MP3 и FLAC). Для радио-элементов protocolInfo строится из фактического
MIME станции. Это зафиксированное компромиссное решение для треков, а не заявление
о формате.

## Подписанные URL

- Адаптер получает URL через библиотечный `tracks_file_info(quality=lossless, transport=raw)`
  (принимаются только кодеки `flac*`) или `get_download_info` для MP3/AAC; временные
  подписанные URL.
- Кэш: 5 минут на трек; параллельные запросы одного трека делят один resolve.
- При upstream `401/403` кэш инвалидируется и выполняется один повторный resolve
  (не более одного раза на запрос).
- Если рендерер отключился, resolve отменяется.

## Fallback

1. FLAC через библиотечный `tracks_file_info` (`transport=raw`, только `flac*`).
2. Лучший MP3/AAC из `get_download_info` (обычно MP3 320).
3. Если трек недоступен — ошибка провайдера; DLNA-сервер продолжает работать.

## Радио-потоки (lossless / radiorecord / promodj)

Отдельный путь `src/streaming/radio-proxy.mjs` (`/stream/<provider>/<id>`):
upstream-ридер с реконнектами (максимум 4, задержка 500 мс × попытка, idle-таймаут
60 с) пишет в джиттер-буфер (`ChunkBuffer`), писатель держит впереди рендерера
~2.5 с аудио (clamp 256 КБ–2 МБ по оценочной скорости потока; при `Range` буфер
отключён). Просадки и короткие обрывы upstream поглощает буфер, а не устройство;
конечные ресурсы (подкасты, миксы) при реконнекте не переигрываются с начала.
Байты не перекодируются, ICY-метаданные не запрашиваются.

## Ограничения

- Качество на рендерере инструментально не подтверждается: WiiM не отдаёт
  `actualQuality`, HTTP API на порту 80 закрыт.
- Истечение URL проверено логикой и unit-тестами, но не воспроизведено на устройстве.
- Транскодирование не выполняется ни в одном режиме.
