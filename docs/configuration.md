# Configuration

Настройки задаются через `.env` (не коммитится) или CLI-параметры. Значения по умолчанию безопасны для локальной сети.

| Переменная | CLI | Default | Описание |
|---|---|---|---|
| `YANDEX_MUSIC_TOKEN` | — | — | OAuth-токен Яндекс Музыки (обязателен для провайдера) |
| `WMB_HOST` | `--host` | `0.0.0.0` | Bind-адрес HTTP/SSDP |
| `WMB_ADVERTISE_IP` | `--advertise-ip` | авто | LAN-IP в LOCATION/DIDL; задать при VPN |
| `WMB_PORT` | `--port` | `8899` | HTTP-порт |
| `WMB_NAME` | `--name` | `WiiM Music Bridge` | Имя в WiiM Home |
| `WMB_MEDIA_DIR` | `--media-dir` | `./assets` | Локальные медиа для диагностики |
| `WMB_CACHE_DIR` | `--cache-dir` | `./.cache` | Постоянный UUID, очередь и кэш (runtime-состояние) |
| `WMB_DATA_DIR` | `--data-dir` | `./data` | Пользовательские lossless-станции и их избранное |
| `WMB_DISABLE_UI` | `--no-ui` | выкл | Headless-режим: без Web UI (только DLNA + API) |
| `WMB_RATE_LIMIT` | — | `120` | Лимит защищённых эндпоинтов, запросов/мин с IP |
| `YANDEX_DEFAULT_QUERY` | — | пустая строка | Стартовый запрос папки `Search: ...` (пусто — без стартового запроса) |
| `YANDEX_PYTHON` | `--python` | `.venv/bin/python` или `python3` | Python для адаптера |
| `WMB_LANGUAGE` | — | `en` | Язык заголовков каталога: `en` / `ru` |
| `WMB_LOG_LEVEL` | — | `info` | `error` / `warn` / `info` / `debug` |
| `WMB_SEARCH_CAPS` | — | `dc:title,upnp:artist,upnp:album` | Реклама ContentDirectory Search; пусто — отключить |
| `WMB_ADMIN_USER` | — | `admin` | Логин admin-панели |
| `WMB_ADMIN_PASSWORD` | — | пусто | Пароль Basic-auth для `/admin*` и `/api/*`; пусто — без защиты (только LAN) |
| `WMB_ALLOWED_HOSTS` | `--allowed-hosts` | пусто | Доп. Host-имена для Web API/admin (DNS-rebinding defense), через запятую; loopback и LAN-IP разрешены всегда |
| `WMB_TLS_CERT` | `--tls-cert` | пусто | Путь к сертификату; вместе с ключом включает HTTPS для Web UI/API |
| `WMB_TLS_KEY` | `--tls-key` | пусто | Путь к ключу |
| `WMB_WEB_PORT` | `--web-port` | `8443` | HTTPS-порт Web UI (DLNA остаётся на `WMB_PORT`) |
| `WMB_WIIM_DEVICE` | — | пусто | IP/URL WiiM-рендерера; пусто — discovery/сохранённый выбор |
| `WMB_POLL_INTERVAL_MS` | — | `2000` | Интервал опроса состояния WiiM |

`.env` должен иметь права `600`: `chmod 600 .env`. Сервер предупреждает при старте, если права слабее.

## Получение токена Яндекс Музыки

1. Откройте в браузере:
   `https://oauth.yandex.ru/authorize?response_type=token&client_id=23cabbbdc6cd418abb4b39c32c41195d`
2. Разрешите доступ.
3. Скопируйте `access_token` из редиректа и сохраните в `.env`:
   ```
   YANDEX_MUSIC_TOKEN=<token>
   ```

Токен даёт доступ к вашему аккаунту: не публикуйте его, не передавайте третьим лицам.

## Рекомендуемая базовая конфигурация

```env
YANDEX_MUSIC_TOKEN=...
WMB_LANGUAGE=ru
WMB_ADMIN_PASSWORD=<длинный случайный пароль>
```

## HTTPS

DLNA/UPnP и медиапоток для WiiM работают только по HTTP (рендереры не должны ходить в HTTPS). Web UI, API и admin можно поднять на HTTPS отдельным портом:

```bash
scripts/gen-self-signed-cert.sh <LAN-IP>
# .env:
WMB_TLS_CERT=.cache/tls/cert.pem
WMB_TLS_KEY=.cache/tls/key.pem
```

После включения `http://<ip>:8899/` редиректит браузер на `https://<ip>:8443/`, а `/device.xml`, `/media/*`, `/yandex/stream/*` остаются на HTTP для WiiM.

Самоподписанный сертификат вызывает предупреждение браузера. Для доверенного локального сертификата используйте `mkcert`:

```bash
brew install mkcert   # если ещё нет
mkcert -install       # один раз: добавить локальный CA в trust store
mkcert -cert-file .cache/tls/cert.pem -key-file .cache/tls/key.pem <LAN-IP> localhost 127.0.0.1
```

Альтернатива: reverse proxy (Caddy/nginx) с настоящим сертификатом.
