# Providers Audit

Дата: 2026-12-10
Repository: `github.com/Ibochkarev/wiim-music-bridge`
Branch / HEAD: `main` / `0207249` (новее baseline `9b6b28e` из задания)
Working tree: чистый
Version: `0.2.0`
Runtime: Node.js 24.14.1, Python 3.14.5
Тестовое устройство: WiiM Pro `192.168.1.183` («Медиа комната»)

## 1. Архитектура, релевантная провайдерам

| Компонент | Файлы | Факты |
|---|---|---|
| Provider Interface | `src/providers/provider.mjs` | JSDoc-контракты `MusicProvider`, `ProviderCatalog`, `ResolvedStream`, `ResolveHandle` |
| Единственный провайдер | `src/providers/yandex/adapter-client.mjs` | spawn Python-адаптера, очередь, retry, dedup resolve, cancel, кэш |
| Python-адаптер | `scripts/yandex_adapter.py` | единственный компонент, ходящий во внешний API |
| DLNA ContentDirectory | `src/dlna/content-directory.mjs` | принимает **один** `yandexCatalog`, а не реестр провайдеров |
| DIDL | `src/dlna/didl.mjs` | контейнеры/треки, `protocolInfo`, обложки |
| Streaming | `src/streaming/` | Range/206/416, upstream allowlist, abort, backpressure, таймауты |
| Web API | `src/api/router.mjs` | music/playback/devices/events, единые enum-коды ошибок |
| Playback | `src/playback/` | очередь (JSON persist), состояние WiiM, SSE, плеер |
| WiiM Controller | `src/wiim/` | discovery, AVTransport, RenderingControl |
| Web UI | `frontend/` | Vue 3 + TS + Vite, 8 страниц, темы, en/ru |
| Хранение | `.cache/*.json` | runtime-состояние; отдельного data-каталога нет |

## 2. Тесты baseline

- Backend `npm test`: 43/43 PASS.
- Frontend `vitest`: 8/8 PASS; `vue-tsc --noEmit`: PASS; production build: PASS.
- Root `tsc --noEmit`: PASS.
- `npm audit --omit=dev`: 0 уязвимостей.

## 3. Пробелы, которые нужно закрыть для провайдеров

1. Нет реестра провайдеров: ContentDirectory знает только Yandex.
2. Нет radio-режима streaming backend (бесконечный поток без Content-Length, reconnect, ICY).
3. Нет SSRF-безопасного fetcher для пользовательских URL.
4. Нет модели станции/подкаста/эпизода в общем виде.
5. Нет data-каталога для пользовательского каталога станций.
6. Web UI не имеет страниц провайдеров.
7. Нет probe-механизма определения формата потока (magic bytes / ffprobe).

## 4. Что сохранить без изменений

- Существующий Yandex-провайдер и его адаптер.
- DLNA-совместимость с WiiM Home.
- Очередь/состояние/SSE/плеер.
- Безопасность: Basic auth, CSRF, rate limit, allowlist, CSP.
- Стек Node.js + Python + Vue 3.
