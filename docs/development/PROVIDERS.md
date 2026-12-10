# Providers

Контракт музыкального провайдера и инструкция по добавлению нового адаптера.
Проект намеренно не содержит plugin-фреймворка: достаточно соблюдать контракт.

## Компоненты

```text
DLNA-ядро (Node)
   |
   v
ProviderCatalog (контракт каталога)   <-- src/providers/provider.mjs
   |
   v
ProviderClient (Node)                 <-- например src/providers/yandex/adapter-client.mjs
   |
   v   spawn, JSON stdout
Адаптер провайдера (Python)            <-- scripts/yandex_adapter.py
   |
   v
Внешний API (Yandex Music)
```

DLNA-ядро не знает деталей конкретного сервиса. Специфика провайдера живёт в клиенте и
адаптере.

## Контракт адаптера (процесс)

- Запуск: `python adapter.py <command> [args] [--limit N] [--offset N]`.
- `stdout` — **ровно один JSON-документ** и ничего больше.
- `stderr` — диагностика/трейсбеки.
- Успех: `exit code 0`.
- Ожидаемая ошибка: `exit code != 0` и, желательно, `stdout` `{"error": "..."}`.
- Таймаут, отмена и retry выполняются на стороне Node.
- Секреты (токены) и подписанные URL не выводятся в stdout/stderr.

Команды текущего Yandex-адаптера: `search`, `liked`, `resolve`, `liked-albums`, `liked-artists`,
`liked-playlists`, `playlists`, `playlist`, `album`, `artist`, `history`, `new-releases`,
`chart`, `wave`, `like`, `unlike`, `personal`.

## Контракт клиента провайдера (Node)

Определён в `src/providers/provider.mjs` (`MusicProvider`): `id`, `enabled`, `search`,
`liked`, `resolve`, `invalidate`, `stats`, `shutdown`.
`resolve` возвращает `{ promise, release }`: несколько HTTP-соединений на один трек делят
один resolve, `release` вызывается при отключении соединения.

## Контракт каталога (`ProviderCatalog`)

`enabled`, `rootTitle`, `metadata(objectId)`, `browse(objectId, startingIndex, requestedCount)`,
`searchTracks(query, parentID)`.
`browse` возвращает `{ items: string[], total: number, alreadyPaged: boolean }`, где `items` —
готовые DIDL-Lite элементы.

## Как добавить провайдер

1. Написать адаптер (отдельный процесс, JSON-контракт выше).
2. Реализовать Node-клиент (очередь, таймауты, retry, дедупликация resolve, кэш URL).
3. Реализовать каталог, который отображает модель провайдера в DIDL-Lite элементы
   и стабильные object ID (`provider:kind:id`).
4. Подключить каталог в `src/http-server.mjs` (или в будущий мультикаталоговый слой).
5. Добавить фикстуры и integration-тесты с фейковым адаптером (см.
   `tests/fixtures/fake_adapter.py` и `tests/integration/adapter-client.test.mjs`).
6. Не менять DLNA-ядро под конкретный сервис.

## Идентификаторы объектов

Стабильные, читаемые, без позиционных индексов:

```text
yandex:root
yandex:liked
yandex:album:<albumId>
yandex:artist:<artistId>
yandex:playlist:<ownerUid>:<kind>
yandex:track:<trackId>   (в DIDL item: ytrack:<trackId>)
```

## Ошибки

Единый формат на стороне Node: `Error` с человекочитаемым сообщением без секретов.
Admin UI показывает сообщение, а не stack trace.
