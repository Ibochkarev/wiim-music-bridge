# WiiM Music Bridge

Локальный мост между музыкальными сервисами и устройствами WiiM: поднимает **UPnP/DLNA MediaServer**, который виден в **WiiM Home → Home Music Share**, и отдаёт каталог и аудиопоток без перекодирования. Первый провайдер — **Яндекс Музыка**.

```text
iPhone (WiiM Home) --UPnP Browse--> WiiM Music Bridge (DLNA MediaServer)
WiiM Pro --HTTP Range--> WiiM Music Bridge --proxy--> Yandex Music stream
```

## Статус

PoC-гипотеза подтверждена на реальном оборудовании (WiiM Home + WiiM Pro): обнаружение сервера, каталог, воспроизведение MP3 и FLAC, поиск, избранное, Next/Previous, Pause/Resume/Seek.

Идёт подготовка версии 1.0: модульная структура, тесты, типизация, расширение каталога Яндекс Музыки.

Качество аудио маркируется как **Lossless Reported** (источник и поток подтверждены, рендерер фактический кодек не сообщает): `actualQuality` у WiiM пустой, HTTP API на порту 80 закрыт.

## Требования

- Node.js >= 22 (проверено на 24)
- Python 3.10+ с `yandex-music` (см. `requirements.txt`)
- Локальная сеть, где DLNA multicast не блокируется

## Установка и запуск

```bash
git clone https://github.com/Ibochkarev/wiim-music-bridge.git
cd wiim-music-bridge

python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

cp .env.example .env    # вписать YANDEX_MUSIC_TOKEN

npm start              # или: node src/main.mjs --port 8899
```

Подключение из WiiM Home: **Browse → Home Music Share → WiiM Music Bridge**.

LAN-адрес для DLNA определяется автоматически; при необходимости задайте `--advertise-ip`
(или `WMB_ADVERTISE_IP`) вручную, например если включён VPN.

Токен Яндекс Музыки хранится только в `.env` и не выводится в логи.

## Структура проекта

```text
src/
├── main.mjs                  # entrypoint, lifecycle
├── http-server.mjs           # HTTP routes
├── config/config.mjs         # CLI/.env, автодетект LAN IP
├── dlna/                     # SSDP, device/service descriptions, SOAP, DIDL, ContentDirectory, ConnectionManager
├── catalog/                  # локальный тестовый каталог + дерево Яндекс Музыки
├── providers/yandex/         # Node-сторона адаптера: очередь, retry, dedup, cancel, кэш
├── streaming/                # локальные файлы и passthrough-прокси с Range
├── admin/                    # диагностические endpoints
└── utils/                    # логирование
scripts/
└── yandex_adapter.py         # Python-адаптер Яндекс Музыки (единственный, кто ходит в API)
tests/unit/                   # node:test
docs/                         # аудит, архитектура, тест-матрица
```

Диагностика (браузер): `http://<LAN-IP>:8899/admin` — статус, поиск Яндекс Музыки
с лайками, живые логи. Защищается Basic-auth, если задан `WMB_ADMIN_PASSWORD`:

```text
http://<LAN-IP>:8899/admin/api/status
http://<LAN-IP>:8899/admin/yandex/resolve?id=158480148
http://<LAN-IP>:8899/admin/yandex/search?q=Miyagi
```

## Разработка

```bash
npm test               # unit-тесты (node:test)
npm run typecheck      # JSDoc-типы через tsc --noEmit
node --check src/main.mjs
```

## Ограничения

- Не модифицируем WiiM Home и не делаем reverse engineering.
- Не обходим DRM/подписки.
- Не перекодируем аудио: только passthrough и fallback на доступный формат.
- FLAC доступен не для каждого трека; если Яндекс его не отдаёт — MP3 320/192.
- Используются неофициальные API Яндекс Музыки; возможны изменения.
- NAS/Synology не участвует в аудиотракте.

## Документы

- `docs/development/POC-AUDIT.md` — аудит PoC и состояние репозитория.
- `docs/research/technical-audit.md` — аудит среды, источники, риски.
- `docs/research/dlna-server-poc.md` — минимальный DLNA MediaServer.
- `docs/research/yandex-music-poc.md` — интеграция Яндекс Музыки.
- `docs/research/audio-quality-test.md` — проверка качества.
- `docs/research/final-verdict.md` — итоговое решение.
- `docs/architecture/proposed-architecture.md` — архитектура.
- `docs/architecture/architecture-decisions.md` — ADR.
- `docs/testing/test-matrix.md` — матрица тестов.
