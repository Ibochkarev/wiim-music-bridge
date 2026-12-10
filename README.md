# WiiM Music Bridge (PoC)

Технический PoC для проверки гипотезы: можно ли использовать **WiiM Home** (Home Music Share / DLNA) как основной интерфейс для навигации и воспроизведения музыки из внешних источников (сначала Яндекс Музыка) через собственный виртуальный **UPnP/DLNA MediaServer**.

Статус: **PoC в работе**. Уже подтверждено: WiiM Home видит наш DLNA MediaServer, открывает каталог, а WiiM Pro воспроизводит поток Яндекс Музыки через мост. Lossless-путь проверен локально (ffprobe), на WiiM Pro — ещё нет.

## Запуск (PoC)

```bash
# 0. Один раз: зависимости
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env   # и вписать YANDEX_MUSIC_TOKEN

# 1. DLNA MediaServer + Yandex bridge
npm start                                   # или:
node src/main.mjs --port 8899 --name "WiiM Music Bridge" --media-dir ./assets

# 2. Диагностика (браузер):
#    http://<LAN-IP>:8899/admin/yandex/resolve?id=158480148
#    http://<LAN-IP>:8899/admin/yandex/search?q=Miyagi
```

LAN-адрес для DLNA определяется автоматически; при необходимости задайте `--advertise-ip`
(или `WMB_ADVERTISE_IP`) вручную, например если включён VPN.

Токен Яндекс Музыки хранится в `.env` (`YANDEX_MUSIC_TOKEN=...`), в чат/логи не выводится.

## Что проверяем

- Обнаружит ли WiiM Home наш DLNA MediaServer (SSDP/UPnP).
- Можно ли отдать каталог/метаданные (Browse/Search, DIDL-Lite).
- Сможет ли WiiM Pro воспроизводить HTTP-аудиопоток с нашего endpoint.
- Можно ли проксировать поток Яндекс Музыки без перекодирования.
- Достаточно ли WiiM Home, чтобы не делать собственный музыкальный UI.

## Ограничения

- Не модифицируем WiiM Home.
- Не делаем reverse engineering / обход ограничений.
- Не обходим DRM/подписки.
- Не перекодируем аудио без необходимости.
- Не заявляем lossless/hi-res без фактической проверки.
- NAS/Synology не участвует в аудиотракте PoC.

## Документы

- `docs/research/technical-audit.md` — аудит среды, источники, риски, план.
- `docs/research/open-network-stream-test.md` — smoke test через Open Network Stream.
- `docs/research/dlna-server-poc.md` — минимальный DLNA MediaServer.
- `docs/research/wiim-home-compatibility.md` — матрица совместимости WiiM Home.
- `docs/research/yandex-music-poc.md` — интеграция Яндекс Музыки.
- `docs/research/audio-quality-test.md` — проверка качества.
- `docs/research/stability-test.md` — стабильность.
- `docs/research/final-verdict.md` — итоговое решение.
- `docs/architecture/proposed-architecture.md` — архитектура по фактам.
- `docs/architecture/architecture-decisions.md` — ADR.
- `docs/testing/test-matrix.md` — матрица тестов.

## Быстрый preflight (Phase 0/1)

```bash
node scripts/smoke-http-server.mjs
```

Скрипт поднимет локальный HTTP endpoint для тестового аудиофайла (Phase 1, Open Network Stream).
