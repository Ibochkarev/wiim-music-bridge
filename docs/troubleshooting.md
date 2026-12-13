# Troubleshooting

## WiiM Home не видит сервер

- Проверьте, что iPhone и сервер в одной подсети.
- `curl http://<LAN-IP>:8899/device.xml` должен отвечать.
- UDP 1900 multicast не должен блокироваться firewall; на Mac разрешите входящие для Node.
- VPN: если default route уходит в туннель, SSDP может уходить не туда. Выключите VPN
  или задайте `WMB_ADVERTISE_IP` и проверьте маршрут для `239.255.255.250`.
- После включения сервера подождите ~30 секунд (NOTIFY каждые 30 с) или перезайдите в Home Music Share.

## Сервер виден, но трек не играет

- Откройте `/admin` и посмотрите `recentStreams` и логи.
- Проверьте `/admin/yandex/resolve?id=<trackId>`: если ошибка авторизации — обновите токен в `.env`.
- Некоторые треки недоступны по подписке/региону или не имеют FLAC (тогда играет MP3).
- Если `HEAD` отдаёт `206`, а звука нет — проверьте формат: FLAC в MP4 (`audio/mp4`) должен
  поддерживаться WiiM; при проблеме зафиксируйте трек и лог.

## Переключение треков «зависает»

- В логах ищите `yandex adapter timeout` / `retry`. Долгие ответы API Яндекса возможны при
  массовых запросах; очередь ограничивает параллельность.
- Проверьте, что адаптер запускается: `.venv/bin/python scripts/yandex_adapter.py search test`.

## Поиск

- Папка `Search: <query>` в WiiM Home обновляется после любого поиска — в Web UI (`/search`)
  или через admin API; перезайдите в папку.
- DLNA `Search` из UI WiiM Home может отсутствовать в вашей версии приложения;
  в логах видно, отправляет ли WiiM `Search` и с какими criteria.

## Yandex Music: ошибки каталога при включённом VPN

Симптом тот же: API-запросы падают, хотя токен валиден. Проверка:

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://api.music.yandex.net/
curl --interface en0 -s -o /dev/null -w '%{http_code}\n' https://api.music.yandex.net/
```

Если через VPN `000`, а через `en0` ответ (404 для корня API — норма), добавьте
в split-tunnel/direct-исключения:

- `*.music.yandex.net` — API каталога, `get-file-info`, подписанные ссылки на аудио;
- `music.yandex.ru` — веб-страницы сервиса;
- `avatars.mds.yandex.net` — обложки;
- `oauth.yandex.ru` — обновление токена, если используется.

Важно исключить эти домены и из VPN-DNS: локальный резолвер `127.0.0.1` может
возвращать fake-IP, из-за которого соединение рвётся даже при правильном маршруте.

## Radio Record: `fetch failed` при включённом VPN

Если каталог Radio Record показывает `fetch failed`, а `curl --interface en0 https://www.radiorecord.ru/`
возвращает 200 — проблема в маршрутизации VPN, а не в коде моста. Проверьте:

```bash
route -n get default            # интерфейс utun... = VPN
curl -s -o /dev/null -w '%{http_code}\n' https://www.radiorecord.ru/
curl --interface en0 -s -o /dev/null -w '%{http_code}\n' https://www.radiorecord.ru/
```

Решение — добавить в VPN split-tunnel/direct-исключения домены провайдера:

- `*.radiorecord.ru` (каталог, API подкастов, эпизоды);
- `radiorecord.hostingradio.ru` и `radiorecord.magonet.ru` (AAC-потоки станций).

Мост кэширует последний успешно загруженный каталог в памяти и показывает его при
неудачном обновлении, но после перезапуска кэш пуст. Другие провайдеры (Yandex,
PromoDJ, Lossless Radio) в этом сбое не затронуты.

Актуальный статус Hi-Res станций и достижимости кандидатов — в
`LOSSLESS-WIIM-COMPATIBILITY.md` (Mother Earth закрылась в 2026, SuperStereo
и Klasu Pro с нашей сети недоступны; вместо них работают потоки Radio Club 80).

## Порт занят

```bash
lsof -nP -iTCP:8899 -sTCP:LISTEN
```

Измените `--port` или остановите старый процесс.

## Токен/`.env`

- Права: `chmod 600 .env`.
- Не вставляйте токен в чат/тикеты.
- Если токен скомпрометирован, отзовите его в Яндексе и получите новый.

## Диагностические команды

```bash
node --check src/main.mjs
npm test
npm run typecheck
curl -s http://<LAN-IP>:8899/admin/api/status
```
