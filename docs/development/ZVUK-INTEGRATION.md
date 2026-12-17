# Zvuk Integration Plan

План добавления Zvuk (Звук) как музыкального провайдера в WiiM Music Bridge.
Решения по открытым вопросам зафиксированы в §1.

## 1. Зафиксированные решения

| Вопрос | Решение |
| --- | --- |
| Качество | FLAC, если сервис его отдаёт; иначе лучший MP3 (320 → 128). Пользователь не должен получать ошибку из-за отсутствия FLAC |
| Авторизация | Только токен в `.env` (`ZVUK_TOKEN`), без серверного браузерного логина. Инструкция — §2 |
| Волна | И в DLNA-дереве (`zvuk:wave`), и в Web UI |
| Лайки | Двусторонняя синхронизация: чтение коллекции из Звука + мутации `addItem`/`removeItem` из Web UI |
| Профили | Один аккаунт Звука, как и один аккаунт Яндекса |

## 2. Получение токена

Токен Звука — это значение cookie `auth` домена `zvuk.com`; тот же токен уходит
в заголовке `X-Auth-Token`.

1. Откройте <https://zvuk.com> в настольном браузере и войдите в аккаунт.
2. Нажмите F12 → вкладка **Application** (Chrome/Edge) или **Storage** (Firefox) →
   **Cookies** → `https://zvuk.com`.
3. Найдите cookie с именем `auth` и скопируйте её значение целиком.
   Альтернатива: вкладка **Network**, любой запрос к `zvuk.com`, заголовок
   `X-Auth-Token` — значение то же.
4. Добавьте в `.env`:
   ```bash
   ZVUK_TOKEN=вставьте_значение
   ZVUK_QUALITY=lossless   # lossless (FLAC→MP3 320), high (MP3 320), normal (MP3 128)
   chmod 600 .env
   ```
5. Проверка:
   ```bash
   curl -s -X POST https://zvuk.com/api/v1/graphql \
     -H "X-Auth-Token: $ZVUK_TOKEN" -H "Content-Type: application/json" \
     -d '{"query":"query{collection{tracks{id}}}"}'
   ```
   Ожидается JSON с `data.collection`. Эндпоинт `/api/v2/tiny/profile` для проверки
   не подходит: он отвечает редиректом на самого себя.

Токен живёт, пока жива сессия в браузере. При `401/403` в логах нужно заново
скопировать cookie и перезапустить сервис. Полные треки требуют подписки
Звука; без неё часть треков может быть недоступна или отдаваться фрагментами.

## 3. Протокол API (знание, не код)

Consumers и endpoint'ы собраны по поведению API; код YaGo (GPL-3.0) не
переносится, проект остаётся Apache-2.0.

| Область | Запрос |
| --- | --- |
| База | `https://zvuk.com`, GraphQL `POST /api/v1/graphql` `{query, variables}` |
| Заголовки | `X-Auth-Token`, `Accept: application/json`, `Origin: https://zvuk.com`, `Referer: https://zvuk.com/`, браузерный `User-Agent` |
| Профиль | `GET /api/v2/tiny/profile` (fallback `/api/tiny/profile`) |
| Треки | `getTracks(ids){ id title duration artists{id title} release{id title} }` |
| Поиск | `search(query){ tracks/artists/releases/playlists(limit, cursor){ page{next cursor} items{...} } }` |
| Коллекция | `collection{ tracks(orderBy:dateAdded, orderDirection:desc){id} playlists{id} }` |
| Плейлисты | `getPlaylists(ids){ id title userId }`, `playlistTracks(id, limit, offset)` |
| Альбом/артист | `getReleases(ids){ tracks{...} }`, `getArtists(ids){ popularTracks(offset, limit) }` |
| История | `listeningHistory(limit, offset){ lastListeningDttm mediaContent{... on Track{id}} }` |
| Подсказки | `quickSearch(query, limit){ content{... on Track{title} ...} }` |
| Стрим | `mediaContents(ids){ ... on Track{ stream{ high mid flac } } }`; fallback `GET /api/tiny/track/stream` — заблокирован антиботом (418), не используем |
| Лайк | `mutation { collection { addItem(id, type) } }`, снятие — `removeItem` |
| Дизлайк/блок | `hidden_collection { addItem/removeItem }` |
| Волна | `personalWaveContent(first:5, waveSrc:"AMAZME", options:{mood:"energy:..,fun:..", popular, vocal, language, genre:[{name,type}]}, contentInput:{trackId, trackDuration, playDuration, isSkipped})` |
| Радио | `recommenderRadio(onEntity:{id,type:TRACK\|ARTIST\|RELEASE\|PLAYLIST}, first, cursor){ cursor tracks{...} }` |

Ответы ограничиваем 2 МиБ, проверяем на валидный JSON. `418` = антибот-блок,
`401/403` = токен/подписка, остальное — ошибка провайдера.

## 4. Архитектура в этом репозитории

Нативный Node-провайдер, без Python-адаптера (как Radio Record и PromoDJ):

```text
ContentDirectory / SPA
        |
zvukCatalog (src/catalog/zvuk.mjs)
        |
zvukClient (src/providers/zvuk/client.mjs)
        |
https://zvuk.com  ->  CDN стрима (прокси Range/HEAD)
```

Object ID:

```text
zvuk:root
zvuk:collection
zvuk:liked
zvuk:playlists
zvuk:history
zvuk:discovery
zvuk:wave
zvuk:genres
zvuk:genre:<name>
zvuk:radio:<TYPE>:<id>
zvuk:album:<id>
zvuk:artist:<id>
zvuk:playlist:<id>
zvuk:search
zvuk:track:<id>      (DIDL item: ztrack:<id>)
```

Поток: `${baseUrl}/zvuk/stream/<id>`; `protocolInfo` консервативный
`http-get:*:audio/mpeg:*`, реальный кодек в `Content-Type` (как у Яндекса).

### Новые файлы

- `src/providers/zvuk/client.mjs` — GraphQL/REST, кэши (списки 60 с, resolve 5 мин),
  single-flight resolve с `holders/release`, ретраи, `stats()`, `shutdown()`.
- `src/providers/zvuk/queries.mjs` — GraphQL-документы константами.
- `src/providers/zvuk/genres.mjs` — seed-таблица жанров волны.
- `src/catalog/zvuk.mjs` — `ProviderCatalog` (`metadata`, `browse`, `searchTracks`, `searchByType`).
- `src/streaming/zvuk-proxy.mjs` — прокси Range/HEAD, abort, refresh URL на 401/403, метрики.
- `docs/zvuk.md` — пользовательская документация провайдера.
- `tests/fixtures/zvuk-fake-server.mjs`, `tests/unit/zvuk-client.test.mjs`,
  `tests/unit/zvuk-catalog.test.mjs`, `tests/unit/zvuk-api.test.mjs`,
  `tests/integration/zvuk-stream.test.mjs`, `tests/integration/zvuk-provider.test.mjs`.

### Изменяемые файлы

- `src/config/config.mjs` — `ZVUK_TOKEN`, `ZVUK_QUALITY`, `zvukEnabled`.
- `src/main.mjs` — клиент, каталог, `registry.registerCatalog('zvuk', ...)`,
  резолвер радио, подключение к API/admin.
- `src/http-server.mjs` — маршрут `/zvuk/stream/` и `isPublicPath`.
- `src/streaming/upstream.mjs` — CDN-домены Звука в allowlist (точный список из M0).
- `src/dlna/didl.mjs` — `zvukTrackToDidl`.
- `src/api/router.mjs` и `src/api/enums.mjs` — `/api/zvuk/*`, `ProviderId.ZVUK`.
- `frontend/` — вкладки Zvuk, карточка провайдера, лайки, волна, i18n.
- `.env.example`, `docs/configuration.md`, `docs/development/PROVIDERS.md`,
  `README.md`, `README.ru.md`, `package.json`.

## 5. Этапы

### M0. Spike (0.5–1 день)

1. С токеном выполнить GraphQL `getTracks` и `mediaContents`.
2. Скачать Range-запросом `stream.high` и `stream.flac`, проверить `Content-Type`, `Accept-Ranges`.
3. Проверить, отвечает ли API на Node `fetch` (undici) или отдаёт `418`/челлендж ServicePipe.
4. Зафиксировать CDN-домены стрима для allowlist.
5. Проверить, что FLAC — прямой файл, а не зашифрованный контейнер.

Выход: заметка с реальными ответами и решением по TLS-отпечатку.
Fallback при блокировке (по возрастанию сложности): браузерная cookie-сессия,
sidecar `curl-impersonate`, Go-хелпер на `tls-client`. Решение по факту.

### M0. Результаты проверки (токен из `.env`)

Проверено скриптом `scripts/zvuk_spike.mjs`:

- **Токен рабочий.** GraphQL отвечает на обычный Node `fetch` (undici), без TLS-имперсонации:
  поиск возвращает треки, коллекция — 16 любимых треков.
- **CDN стрима:** `cdn-progressive.zvuk.com`, `cdn68.zvuk.com`, `cdn67.zvuk.com`.
  Для allowlist достаточно `*.zvuk.com`.
- **Range/HEAD/seek работают:** `206` с корректным `Content-Range`, произвольный offset,
  `Accept-Ranges: bytes` на HEAD. MP3: `audio/mpeg`.
- **FLAC отдаётся как FLAC-in-MP4**, `Content-Type: audio/mp4`
  (`ftyp isom/mp41`, `stsd → fLaC`, `dfLa`), а не как raw `.flac`.
  Совместимость WiiM с FLAC-in-MP4 нужно проверить на железе; фолбэк MP3 320 обязателен.
- `/api/tiny/track/stream` отдаёт `418` (антибот) — не используем.
- `/api/v2/tiny/profile` отвечает `307` на самого себя (цикл) — идентичность берём из
  GraphQL `collection`, профиль не нужен.

Итог: TLS-имперсонация не требуется, главный оставшийся риск — декодирование FLAC-in-MP4 на WiiM.

### M1. Каталог + MP3 (2–3 дня)

- `client.mjs`: `search`, `liked`, `playlists`, `playlist`, `album`, `artist`,
  `history`, `resolve`, `invalidate`, `stats`, `shutdown`.
- `catalog/zvuk.mjs`: коллекция, плейлисты, история, поиск, альбом/артист/плейлист.
- Прокси `/zvuk/stream/`.
- Критерий: трек играет в WiiM Home, seek/next/prev работают, токен не логируется.

### M2. Lossless (1 день)

- `ZVUK_QUALITY=lossless`: сначала `stream.flac`, иначе MP3 320, иначе MP3 128.
- `Content-Type: audio/flac`, проброс `Content-Length`/`Content-Range`.
- Критерий: FLAC играет и перематывается на реальном WiiM Pro; отсутствие FLAC не ломает очередь.

### M3. Web UI: поиск, коллекция, лайки (1–2 дня)

- `/api/zvuk/search|collection|playlists|playlist/:id|album/:id|artist/:id`.
- Лайки: `addItem`/`removeItem`, инвалидация кэшей после мутации.
- Карточка провайдера в настройках: статус, имя аккаунта, качество.
- Критерий: лайк из SPA виден в приложении Звука и наоборот.

### M4. Волна и радио (2 дня)

- `personalWaveContent` с опциями и фидбеком по реальным событиям воспроизведения.
- `recommenderRadio` для трека/артиста/альбома/плейлиста, cursor в сессии.
- Разделы DLNA `zvuk:wave`, `zvuk:radio:*`, докидывание в очередь Web UI.
- Критерий: волна играет непрерывно, фидбек отправляется по факту прослушивания.

### M5. Полировка (1–2 дня)

- Жанры, метрики в Monitoring, диагностика ошибок.
- Тесты, документация, README, hardware-прогон, `npm test`, `npm run typecheck`.

Итого: 7–10 дней одним разработчиком; M0 может изменить оценку.

## 6. Риски

| Риск | Снижение |
| --- | --- |
| ServicePipe блокирует Node TLS-отпечаток (`418`) | проверено: GraphQL работает с обычным `fetch`; блокировка только на Tiny REST, который не нужен |
| Неофициальный API меняется | все запросы в `queries.mjs`, фикстуры, graceful degradation |
| Токен протухает | документация по повторному получению; понятная ошибка в Admin UI |
| FLAC приходит в MP4-контейнере (`audio/mp4`), WiiM может его не декодировать | фолбэк MP3 320; проверить FLAC-in-MP4 на WiiM Pro в M2, `protocolInfo` не обещает FLAC |
| Гео/подписка/DRM | пропуск недоступных треков, понятная ошибка, очередь не ломается |
| Rate limit | кэши, single-flight, 1–2 параллельных запроса, backoff на 429/5xx |
| Утечка токена/подписанного URL | только сервер, редактирование ошибок, URL не отдаются клиенту |

## 7. Тестирование

- Unit: валидация ID, маппинг страниц, DIDL, TTL-кэши, дедупликация resolve, allowlist.
- Integration: фейковый сервер Звука и CDN; стрим, HEAD, Range, 401-refresh, abort, 418,
  мусорный JSON, превышение лимита.
- Live-тесты пропускаются без `ZVUK_TOKEN`.
- Hardware: WiiM Pro — MP3, FLAC, seek, длинный плейлист, переходы.

## 8. Definition of Done

- [ ] `ZVUK_TOKEN` документирован; без токена провайдер выключен и не мешает старту.
- [ ] Каталог в WiiM Home: коллекция, плейлисты, история, поиск, альбом/артист/плейлист.
- [ ] MP3 и FLAC играют на реальном WiiM, работают Range/HEAD и seek.
- [ ] Волна и радио работают в DLNA и Web UI, фидбек корректен.
- [ ] Лайки синхронизируются в обе стороны.
- [ ] Токен и подписанные URL не попадают в логи/API/SPA.
- [ ] `npm test`, `npm run typecheck`, typecheck фронтенда зелёные.
- [ ] Документация обновлена.

## 9. Статус

- **M0 (spike):** выполнен. Токен валиден, GraphQL работает с обычным Node fetch, CDN — `*.zvuk.com`,
  Range/HEAD/seek работают, FLAC приходит как FLAC-in-MP4, Tiny REST заблокирован антиботом.
  Диагностика: `scripts/zvuk_spike.mjs`.
- **M1 (каталог + MP3):** выполнен, коммит `e41aaee`.
- **M2 (lossless):** реализовано приоритетное FLAC с фолбэком MP3. Аппаратная проверка FLAC-in-MP4
  на WiiM не выполнена — нужен реальный рендерер.
- **M3 (API + Web UI):** выполнен, коммит `4d71324`.
- **M4 (волна/радио/жанры/фидбек):** выполнен, коммит `dddf65e`.
- **M5 (полировка):** выполнен, кроме аппаратной проверки FLAC-in-MP4: метрики в Monitoring, README/EN-RU, `docs/zvuk.md`, тесты и финальная сверка.
