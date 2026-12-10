# Implementation Report — Admin UI / Web Player / Deployment

Дата: 2026-12-10
Версия: 0.2.0 (main)

## 1. Что было в старой админке

Одна inline HTML-страница в `src/admin/admin.mjs`: сырой JSON статуса, поиск с кнопками лайка,
`<pre>` логов. Без навигации, тем, компонентов, состояний и адаптивности.

## 2. Что реализовано

- Модульный backend: `src/wiim/` (контроллер WiiM), `src/playback/` (состояние, очередь, SSE, плеер),
  `src/api/` (Web API + enum-контракты), `src/web/` (раздача SPA).
- Vue 3 + TypeScript + Vite SPA в `frontend/`, production-сборка раздаётся существующим Node-сервером.
- Web Player (пульт, без браузерного аудио): мини-плеер, Now Playing, очередь, выбор устройства.
- Светлая/тёмная/системная темы, en/ru i18n, адаптивная навигация (sidebar/rail/bottom tabs).
- Dockerfile и compose.yaml: образ собирается, контейнер запускается и отдаёт /healthz, SPA, admin API и поиск (проверено на macOS, bridge network; SSDP/DLNA в Docker — нет).

## 3. Добавленные страницы

`/` Overview · `/music` Music · `/music/album/:id` · `/music/artist/:id` · `/music/playlist/:owner/:kind`
· `/search` · `/queue` · `/devices` · `/monitoring` · `/settings` · `/now-playing`.
`/admin` теперь редиректит на `/` (API остались под `/admin/*`).

## 4. Компоненты

Layout: `AdminLayout`, `SidebarNav`, `TopBar`, `BottomTabs`.
Player: `MiniPlayer`.
UI: `ToastHost`, `StatusPill`, `CoverArt`, `EmptyState`, `ErrorState`.
Music: `TrackList`, `ItemGrid`.
Composables: `usePlayer` (SSE + общее состояние), `usePolling`, `useTheme`, `useToast`.

## 5. Темы

CSS-переменные в `frontend/src/styles/tokens.css`; `data-theme="light|dark"` на `<html>`.
System/Light/Dark, сохранение в `localStorage.wmb.theme`, реакция на системную тему только в System.
Все размеры в `rem` (исключение: hairline `1px`).

## 6. Используемые API

- Существующие: `/admin/api/status`, `/admin/api/logs`, `/admin/api/logs/clear`,
  `/admin/yandex/search`, `/admin/yandex/resolve`, `/admin/yandex/like|unlike`.
- Новые: `/api/music/{search,liked,albums,artists,playlists,history,wave,discovery,album/:id,artist/:id,playlist/:owner/:kind}`,
  `/api/playback/{state,queue,queue/play,queue/clear,queue/move,queue/:id,play,pause,stop,next,previous,seek,volume,mute,play-index}`,
  `/api/devices`, `/api/devices/discover`, `/api/devices/:id/select`, `/api/events` (SSE), `/healthz`.

## 7. Backend-изменения

- WiiM Controller: SSDP control-point discovery, ручное добавление, AVTransport/RenderingControl.
- Playback State Manager (polling 2–5 с), серверная очередь (persist в `.cache/queue.json`), SSE hub.
- Статическая раздача SPA: строгий порядок маршрутов (API/DLNA до fallback), MIME, cache-control.
- Auth: Basic для `/admin/*` и `/api/*` (если задан пароль); CSRF-проверка Origin/Sec-Fetch-Site для POST.
- `WMB_WIIM_DEVICE`, `WMB_POLL_INTERVAL_MS` в конфиге.

## 8. Новые зависимости

Только frontend (dev/build): `vue`, `vue-router`, `lucide-vue-next`, `vite`, `@vitejs/plugin-vue`,
`vue-tsc`, `vitest`, `typescript`. Обоснование: требование Vue 3 + TS + Vite.
Root TypeScript снижен до 5.x (совместимость с vue-tsc). Runtime-зависимостей Node по-прежнему нет.

## 9. Результаты тестов

- Root: `npm test` → **43/43 PASS**; `npm run typecheck` → PASS.
- Frontend: `vitest` → **8/8 PASS**; `vue-tsc --noEmit` → PASS; `vite build` → PASS.
- API smoke: `/healthz`, devices discover (WiiM Pro найден), `/api/playback/state` (PLAYING, track, volume 66),
  `/api/music/search` (total 3999), `/api/music/liked` (total 2787), queue, SPA `/`, `/queue`, assets, `/device.xml`.
- URL expiry: integration test (upstream 401 → invalidate → re-resolve → 206).

## 9.1. Browser UI/UX testing (chrome-devtools)

Проверены все 8 маршрутов на 1280x800, 1024x600 (7"), 800x480 (7"), 500x844 (phone).

Найдено и исправлено:
- 404 favicon -> добавлен `favicon.svg`;
- горизонтальный скролл на Overview (длинный путь Python) -> `overflow-wrap`/`min-width`;
- мини-плеер уезжал вниз длинной страницы -> app-shell layout (контент скроллится внутри, плеер и навигация закреплены);
- кнопки 28-34px на touch-экранах -> 44px при `pointer: coarse`;
- поиск по вкладкам «Альбомы/Исполнители/Плейлисты» возвращал пусто -> тип передаётся провайдеру;
- заголовки страниц коллекций не отображались -> title передаётся из списка;
- неверный IP устройства принимался 12 с без клиентской проверки -> IPv4-валидация на клиенте и сервере, параллельные пробы (~4 с), `invalid_ip`;
- короткий error-toast -> 8 с;
- громкость показывала старое значение до следующего poll -> немедленное чтение RenderingControl после команды;
- поля формы на Monitoring без `id/name` -> исправлено;
- разнобой контролов (28/34/36/45/48/53px) и сломанная база rem (1rem=15px) -> единая шкала 32/40/44(touch)/56px;
- контраст muted/status цветов ниже AA -> палитры обеих тем скорректированы (проверено 4.62-17.86 light, 5.24-15.99 dark).

Второй проход (паттерны музыкальных приложений): hover-play на обложке трека, меню действий (⋯) с Play/Queue/Like и закрытием по клику вне, тёмный ambient-фон из обложки на Now Playing, кастомный seek-слайдер с заливкой прогресса, «Далее» из очереди, «Показать ещё» в поиске, скелетоны вместо текста загрузки.

Проверено вживую: переключение тем (system/light/dark + сохранение), en/ru, discovery/выбор WiiM, фильтры логов, Play/Pause из мини-плеера (с восстановлением паузы), том-раундтрип, все маршруты без overflow.

## 10. Regression

- DLNA discovery и `/device.xml` — OK после интеграции SPA.
- Web Player Play Now подтверждён по логам: браузер → `POST /api/playback/queue/play` → WiiM запросил FLAC `/yandex/stream/158480148` → `206`.
- Выбранное WiiM-устройство восстанавливается после рестарта (discovery fallback), исправлена утечка close-listener'ов.
- ContentDirectory Browse/Search, media Range/416, stream proxy — покрыты integration-тестами, PASS.
- Real WiiM playback после изменений не перепроверялся полностью (устройство было занято).

## 11. Production build

`frontend/dist`: **284 KB** всего; main JS 137.31 KB (51.05 KB gzip) + lazy page chunks.

## 12. Что осталось / ограничения

- **PARTIAL**: Play Now из Web UI подтверждён; Pause/Next/Previous/Seek/Volume ещё не проверены на устройстве.
- **NOT TESTED**: Docker SSDP/DLNA на Linux host network; Linux ARM64; длительная стабильность; URL expiry на устройстве.
- **BLOCKED**: Khadas VIM2 Max (нет доступа к устройству).
- **PARTIAL**: DLNA Search из UI WiiM Home (не наблюдался).
- Подкасты/аудиокниги, PlayQueue-интеграция, полный discovery-набор Яндекс Музыки — roadmap.
- Rate limiting admin API не реализован.

## 13. Проверки, требующие реального WiiM

- Play/Pause/Next/Previous/Seek/Volume из Web UI.
- Одновременная работа WiiM Home и Web UI.
- FLAC playback после добавления контроллера.
- Рестарт сервера: повторное обнаружение.

## 14. Development

```bash
npm install
npm run dev:web          # Vite на :5173, proxy на Node :8899
node src/main.mjs        # в соседнем терминале
```

## 15. Production build

```bash
npm run build:web        # frontend/dist
node src/main.mjs        # Node раздаёт SPA на /
```

---

```text
Pass:        backend modules, SPA pages, themes, i18n, API smoke, unit/integration tests
Partial:     WiiM command verification, music experience, deployment (Docker untested)
Not tested:  ARM64/Khadas, long stability, URL expiry, large catalogs
Blocked:     Khadas device access
Next:        real-device command matrix, stability runs, Docker verification on Linux
```
