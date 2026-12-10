# Providers Implementation Report

Дата: 2026-12-10
Версия: 0.2.0 (pre-1.0), ветка `main`
Статусы: PASS / PARTIAL / BLOCKED / NOT STARTED

## 1. Выполненные этапы

| Этап | Статус | Артефакт |
|---|---|---|
| 0. Аудит репозитория | PASS | `PROVIDERS-AUDIT.md` |
| 1. Исследование PromoDJ | PASS | `PROMODJ-RESEARCH.md` |
| 2. Исследование Radio Record | PASS | `RADIO-RECORD-RESEARCH.md` |
| 3. Исследование Lossless Radio | PARTIAL | `LOSSLESS-RADIO-RESEARCH.md` (24/96 и 24/192 не найдены/не проверены) |
| 4. Архитектура и ТЗ | PASS | `PROVIDERS-TECHNICAL-SPEC.md` |
| 5. Общая инфраструктура | PASS | registry, radio-proxy, probe, SSRF, storage |
| 6. Lossless Radio | PASS | curated + user stations, categories, UI, DLNA |
| 7. Radio Record | PASS | stations, categories, podcasts, episodes, UI, DLNA |
| 8. PromoDJ | PASS | Top 100 (год/месяц), covers, playback, UI, DLNA |
| 9. Интеграция и QA | PARTIAL | проверено на WiiM Pro; длительные прогоны нет |
| 10. Документация | PARTIAL | этот отчёт; README/CHANGELOG обновляются |

## 2. Реализованные функции

### PromoDJ
- Top 100 миксов за год и месяц (97 / 93 записи), позиции, авторы, стили, длительность.
- Обложки миксов из `og:image` официальной страницы (ленивая загрузка в списке, кэш 30 минут).
- Воспроизведение микса через общий потоковый прокси (finite, Range passthrough).
- Web UI `/promodj`, DLNA `PromoDJ → Top 100 (год/месяц)`.

### Radio Record
- 117 станций из официального каталога, 19 категорий, официальные иконки (cover fallback).
- Подкасты: 10 (официальный API), эпизоды: до 250 на подкаст (`/api/podcast/?id=`).
- Воспроизведение станций (AAC direct, HLS не обещается) и эпизодов (MP3, finite).
- Web UI `/radiorecord` и `/radiorecord/podcast/:id`, DLNA `Radio Record → Радиостанции/Подкасты → Эпизоды`.

### Lossless Radio
- Curated каталог (Radio Calico) + пользовательские станции (JSON в `WMB_DATA_DIR`).
- Категории по разрешению и жанрам, избранное, проверка потока, статусы качества и WiiM.
- SSRF-защита: схема, DNS/IP, redirect re-validation, IP pinning, таймауты.
- Web UI `/lossless`, DLNA `Lossless Radio → категории → станции`.

## 3. Изменённые и новые файлы

Backend:
- `src/providers/registry.mjs`
- `src/providers/lossless/{lossless-radio.mjs,station-store.mjs,curated.json}`
- `src/providers/radiorecord/{catalog-parser.mjs,radio-record.mjs}`
- `src/providers/promodj/{catalog-parser.mjs,promodj.mjs}`
- `src/catalog/{lossless.mjs,radiorecord.mjs,promodj.mjs}`
- `src/security/safe-url.mjs`
- `src/streaming/{probe.mjs,radio-proxy.mjs}`
- `src/{main.mjs,http-server.mjs,api/router.mjs,api/enums.mjs,config/config.mjs,playback/{player.mjs,state.mjs},dlna/{content-directory.mjs,didl.mjs}}`

Frontend:
- `frontend/src/pages/{LosslessRadioPage.vue,RadioRecordPage.vue,RadioRecordPodcastPage.vue,PromoDJPage.vue}`
- `frontend/src/{router.ts,services/api.ts,types/api.ts,i18n/{en,ru}.ts}`
- `frontend/src/components/layout/{SidebarNav.vue,BottomTabs.vue}`
- `frontend/src/pages/NowPlayingPage.vue`, `frontend/src/components/player/MiniPlayer.vue`

Тесты:
- `tests/unit/{probe,safe-url,lossless,radiorecord-parser,radiorecord-provider,promodj-parser,promodj-provider}.test.mjs`
- `tests/hardware/wiim-matrix.py`

## 4. Изменения API

- `POST /api/playback/radio` — переключение WiiM на радиопоток провайдера.
- `GET /stream/<provider>/<id>` — общий радио/медиа-прокси (Yandex-путь сохранён).
- Lossless: `GET /api/lossless/summary`, `GET|POST /api/lossless/stations`, `PATCH|DELETE /api/lossless/stations/:id`, `POST .../:id/validate`, `POST .../:id/favorite`, `POST /api/lossless/probe`.
- Radio Record: `GET /api/radiorecord/stations`, `GET /api/radiorecord/podcasts`, `GET /api/radiorecord/podcast/:id`, `POST /api/radiorecord/refresh`.
- PromoDJ: `GET /api/promodj/top100?period=`, `GET /api/promodj/mix/:id`.

## 5. Изменения Provider Interface

`ProviderCatalog` расширен: `id`, `rootContainer()`, `searchByType()` (опционально). ContentDirectory принимает реестр каталогов (`catalogs: Array<[id, catalog]>`). Resolver радио может быть асинхронным и возвращает `{ url, mime, title, infinite }`.

## 6. Изменения DLNA

- Корень теперь содержит конте��неры всех провайдеров: Yandex Music, Lossless Radio, Radio Record, PromoDJ.
- Радио-элементы без duration (`audioBroadcast`); эпизоды/миксы с duration и MIME.
- Категории Lossless и Radio Record строятся динамически.
- Существующий Yandex-каталог не изменён по структуре.

## 7. Изменения Web UI

Новые страницы: `/lossless`, `/radiorecord`, `/radiorecord/podcast/:id`, `/promodj`. Пункты в sidebar и мобильном меню. Общий мини-плеер, обложки радио в Now Playing/Mini player, LIVE вместо seek для бесконечных потоков. Локализация en/ru.

## 8. Результаты тестов

| Проверка | Статус |
|---|---|
| Backend `npm test` | PASS (75/75) |
| Frontend `vitest` | PASS (10/10) |
| `tsc --noEmit` / `vue-tsc --noEmit` | PASS |
| Production build | PASS |
| CI GitHub Actions | PASS (предыдущие коммиты) |
| Браузерные проверки (chrome-devtools) | PASS для новых страниц |

## 9. Проверенные URL

| Источник | URL | Результат |
|---|---|---|
| PromoDJ mix | `promodj.com/download/<mixId>/...mp3` | 302 → CDN, 200, `audio/mpeg`, Range 206 |
| Radio Record main | `radiorecord.hostingradio.ru/rr_main96.aacp` | 200, `audio/aac`, ICY, AAC 44.1 kHz stereo 96 kbps |
| Radio Record HLS | `hls-01-radiorecord.hostingradio.ru/record-<slug>/playlist.m3u8` | AAC варианты 112/64/32 (WiiM не обещается) |
| Radio Calico | `stream.radio-calico.com/calico` | 200, `application/ogg`, Ogg FLAC 48 kHz 24-bit stereo |
| Radio Calico roon | `roon.radio-calico.com:8000/roon` | 200, `application/ogg`, FLAC |
| PromoDJ API | `promodj.com/api/` | доступен, каталога Top 100 нет |
| Radio Record API | `app-api.radiorecord.ru/api/` | OpenAPI, анонимные `/station/`, `/podcasts/` |

## 10. Результаты проверки качества

- PromoDJ: MP3, битрейт не измерялся инструментально; наличие WAV-источника у части миксов (бейдж).
- Radio Record: максимум AAC 96 direct / ~112 HLS; lossless отсутствует.
- Lossless Radio: максимум подтверждённого каталога — **FLAC 24/48** (Radio Calico). 24/96 и 24/192: NOT TESTED / не найде��ы.
- `Lossless Verified` в проекте означает подтверждённые параметры передаваемого потока, а не качество мастеринга.

## 11. Тестирование на WiiM Pro

| Контент | Статус | Результат |
|---|---|---|
| Lossless Radio: Radio Calico Ogg-FLAC 24/48 | PASS | PLAYING, позиция растёт, duration 0 |
| Radio Record: станция Record (AAC) | PASS | PLAYING, URI на мост |
| Radio Record: эпизод подкаста (MP3) | PASS | PLAYING, позиция растёт |
| PromoDJ: микс (MP3) | PASS | PLAYING через мост |
| Обложка станции в Now Playing | PASS | cover из DIDL-метаданных |
| Hi-Res 24/96 / 24/192 | NOT TESTED | станции не подтверждены |

## 12. Ограничения источников

- PromoDJ: нет официального API каталога; HTML может меняться; signed URL.
- Radio Record: каталог станций встроен в HTML; HLS не гарантирован WiiM; плейлисты API не описаны.
- Lossless Radio: Hi-Res станции не подтверждены; региональные ограничения; MIME ≠ кодек.

## 13. Юридические и технические ограничения

- Используются только публичные страницы/API; авторизация, подписка и DRM не обходятся.
- Официальные изображения используются для отображения источника; массовое копирование каталогов не выполняется.
- Premium-контент Radio Record не проксируется без прав.
- HLS в WiiM не обещается; используется direct AAC.

## 14. Известные проблемы

- Плейлисты Radio Record не реализованы (в OpenAPI нет соответствующих операций).
- PromoDJ archive by date не реализован (есть год/месяц).
- Длительные тесты радио (часы) не проводились.
- Radio Calico: региональная доступность и WiiM-совместимость Ogg-FLAC подтверждены только для 24/48 на тестовом устройстве.
- Dev-only npm advisories (vitest/esbuild/minimatch).

## 15. Остаток работ до релиза

1. Найти и проверить Hi-Res 24/96 и 24/192 станции (WiiM).
2. Изучить плейлисты/события Radio Record при появлении API.
3. Длительные прогоны и восстановление после обрывов.
2. Обновить README/CHANGELOG (частично выполнено).
5. Финальный QA и `RELEASE-READINESS`.
