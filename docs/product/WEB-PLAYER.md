# Web Player

Статус: предложение (Phase 1). Браузер — пульт, не аудиорелей.

## 1. Принципы

- Аудио идёт только `Provider → Bridge → WiiM Pro`. В браузере нет `<audio>`/Web Audio.
- UI показывает только фактически полученные данные WiiM/сервера.
- Команда ≠ результат: после каждой команды состояние перечитывается у устройства.
- Если WiiM недоступен, UI показывает `Offline`, а не «играет».

## 2. Состояния

```text
device:   UNKNOWN | OFFLINE | ONLINE
transport: NO_MEDIA_INFORMATION | STOPPED | PLAYING | PAUSED_PLAYBACK | TRANSITIONING
queue:    EMPTY | READY
```

Отображаемые подписи:
- `Playing` — только когда WiiM вернул `PLAYING` и `TrackURI` указывает на наш поток.
- `Paused`, `Stopped`.
- `Unknown` / `Offline` при недоступности.
- «Команда отправлена» — кратковременный inline-индикатор, не заменяет состояние.

## 3. Экраны

### Mini player (нижняя панель)
- Обложка, title, artist.
- Play/Pause, Previous/Next.
- Прогресс (позиция/длительность) + клик на Now Playing.
- Доступен на всех страницах, кроме Settings (опционально).
- Если устройство offline: кнопки disabled + бейдж `WiiM offline`.

### Now Playing
- Крупная обложка, title, artist, album.
- Play/Pause/Stop, Previous/Next.
- Seek (диапазон, подтверждение после ответа WiiM).
- Длительность, позиция.
- Like/Unlike (по данным провайдера).
- Информация о качестве потока: `Lossless Reported` / `Lossy 320` / `Lossy 192` / `Unknown`
  и источник (codec API). Sample rate/bit depth не показываются, если не подтверждены
  инструментально.
- Источник: `Yandex Music`.

### Queue
- Список элементов: обложка, title, artist, duration.
- Текущий элемент выделен (сопоставление по trackId/TrackURI, если возможно).
- Действия: play now, remove, move up/down, clear (с подтверждением).
- Добавление: из Music/Search (Play Now / Add to Queue).
- Явная пометка: «Очередь WiiM Music Bridge» и отдельно «Сейчас на WiiM».
- Если WiiM Home изменил воспроизведение, очередь сервера не переписывается автоматически.

### Device
- Список обнаруженных WiiM (SSDP) + ручное добавление по IP.
- Выбранное устройство, доступность, friendly name, модель.
- Volume/mute (если согласовано для v1).
- Кнопка «Проверить связь» (GetTransportInfo).

## 4. Команды и семантика

| Команда | Backend | Подтверждение в UI |
|---|---|---|
| Play track | queue → SetAVTransportURI + Play | дождаться `PLAYING` и совпадения TrackURI |
| Pause | AVTransport Pause | `PAUSED_PLAYBACK` |
| Resume | AVTransport Play | `PLAYING` |
| Stop | AVTransport Stop | `STOPPED` |
| Next | очередь: следующий элемент → SetAVTransportURI + Play | новое состояние |
| Previous | предыдущий элемент (или позиция 0 при длинном текущем) | новое состояние |
| Seek | AVTransport Seek REL_TIME | позиция из GetPositionInfo |
| Volume | RenderingControl SetVolume | повторный GetVolume |

Ошибки команд: toast + состояние не подменяется оптимистично.

## 5. Синхронизация с WiiM Home

- Web UI и WiiM Home управляют одним renderer.
- Web UI обновляет состояние polling'ом (SSE от сервера), поэтому видит изменения из WiiM Home
  с задержкой до интервала polling.
- Серверная очередь не синхронизируется с внутренней очередью WiiM (ограничение
  документируется, не имитируется). При Next из WiiM Home сервер может не знать следующий трек.
- Если пользователь запустил что-то из WiiM Home, Web UI покажет текущий трек WiiM, а очередь
  сервера останется своей.

## 6. Ошибки и offline

- Ошибка API: последние данные остаются с пометкой `stale`, время обновления, кнопка Retry.
- Offline: бейдж, disabled-команды, автоповтор с backoff.
- Пустой поиск/очередь: empty state с подсказкой действия.
- Долгий запрос: skeleton, но не бесконечный spinner (timeout 10 с).

## 7. Качество аудио

- `Source reported` (API) и `Stream observed` (HTTP/ffprobe) показываются раздельно.
- `Renderer reported` показывается как `Unavailable` (WiiM не отдаёт `actualQuality`).
- `Lossless Verified` запрещён без инструментального подтверждения.

## 8. Мультиязычность

- Языки v1: English (fallback) и Русский.
- Определение: сохранённый выбор → язык браузера → English.
- Переключение в Settings; выбор сохраняется.
- Переводятся все строки UI (навигация, состояния, кнопки, уведомления, ошибки по коду).
- Не переводятся: названия треков/альбомов/исполнителей, trackId, URI, коды ошибок.
- Даты, время и числа форматируются через `Intl` с текущей локалью.
- Названия контейнеров в WiiM Home управляются отдельно (`WMB_LANGUAGE`).

## 9. Acceptance criteria

- Web UI открывается на desktop/tablet/mobile в light/dark/system.
- Переключение языка en/ru работает и сохраняется.
- Поиск и каталог работают; Play Now и Add to Queue работают.
- Play/Pause/Next/Previous/Seek подтверждаются реальным WiiM Pro.
- Состояние WiiM Home и Web UI согласуется настолько, насколько позволяет polling.
- Отключение WiiM не ломает сервер и DLNA-сценарий.
- Никаких выдуманных данных и браузерного аудио.
