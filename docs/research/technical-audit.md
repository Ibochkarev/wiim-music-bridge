# Technical Audit — WiiM Music Bridge PoC

Дата аудита: 2026-12-10  
Статус: Phase 0 (preflight, без реализации продукта)

## 1. Цель

Проверить техническую реализуемость схемы:

`WiiM Home -> Home Music Share (DLNA/UPnP MediaServer) -> WiiM Music Bridge -> Yandex Music -> WiiM Pro -> playback`

Главный вопрос: можно ли использовать **WiiM Home** как основной UI (browse/search/playback), а наш сервер сделать только мостом/каталогом/стрим-прокси.

## 2. Что подтверждено фактически (локальная среда)

### 2.1. Хост разработки

- macOS Darwin arm64 (MacBook Pro M3), 36 GB (по условиям проекта).
- Node.js `v24.14.1`, npm `11.11.0`, Python `3.14.5`.
- `ffmpeg`/`ffprobe` доступны (`/opt/homebrew/bin`).
- Рабочая директория проекта пуста до начала аудита (git не инициализирован).

### 2.2. Сеть

- Mac LAN IP: `192.168.1.108` (`en0`, `192.168.1.0/24`).
- Маршрут в `192.168.1.0/24` прямой через `en0`.
- Default route уходит в `utun4` (`198.18.0.1`) — признак активного VPN/туннеля. Это риск для SSDP multicast/interface selection.
- Состояние macOS Application Firewall не подтверждено (команда требует sudo-пароль).

### 2.3. Обнаруженные устройства (SSDP M-SEARCH, фактически)

SSDP M-SEARCH на `239.255.255.250:1900` с Mac получил ответы:

| IP | Устройство | Признаки |
|---|---|---|
| 192.168.1.1 | TP-Link router | `MiniUPnPd/1.8`, `upnp:rootdevice` |
| 192.168.1.233 | Synology DSM | `Synology/DSM/192.168.1.233`, `http://192.168.1.233:5000/ssdp/desc-DSM-eth0.xml` |
| 192.168.1.183 | WiiM Pro (целевой) | `Linux`, `MediaRenderer:1`, `http://192.168.1.183:49152/description.xml` |
| 192.168.1.248 | Hisense/SmartTV | `DMR-1.50`, renderer desc на 18400 |

### 2.4. WiiM Pro (целевое устройство)

Подтверждено пользователем и по HTTP/UPnP описанию:

- IP: `192.168.1.183` (онлайн).
- Friendly name: `Медиа комната`.
- Manufacturer: `Linkplay Technology Inc.`
- Model: `WiiM Pro Receiver`.
- UPnP type: `urn:schemas-upnp-org:device:MediaRenderer:1`, `DLNA DMR-1.50`.
- UDN: `uuid:FF98F09C-2F4A-C84F-990C-96DCFF98F09C`.
- HTTP API (`getStatusEx`) отвечает JSON с полями:
  - `project=WiiM_Pro_with_gc4a`
  - `firmware=Linkplay.4.8.833748`
  - `Release=20261027`
  - `ssid=WiiM Pro-4FDA`
  - `group=0`, `wmrm_version=4.3` и др.
- `getPlayerStatusEx` / `getMetaInfo` по текущему endpoint вернули пустой ответ (не подтверждено; нужен подбор команд по актуальному API).
- Вывод: WiiM Pro — **DLNA renderer (DMR)**, подходящая цель воспроизведения. Гипотеза о совместимости с нашим **DMS** не доказана.

## 3. Источники и что из них важно

### 3.1. WiiM / LinkPlay

- WiiM Support: https://www.wiimhome.com/support (общая точка входа; конкретные FAQ статьи требуют подбора URL/поиска в браузере).
- WiiM HTTP API PDF (официальная ссылка из промпта): https://www.wiimhome.com/pdf/HTTP%20API%20for%20WiiM%20Products.pdf
  - PDF скачан (249 KB), но текст извлекается плохо (вероятно вектор/неудобная структура). Видны ссылки на `httpapi.asp` команды (`getStatusEx`, `getPlayerStatus`, `setPlayerCmd:*`, `getMetaInfo` и т.д.).
- LinkPlay HTTP API (Arylic/Linkplay docs, смежная платформа): https://developer.arylic.com/httpapi/
  - Полезно как справочник по LinkPlay-подобным endpoint’ам (`getStatusEx`, `getPlayerStatus`, `setPlayerCmd:play:<url>`, `setPlayerCmd:m3u:play:<url>`, USB/DLNA режимы).
  - Нельзя считать 100% эквивалентом WiiM Pro без проверки на устройстве.

### 3.2. Существующие проекты (GitHub) — быстрый аудит

#### A. `0xcodepunk/ya2dlna_streaming` (MIT)
Репозиторий: https://github.com/0xcodepunk/ya2dlna_streaming

Что делает:
- Берёт состояние/события с **Яндекс Станции** (WebSocket/glagol) и зеркалит текущий трек на DLNA-устройство.
- Есть API-сервис (`/stream_on`, `/shutdown`) и DLNA-stream сервер (`/set_stream`, `/live_stream.mp3`, `/stop_stream`).
- Использует FFmpeg для потока, управляет Ruark R5 через UPnP AVTransport + fsapi.

Что полезно нам:
- Практическая интеграция с Яндекс Музыкой:
  - получение direct URL через `yandex_music` (`get_download_info_async(get_direct_links=True)`);
  - попытка получить lossless через подписанный запрос к `https://api.music.yandex.net/get-file-info` (`quality=lossless`, `codecs=flac,...`, `transports=raw`), с fallback на MP3.
- Понимание edge cases (таймауты, reconnect, метаданные, радио/AAC, pacing).

Ограничения для нашей цели:
- Архитектура не совпадает: источник = «то, что играет на Станции», а не независимый каталог/поиск для WiiM Home.
- Не DLNA MediaServer (ContentDirectory/Browse/Search) — это streaming/control pipeline.
- Использует FFmpeg (и местами локальный файл/перезапуск потока) — для нашего требования «без перекодирования» нельзя брать как есть.
- Код ориентирован на Ruark R5 (жёсткая связка с контроллером устройства).

Вывод: **хороший референс по Yandex Music + streaming edge cases**, но не готовая основа под нашу архитектуру.

#### B. `chrishuangcf/wiim-mini-ui` (GPL-3.0)
Репозиторий: https://github.com/chrishuangcf/wiim-mini-ui

Что делает:
- Web control point для UPnP/DLNA renderer’ов (включая WiiM), discovery + AVTransport/RenderingControl.

Полезно:
- Референс по SSDP/UPnP control side и диагностике.

Ограничения:
- Не MediaServer, не Яндекс Музыка.
- GPL-3.0 усложняет переиспользование кода.

#### C. `music-assistant/server` (Apache-2.0)
Репозиторий: https://github.com/music-assistant/server

Что релевантно по структуре провайдеров (проверено в коде):
- `providers/yandex_music` — music provider (auth/browse/streaming/parsers), использует `yandex-music[async]`.
- `providers/dlna` — **player provider** (управление DMR), требует `async-upnp-client`, discovery `MediaRenderer:1`.
- `providers/wiim` — player provider для WiiM/LinkPlay (UPnP + HTTP API).

Полезно:
- Референс по разбору Yandex Music каталога/стриминга и по DLNA/WiiM quirks.

Ограничения:
- Тяжёлая платформа (HA ecosystem, ffmpeg/system deps), не минимальный PoC.
- Их DLNA — это управление renderer’ами, а не готовый DMS для WiiM Home browse/search.

#### D. `SupaVic DLNA` (упомянут пользователем)
- Конкретный репозиторий/лицензия/код **не подтверждены** поиском в ходе этого аудита.
- Статус: `UNCONFIRMED CANDIDATE` (нельзя опираться в планировании без точной ссылки).

### 3.3. Yandex Music API (неофициальный)

- Основная библиотека: https://github.com/MarshalX/yandex-music-api (LGPL-3.0)
- Документация: https://ym.marshal.dev/
- Токен: https://ym.marshal.dev/token/ (OAuth device flow / browser flow; хранение токена на стороне вызывающего кода).

Риски/ограничения:
- Неофициальное API, возможны изменения/ограничения.
- Нужна осторожность с токенами/логами.
- Качество/форматы/доступность lossless зависят от аккаунта/прав и должны подтверждаться фактически (Phase 5).

## 4. Предварительные выводы по гипотезе

### Что выглядит реализуемым
- Технически можно поднять собственный DMS (SSDP + ContentDirectory + HTTP media) на Mac.
- WiiM Pro как DMR в сети уже подтверждён.
- Yandex Music URL/метаданные извлекать возможно (через неофициальные API/библиотеки) — но это требует отдельной проверки на реальном треке/аккаунте.

### Что не доказано (ключевые блокеры)
- WiiM Home действительно увидит наш DMS в Home Music Share.
- WiiM Home будет использовать `Search` ContentDirectory (и в каком формате).
- WiiM Pro корректно проиграет наш поток (Range/headers/redirect/proxy) без перекодирования.
- Динамический каталог ЯМ будет удобен/обновляем в UI WiiM Home.

## 5. Решение для Phase 1/2 (предложение)

### Стек PoC (минимальный)
- Node.js 22+ (фактически есть 24) + TypeScript/JS без тяжелого фреймворка.
- Свой минимальный UPnP/DLNA слой (для контроля SSDP/headers/XML) вместо «магической» библиотеки.
- Для диагностики/скриптов — Python/ffprobe.
- Для Yandex Music на этапе 4: сначала адаптер через Python (`yandex-music`/MarshalX) или прямые HTTP вызовы; выбор после smoke-теста URL.

Почему так:
- Нужен максимальный контроль над совместимостью с WiiM (SSDP/HTTP/Range/DIDL-Lite).
- Минимум зависимостей и быстрый цикл отладки на Mac.

## 6. План экспериментов (следующие шаги)

1. **Phase 1 (Open Network Stream smoke)** — проверить проигрывание локального HTTP аудио WiiM Pro через WiiM Home.
2. **Phase 2 (Minimal DMS)** — SSDP + device desc + ContentDirectory Browse + статический каталог + реальный playback.
3. **Phase 3 (WiiM Home compatibility)** — search/browse/queue/metadata/caching.
4. **Phase 4 (Yandex Music)** — один трек -> DLNA item -> stream proxy -> WiiM Pro.
5. **Phase 5 (Audio quality)** — source reported / stream observed / renderer reported.
6. **Phase 6 (Stability)** — reconnects, URL expiry, restarts, big catalogs.

## 7. Блокеры / что нужно от пользователя

- Ручные действия в WiiM Home (iPhone): выбрать сервер/ввести URL/нажать Play.
- Подтвердить, выключен ли VPN на время SSDP/DLNA тестов.
- При необходимости разрешить входящие соединения для Node/Python в macOS firewall.
- Токен Яндекс Музыки (только для Phase 4), локально через `.env`, без передачи в чат.
