# PromoDJ Research

Дата проверки: 2026-12-10
Официальный сайт: https://promodj.com/
API: https://promodj.com/api/

## 1. Официальный API

- Существует: `promodj.com/api/` (OAuth 2.0, GET/POST, OAuth-токен или `Authorization`).
- Методы (по официальной странице): users (`whoami`, `meta`, checkpoints), files (`get`, `remove`, `meta`, groups), posts (`moderate`, `meta`), players (`config`), misc (`parse`, `parseURL`, `upload`), afisha, fotos, places, comments, bookmarks.
- **Метода для каталога Top 100 / миксов в API нет.** Наличие API не даёт нужных функций каталога.

## 2. Каталог

- Страницы: `https://promodj.com/top100/` (DJ / musicians / Podcasts / mixes / tracks / remixes; год/месяц; жанры).
- Пример: `https://promodj.com/top100/mixes/1y`.
- Структура карточки: позиция, аватар/обложка, автор, ссылка на микс, плей-ссылка `...?play=1`, длительность (`136:12`), комментарии, скачивания, PR/голос.
- Страница микса: `https://promodj.com/<user>/mixes/<mixId>/<slug>`.

## 3. Аудиоресурс (проверено)

- Download-ссылка: `https://promodj.com/download/<mixId>/<encoded name>.mp3`.
- Ответ: `302` → CDN `*.promodj.com` (signed URL в пути).
- Финальный ответ: `200`, `Content-Type: audio/mpeg`, `Content-Length: 261477933`, `Accept-Ranges: bytes`.
- `Range: bytes=0-1023` → **206 Partial Content**, 1024 bytes.
- Signed URL временный: при истечении нужно снова запросить download-ссылку (она снова отдаст 302).

## 4. Ограничения

- Нет официального API каталога → HTML-парсинг (хрупко при редизайне).
- Условия использования PromoDJ и права на контент нужно учитывать; не обходить авторизацию/ограничения.
- Форматы кроме MP3 (FLAC/WAV/AIFF) официально не подтверждены.
- Автоматизированный сбор может ограничиваться правилами сайта.

## 5. Что нужно для реализации

1. Изолированный Python-адаптер `promodj_adapter.py` (или Node-модуль с парсером HTML) с fixture-тестами.
2. Парсинг Top 100 Mixes и страницы микса (автор, название, обложка, длительность, жанры, рейтинг).
3. Получение download-URL, обновление при истечении.
4. DIDL-элементы с duration (миксы конечны), обложкой, MP3 protocolInfo.
5. Web UI: список Top 100, архив (если доступен), карточка микса.
6. DLNA: `PromoDJ / Top 100 / Archive / Mixes`.
