# WiiM Music Bridge

Локальный мост UPnP/DLNA, позволяющий слушать музыку из сервисов на устройствах **WiiM** через привычное приложение **WiiM Home**.

WiiM Home не имеет встроенной интеграции со многими сервисами. Проект поднимает стандартный **UPnP/DLNA MediaServer**: раздел *Home Music Share* в WiiM Home видит каталог, а рендерер WiiM воспроизводит аудио. Первый провайдер — **Яндекс Музыка**.

Английская версия README (основная): [`README.md`](README.md).

> Статус: pre-1.0 (последний релиз: v0.5.1). Проверено на реальном WiiM Pro с WiiM Home по всем четырём провайдерам; Web UI/Web Player в активной разработке.

## Возможности

- UPnP/DLNA MediaServer: SSDP, ContentDirectory (Browse/Search), ConnectionManager, DIDL-Lite.
- Каталог Яндекс Музыки: поиск, избранные треки/альбомы/исполнители/плейлисты, свои плейлисты, альбомы, исполнители, история, новые релизы, чарт, персональные плейлисты (Плейлист дня, Премьера, ...), Моя волна.
- HTTP-стриминг с `GET/HEAD/Range`, перемоткой и без перекодирования.
- FLAC (lossless), когда сервис его отдаёт; иначе MP3 fallback.
- Lossless Radio: 34 курируемые интернет-радиостанции во FLAC от CD-качества до Hi-Res 24/192 (проверены ffprobe и воспроизведением на WiiM Pro), плюс свои станции по URL.
- Режим радио-потоков: бесконечные потоки с ICY-passthrough и reconnect; в Now Playing — метка LIVE и качество потока (кодек/разрешение/битрейт).
- Стабильные ID объектов, пагинация на стороне провайдера, in-memory кэш.
- Web UI + Web Player (Vue 3 + TypeScript + Vite) на `/`: каталог, поиск, очередь, выбор устройства, мини-плеер / Now Playing, мониторинг и настройки. Темы светлая/тёмная/системная, интерфейс EN/RU, адаптив от FullHD до телефонов.
- WiiM Controller: SSDP discovery, ручное добавление, AVTransport и RenderingControl (play/pause/stop/next/previous/seek/volume/mute), состояние через SSE.
- Опциональная Basic-auth з��щита admin и control API.
- Опциональный HTTPS для Web UI/API (DLNA и медиа остаются на HTTP для рендерера).
- Node.js + Python; без базы данных. Vue-фронтенд собирается на этапе разработки и раздаётся тем же Node-процессом.

## Скриншоты

Web UI на 1440×990 (тёмная тема):

![Сейчас играет](assets/readme/now-playing.png)

![Обзор](assets/readme/overview.png)

![Станции Radio Record](assets/readme/radio-record.png)

![Коллекция музыки](assets/readme/music.png)

<details>
<summary>Все разделы</summary>

![Поиск](assets/readme/sections/search.png)

![Очередь](assets/readme/sections/queue.png)

![Устройства](assets/readme/sections/devices.png)

![Мониторинг](assets/readme/sections/monitoring.png)

![Настройки](assets/readme/sections/settings.png)

![PromoDJ](assets/readme/sections/promodj.png)

![Lossless Radio](assets/readme/sections/lossless.png)

![Плейлист](assets/readme/sections/collection.png)

![Эпизоды подкаста](assets/readme/sections/podcast.png)

</details>

## Архитектура

```text
WiiM Home (iPhone) --UPnP Browse--> WiiM Music Bridge (DLNA MediaServer)
WiiM Pro --HTTP Range--> WiiM Music Bridge --proxy--> Yandex Music stream
Браузер --HTTP/SSE--> Web API --> WiiM Controller --> WiiM Pro (управление)
```

Браузер — только пульт: аудио всегда идёт от провайдера через мост на WiiM, не через браузер.

Node.js отвечает за DLNA/UPnP, дерево каталога, HTTP-стриминг и admin API.
Python-адаптер — единственный компонент, который ходит в API Яндекс Музыки.

## Поддерживаемые устройства

- **WiiM Pro** (проверено: обнаружение, browse, воспроизведение, полная матрица транспорта — play/pause/next/previous/seek/volume/mute/stop).
- Другие устройства WiiM/Linkplay с DLNA Home Music Share, вероятно, тоже подойдут, но не проверялись.

## Требования

- Node.js >= 22
- Python 3.10+ и зависимости из `requirements.txt`
- Локальная сеть с разрешённым DLNA multicast

## Установка

```bash
git clone https://github.com/Ibochkarev/wiim-music-bridge.git
cd wiim-music-bridge

npm ci
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm run build -w wiim-music-bridge-web

cp .env.example .env    # вписать YANDEX_MUSIC_TOKEN
npm start
```

Подробнее — полный гид в `docs/installation.md`: Linux/systemd и пошаговая установка
на ARM64 (Raspberry Pi 64-bit, Khadas VIM2 Max на Armbian — проверено на железе).
На Linux всё делает одна команда: `sudo ./scripts/install.sh`, с `--no-ui` — headless
установка без сборки фронтенда (только DLNA + API).

### Docker (быстрый старт, Linux)

```bash
docker compose -f deploy/compose.yaml up -d --build
```

Нужен host networking для SSDP/multicast. На Docker Desktop (macOS/Windows) DLNA-обнаружение
не поддерживается — там используйте нативную установку. Подробнее:
`docs/deployment/DEPLOYMENT-OPTIONS.md`.

## Конфигурация

```env
YANDEX_MUSIC_TOKEN=...
WMB_LANGUAGE=ru                 # en | ru заголовки каталога
WMB_ADMIN_PASSWORD=...           # защита /admin
```

Полный справочник: `docs/configuration.md`.

## Подключение из WiiM Home

1. Откройте WiiM Home (тот же LAN).
2. **Browse → Home Music Share → WiiM Music Bridge**.
3. Откройте **Яндекс Музыка**.

Поиск: выполните запрос в Web UI (`/search`) — он также становится папкой `Search: <query>` в WiiM Home (перезайдите в папку для обновления).

## Качество аудио

Три уровня: **source reported** (что сообщил Яндекс), **stream observed** (что реально отдаёт прокси; проверено ffprobe), **renderer reported** (WiiM не раскрывает декодированный формат — `actualQuality` пустой). Поэтому используется статус **Lossless Reported**, а не «Lossless Verified». Подробнее: `docs/research/audio-quality-test.md`.

## Ограничения

- Неофициальное API Яндекс Музыки может измениться.
- FLAC есть не у каждого трека; тогда MP3.
- DLNA `Search` из UI WiiM Home пока не наблюдался; работает поиск через папку.
- `protocolInfo` консервативный (`audio/mpeg`), реальный MIME отдаётся в HTTP.
- Аудиокниги пока не реализованы; подкасты и эпизоды Radio Record поддерживаются.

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

## Документация

- `docs/architecture.md` — архитектура.
- `docs/installation.md` — установка, systemd, ARM.
- `docs/configuration.md` — конфигурация и токен.
- `docs/troubleshooting.md` — диагностика.
- `docs/security.md` — безопасность.
- `docs/development/POC-AUDIT.md` — аудит PoC.
- `docs/development/PROVIDERS.md` — контракт провайдеров.
- `docs/development/YANDEX-FEATURE-MATRIX.md` — матрица функций Яндекс Музыки.
- `docs/testing/test-matrix.md` — матрица тестов.
- `docs/admin-ui/DESIGN.md`, `docs/admin-ui/IMPLEMENTATION.md` — дизайн и отчёт Web UI.
- `docs/product/ARCHITECTURE.md`, `docs/product/API.md` — архитектура и API.
- `docs/RELEASE-READINESS.md` — готовность релиза.

Полный статус по фазам: [`docs/STATUS.md`](docs/STATUS.md).

## Участие

См. `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`.

## Лицензия

Apache License 2.0 — см. [`LICENSE`](LICENSE).

## Дисклеймер

Независимый проект. Не связан с WiiM, Linkplay или Яндексом. Для воспроизведения нужна
ваша собственная подписка и аккаунт.
