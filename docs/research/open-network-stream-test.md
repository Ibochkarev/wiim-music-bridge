# Phase 1 — Open Network Stream Smoke Test

Статус: **NOT TESTED (ручной тест в WiiM Home не выполнен)**

## Цель
Проверить, может ли WiiM Pro воспроизводить HTTP-аудиопоток с Mac через WiiM Home (Open Network Stream), до реализации DLNA каталога.

## Подготовка (автоматизировано на Mac)

1. Положить тестовый аудиофайл в `assets/` (например `assets/test.mp3`).
2. Запустить smoke HTTP сервер:

```bash
node scripts/smoke-http-server.mjs --file ./assets/test.mp3 --port 8787 --host 192.168.1.108
```

3. Проверить локально:

```bash
curl -I http://192.168.1.108:8787/test.mp3
curl -H 'Range: bytes=0-1023' -I http://192.168.1.108:8787/test.mp3
```

Ожидаемо: `200` на HEAD/GET, `Accept-Ranges: bytes`, `206` на Range.

## Ручной тест в WiiM Home (нужен пользователь)

1. iPhone и WiiM Pro должны быть в той же LAN.
2. Открыть WiiM Home.
3. Перейти в раздел воспроизведения URL / Open Network Stream (название пункта может отличаться в версии приложения).
4. Добавить URL: `http://192.168.1.108:8787/test.mp3`
5. Нажать Test/Play (если есть) и затем воспроизвести на WiiM Pro.
6. Проверить pause/resume/seek (если UI даёт).
7. Остановить сервер на Mac и посмотреть поведение в приложении.

## Что зафиксировать

- URL принят / не принят
- Время старта воспроизведения
- Играет / нет
- Seek работает / нет
- Pause/Resume работает / нет
- Поведение при остановке сервера
- Формат файла, MIME, размер
- Что видно в логах smoke-сервера (Range/HEAD/User-Agent)

## Результат
- Итог: NOT TESTED
- Причина: требуется ручное действие в WiiM Home на iPhone.
