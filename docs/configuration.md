# Configuration

Все настройки задаются через `.env` (не коммитится) или CLI-параметры. Значения по умолчанию
безопасны для локальной сети.

| Переменная | CLI | Default | Описание |
|---|---|---|---|
| `YANDEX_MUSIC_TOKEN` | — | — | OAuth-токен Яндекс Музыки (обязателен для провайдера) |
| `WMB_HOST` | `--host` | `0.0.0.0` | bind-адрес HTTP/SSDP |
| `WMB_ADVERTISE_IP` | `--advertise-ip` | авто | LAN-IP в LOCATION/DIDL; задать при VPN |
| `WMB_PORT` | `--port` | `8899` | HTTP-порт |
| `WMB_NAME` | `--name` | `WiiM Music Bridge` | Имя в WiiM Home |
| `WMB_MEDIA_DIR` | `--media-dir` | `./assets` | Локальные медиа для диагностики |
| `WMB_CACHE_DIR` | `--cache-dir` | `./.cache` | Постоянный UUID и кэш |
| `YANDEX_DEFAULT_QUERY` | — | `Miyagi` | Стартовый запрос папки `Search: ...` |
| `YANDEX_PYTHON` | `--python` | `.venv/bin/python` или `python3` | Python для адаптера |
| `WMB_LANGUAGE` | — | `en` | Язык заголовков каталога: `en` / `ru` |
| `WMB_LOG_LEVEL` | — | `info` | `error` / `warn` / `info` / `debug` |
| `WMB_SEARCH_CAPS` | — | `dc:title,upnp:artist,upnp:album` | Реклама ContentDirectory Search; пусто — отключить |
| `WMB_ADMIN_USER` | — | `admin` | Логин admin-панели |
| `WMB_ADMIN_PASSWORD` | — | пусто | Пароль Basic-auth для `/admin*`; пусто = без защиты (только LAN) |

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
