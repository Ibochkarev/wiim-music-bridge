# WiiM Music Bridge

Ваши музыкальные сервисы — прямо в **WiiM Home** через локальный UPnP/DLNA-мост.

WiiM Home уже умеет видеть DLNA-сервер, но не имеет встроенной интеграции со многими
сервисами. Проект поднимает небольшой локальный сервер, который представляет их как
стандартный **UPnP/DLNA MediaServer** (SSDP, ContentDirectory, ConnectionManager,
DIDL-Lite) и проксирует аудио на **WiiM**-рендерер. Откройте *Browse → Home Music Share*
в WiiM Home — и всё уже там.

> **Статус:** pre-1.0 · последний релиз **v0.9.0** · проверено на реальном WiiM Pro
> с WiiM Home. Web UI/Web Player в активной разработке.

![Сейчас играет](assets/readme/now-playing.png)

## Возможности

**DLNA-сервер и стриминг**

- UPnP/DLNA MediaServer: SSDP, ContentDirectory (Browse/Search), ConnectionManager, DIDL-Lite.
- HTTP-стриминг с `GET/HEAD/Range` и перемоткой, без перекодирования.
- FLAC (lossless), когда сервис его отдаёт; иначе MP3 fallback.
- Режим радио: бесконечные потоки, ICY-passthrough, reconnect и джиттер-буфер.

**Музыкальные сервисы** (см. таблицу ниже)

- Яндекс Музыка, Звук, Radio Record, Lossless Radio, PromoDJ и RSS-подкасты.

**Web UI + Web Player** (`/`)

- Каталог, поиск, очередь, устройства, мониторинг и настройки в одном Vue 3 SPA.
- Страница Звука: коллекция, поиск и персональная волна рядом со страницами Яндекс Музыки.
- Now Playing с обложкой, качеством, таймлайном и таймером сна.
- Полка «Продолжить слушать»: прогресс аудиокниг/альбомов и эпизодов подкастов.
- Свои RSS-ленты подкастов; поиск по эпизодам.
- Темы светлая/тёмная/системная, EN/RU, адаптив от FullHD до телефонов.

**Управление WiiM**

- SSDP discovery, ручное добавление, AVTransport и RenderingControl
  (play/pause/stop/next/previous/seek/volume/mute), состояние через SSE.

**Развёртывание**

- Node.js + Python, без базы данных; собранный фронтенд раздаёт тот же процесс.
- Опциональный HTTPS для Web UI/API (DLNA и медиа остаются на HTTP).
- Опциональная Basic-auth для admin и control API.
- macOS, Linux, ARM64; Docker (host networking на Linux); установщик одной командой.

## Поддерживаемые провайдеры

| Провайдер | Что даёт | Источник |
| --- | --- | --- |
| **Яндекс Музыка** | Поиск, избранные треки/альбомы/исполнители/плейлисты, свои плейлисты, альбомы, исполнители, история, новые релизы, чарт, персональные плейлисты, Моя волна, дерево жанров, аудиокниги (как podcast-альбомы) | неофициальное API через Python-адаптер |
| **Звук** | Поиск, избранные треки, свои плейлисты, альбомы, исполнители, история, персональная волна с жанрами, радио по сущности | неофициальное GraphQL API (токен) |
| **Radio Record** | Станции по категориям, подкасты и эпизоды | официальное API |
| **Lossless Radio** | 34 курируемые интернет-радиостанции, проверенные ffprobe от CD-качества до Hi-Res 24/192, плюс свои станции | курируемый каталог + проба ffprobe |
| **PromoDJ** | Top 100 миксов за год или месяц, через мост | официальный сайт |
| **Подкасты (RSS)** | 13 шоу из коробки (A State of Trance, «Русский час», Маруся FM, Hexagon Radio, Record Club Show и другие шоу Радио Рекорда в 320 кбит/с) плюс любые свои ленты | RSS издателей |

Настройка Звука, дерево каталога и ограничения: [`docs/zvuk.md`](docs/zvuk.md).

## Быстрый старт

### Требования

- Node.js >= 22
- Python 3.10+ и зависимости из `requirements.txt`
- Локальная сеть с разрешённым DLNA multicast

### Установка (нативно)

```bash
git clone https://github.com/Ibochkarev/wiim-music-bridge.git
cd wiim-music-bridge

npm ci
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm run build -w wiim-music-bridge-web

cp .env.example .env    # вписать YANDEX_MUSIC_TOKEN и/или ZVUK_TOKEN
npm start
```

### Установка одной командой (Linux)

```bash
sudo ./scripts/install.sh          # пакеты, Node, venv, сборка, systemd
sudo ./scripts/install.sh --no-ui  # headless: только DLNA + API
```

### Docker

```bash
docker compose -f deploy/compose.yaml up -d --build
```

Нужен host networking для SSDP/multicast. На Docker Desktop (macOS/Windows)
DLNA-обнаружение не поддерживается — там используйте нативную установку.

Полные гиды: [`docs/installation.md`](docs/installation.md) (Linux/systemd,
Raspberry Pi 64-bit, Khadas VIM2 Max на Armbian — проверено на железе, Docker).

## Подключение из WiiM Home

1. Откройте WiiM Home на телефоне (тот же LAN).
2. **Browse → Home Music Share → WiiM Music Bridge**.
3. Откройте провайдера (например, **Яндекс Музыка**) и слушайте.

Поиск в Web UI (`/search`) ищет в Яндекс Музыке; запрос также становится папкой
`Search: <query>` в WiiM Home (перезайдите в папку для обновления).
У Звука своя страница (`/zvuk`): коллекция, поиск и волна.

## Запуск

```bash
npm run build:web   # production SPA (frontend/dist) раздаёт Node-сервер
npm start
# или
node src/main.mjs --port 8899 --name "WiiM Music Bridge"
```

Сервер печатает свой LAN-адрес, например `http://192.168.1.10:8899`. Web UI живёт на
том же порту; при включённом TLS он также доступен по HTTPS на `:8443`
(DLNA и медиа остаются на HTTP для рендерера). Если активен VPN и определился не тот
интерфейс — задайте `WMB_ADVERTISE_IP`.

Для разработки UI: `npm run dev:web` (Vite на :5173 с proxy на мост).

## Конфигурация

Все настройки в `.env` (CLI-флаги переопределяют часть из них):

```env
YANDEX_MUSIC_TOKEN=...
ZVUK_TOKEN=...                  # опционально: значение cookie `auth` с zvuk.com
ZVUK_QUALITY=lossless           # lossless (сначала FLAC) | high (MP3 320) | normal (MP3 128)
WMB_LANGUAGE=ru                 # en | ru заголовки каталога
WMB_ADMIN_PASSWORD=...           # защита /admin
```

Как получить токены: [`docs/configuration.md`](docs/configuration.md).

Опциональный HTTPS для Web UI/API: `scripts/gen-self-signed-cert.sh`
(или доверенный локальный сертификат через `mkcert`), затем `WMB_TLS_CERT` / `WMB_TLS_KEY`.

Полный справочник: [`docs/configuration.md`](docs/configuration.md).

## Архитектура

```text
                    iPhone
                      |
                      v
                  WiiM Home
                      |
                Home Music Share
                      |
                      v
              WiiM Music Bridge
       +--------------+--------------+
       |              |              |
       v              v              v
  DLNA Server     Web API      WiiM Controller
       |              |              |
       |         Playback State      |
       |         Playback Queue      |
       +--------------+--------------+
                      |
                  Music Providers
             (Yandex: Python, Zvuk: Node)
                      |
                 HTTP Stream
                      |
                      v
                   WiiM Pro
```

Браузер — только пульт: аудио всегда идёт от провайдера через мост на WiiM-рендерер,
не через браузер.

Node.js отвечает за DLNA/UPnP, дерево каталога, HTTP-стриминг и admin API.
Python-адаптер — единственный компонент, который ходит в API Яндекс Музыки; Звук (GraphQL),
радио-провайдеры и подкасты — нативные Node-модули в `src/providers/`.

## Поддерживаемые устройства

- **WiiM Pro** — проверено: обнаружение, browse, воспроизведение, полная матрица
  транспорта (play/pause/next/previous/seek/volume/mute/stop).
- Другие устройства WiiM/Linkplay с DLNA Home Music Share, вероятно, подойдут, но
  не проверялись.

## Качество аудио

Качество показывается на трёх уровнях:

- **Source reported** — что сообщил провайдер (`flac-mp4`, `mp3` 320/192...).
  Звук отдаёт FLAC как FLAC-in-MP4 (`audio/mp4`), иначе MP3.
- **Stream observed** — что реально отдаёт прокси (FLAC 44.1 кГц/16 бит или MP3,
  проверено ffprobe, число байт совпадает с `Content-Length`).
- **Renderer reported** — WiiM не раскрывает декодированный формат
  (`actualQuality` пустой).

Поэтому для треков статус **Lossless Reported**, а не «Lossless Verified»
(у станций отдельное поле качества, проверенное пробой потока). Подробнее:
[`docs/audio-quality.md`](docs/audio-quality.md) и
[`LOSSLESS-WIIM-COMPATIBILITY.md`](LOSSLESS-WIIM-COMPATIBILITY.md).

## Скриншоты

Web UI на 1440×900, тёмная тема.

| | |
| --- | --- |
| ![Обзор](assets/readme/overview.png) Обзор | ![Музыка](assets/readme/music.png) Музыка |
| ![Подкасты](assets/readme/podcasts.png) Подкасты | ![Radio Record](assets/readme/radio-record.png) Radio Record |

<details>
<summary>Все разделы</summary>

![Поиск](assets/readme/sections/search.png)

![Очередь](assets/readme/sections/queue.png)

![Устройства](assets/readme/sections/devices.png)

![Мониторинг](assets/readme/sections/monitoring.png)

![Настройки](assets/readme/sections/settings.png)

![PromoDJ](assets/readme/sections/promodj.png)

![Lossless Radio](assets/readme/sections/lossless.png)

![Альбом](assets/readme/sections/collection.png)

![Эпизоды подкаста](assets/readme/sections/podcast.png)

</details>

<details>
<summary>Возможности Яндекс Музыки</summary>

![Любимая музыка](assets/readme/yandex/liked.png)

![Discovery](assets/readme/yandex/discovery.png)

![Жанры](assets/readme/yandex/genres.png)

![Чарт](assets/readme/yandex/chart.png)

![Мои плейлисты](assets/readme/yandex/playlists.png)

![История прослушивания](assets/readme/yandex/history.png)

![Альбом](assets/readme/yandex/album.png)

![Исполнитель](assets/readme/yandex/artist.png)

![Поиск аудиокниг](assets/readme/yandex/audiobooks.png)

</details>

<details>
<summary>Возможности Звука</summary>

![Коллекция](assets/readme/zvuk/collection.png)

![Поиск](assets/readme/zvuk/search.png)

![Альбом](assets/readme/zvuk/album.png)

![Волна](assets/readme/zvuk/wave.png)

</details>

## Разработка

```bash
npm test                 # backend unit + integration (node:test)
npm run typecheck        # JSDoc-типы (tsc --noEmit)
npm run test -w wiim-music-bridge-web
npm run typecheck:web
npm run dev:web          # Vite dev server с proxy на :8899
node scripts/ui-audit.mjs  # аудит UI на 1440x990 + 1920x1080 через Chrome DevTools MCP
#                          (нужны запущенные мост и Vite; скрины и report.json — в .cache/ui-audit/)
```

Текущее число тестов: 185 backend, 9 Python-адаптер, 10 frontend.

## Роадмап

- [x] Реестр провайдеров (Yandex, Zvuk, Radio Record, PromoDJ, Lossless Radio, Podcasts)
- [x] Звук: каталог, стриминг (FLAC при наличии), волна, радио по сущности, лайки, Web UI
- [ ] Воспроизведение FLAC-in-MP4 Звука на железе WiiM
- [x] Категории поиска (альбомы/исполнители/плейлисты) в ContentDirectory Search
- [x] Дерево жанров Яндекса в Discovery Web UI и DLNA
- [x] Docker-образ и compose (SSDP внутри Docker ещё требует проверки на Linux-хосте)
- [x] Аудиокниги Яндекса через podcast-альбомы (MP3-главы, без lossless)
- [x] Проверенный ARM64-деплой (Khadas VIM2 Max на Armbian)
- [x] RSS-провайдер подкастов с пользовательскими лентами, поиском эпизодов и 13 шоу
- [x] «Продолжить слушать»: прогресс альбомов/аудиокниг и эпизодов подкастов
- [x] Таймер сна, prefetch следующего трека, счётчики обновления подписанных URL
- [ ] Живое воспроизведение истечения URL на рендерере
- [ ] Проверка Docker SSDP на Linux-хосте

Текущее состояние: [`CHANGELOG.md`](CHANGELOG.md) и [`docs/STATUS.md`](docs/STATUS.md).

## Ограничения

- Неофициальные API Яндекс Музыки и Звука могут измениться или сломаться без предупреждения.
- Звук отдаёт FLAC в MP4-контейнере (`audio/mp4`); воспроизведение FLAC-in-MP4 на WiiM ещё не подтверждено на железе, фолбэк — MP3 320.
- FLAC есть не у каждого трека; тогда используется MP3.
- Аудиокниги приходят из Яндекса как podcast-альбомы (MP3-главы; lossless-варианта там нет).
- Архивы подкастов ограничены RSS издателя: например, Acast отдаёт только свежие выпуски PRISMATIC.
- DLNA `Search` из UI WiiM Home пока не наблюдался; работает поиск через папку.
- `protocolInfo` для треков (Яндекс и Звук) консервативный (`audio/mpeg`); радио-элементы объявляют фактический MIME.
- Перекодирования нет никогда: если формат недоступен, используется другой доступный.

## Диагностика

[`docs/troubleshooting.md`](docs/troubleshooting.md): сервер не виден, проблемы
воспроизведения, поиск, VPN, конфликты портов.

## Безопасность

- Admin-эндпоинты защищены HTTP Basic auth, если задан `WMB_ADMIN_PASSWORD`;
  держите сервис в пределах своей LAN.
- Без проброса портов и без UPnP port mapping.
- Токен хранится в `.env` (chmod 600) и никогда не пишется в логи.
- Об уязвимости сообщайте приватно: [`SECURITY.md`](SECURITY.md).

## Участие

Issues и PR приветствуются: [`CONTRIBUTING.md`](CONTRIBUTING.md),
[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md). Пожалуйста, сохраняйте стек
(Node.js + Python) и не добавляйте лишние зависимости.

## Лицензия

Apache License 2.0 — см. [`LICENSE`](LICENSE).

## Дисклеймер

Независимый проект. Не связан с WiiM, Linkplay, Яндексом или Звуком (Сбер). Для воспроизведения
нужна ваша собственная подписка и аккаунт.
