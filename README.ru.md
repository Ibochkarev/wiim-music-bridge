# WiiM Music Bridge

Локальный мост UPnP/DLNA, позволяющий слушать музыку из сервисов на устройствах **WiiM** через привычное приложение **WiiM Home**.

WiiM Home не имеет встроенной интеграции со многими сервисами. Проект поднимает стандартный **UPnP/DLNA MediaServer**: раздел *Home Music Share* в WiiM Home видит каталог, а рендерер WiiM воспроизводит аудио. Первый провайдер — **Яндекс Музыка**.

Английская версия README (основная): [`README.md`](README.md).

## Возможности

- UPnP/DLNA MediaServer: SSDP, ContentDirectory (Browse/Search), ConnectionManager, DIDL-Lite.
- Каталог Яндекс Музыки: поиск, избранные треки/альбомы/исполнители/плейлисты, свои плейлисты, альбомы, исполнители, история, новые релизы, чарт, персональные плейлисты (Плейлист дня, Премьера, ...), Моя волна.
- HTTP-стриминг с `GET/HEAD/Range`, перемоткой и без перекодирования.
- FLAC (lossless), когда сервис его отдаёт; иначе MP3 fallback.
- Стабильные ID объектов, пагинация на стороне провайдера, in-memory кэш.
- Минимальная админ-панель (`/admin`): статус, поиск с лайками, живые логи, диагностика потоков.
- Опциональная Basic-auth защита админки.
- Node.js + Python, без сборки фронтенда и без базы данных.

## Архитектура

```text
WiiM Home (iPhone) --UPnP Browse--> WiiM Music Bridge (DLNA MediaServer)
WiiM Pro --HTTP Range--> WiiM Music Bridge --proxy--> Yandex Music stream
```

Node.js отвечает за DLNA/UPnP, дерево каталога, HTTP-стриминг и admin API.
Python-адаптер — единственный компонент, который ходит в API Яндекс Музыки.

## Поддерживаемые устройства

- **WiiM Pro** (проверено: обнаружение, browse, MP3/FLAC, next/previous, pause/resume, seek).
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

cp .env.example .env    # вписать YANDEX_MUSIC_TOKEN
npm start
```

Подробнее (Linux/systemd): `docs/installation.md`.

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

Поиск: выполните запрос на `/admin` — результаты появятся в папке `Search: <query>` (перезайдите в папку для обновления).

## Качество аудио

Три уровня: **source reported** (что сообщил Яндекс), **stream observed** (что реально отдаёт прокси; проверено ffprobe), **renderer reported** (WiiM не раскрывает декодированный формат — `actualQuality` пустой). Поэтому используется статус **Lossless Reported**, а не «Lossless Verified». Подробнее: `docs/research/audio-quality-test.md`.

## Ограничения

- Неофициальное API Яндекс Музыки может измениться.
- FLAC есть не у каждого трека; тогда MP3.
- DLNA `Search` из UI WiiM Home пока не наблюдался; работает поиск через папку.
- `protocolInfo` консервативный (`audio/mpeg`), реальный MIME отдаётся в HTTP.
- Подкасты и аудиокниги пока не реализованы.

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

## Участие

См. `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`.

## Лицензия

Ещё не выбрана: рассматриваются MIT, Apache-2.0, GPL-3.0; выбор за владельцем проекта.
До добавления `LICENSE` все права защищены.

## Дисклеймер

Независимый проект. Не связан с WiiM, Linkplay или Яндексом. Для воспроизведения нужна
ваша собственная подписка и аккаунт.
