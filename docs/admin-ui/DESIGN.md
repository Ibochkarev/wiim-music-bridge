# Admin UI + Web Player — Design

Статус: предложение (Phase 2). Утверждается владельцем до реализации.
Основание: `docs/product/ARCHITECTURE.md`, `docs/product/WEB-PLAYER.md`, `docs/product/API.md`.

## 1. Принципы

1. **Спокойный музыкальный инструмент**, не SaaS-дашборд: минимум шума, крупные обложки, ясная иерархия.
2. **Правда о состоянии**: UI показывает только подтверждённые данные; неизвестное помечается `Unknown`.
3. **WiiM Home как ориентир**: тёмная/светлая спокойная палитра, карточки, скругления, аккуратные обложки.
4. **Один интерфейс — два сценария**: администрирование и пульт воспроизведения.
5. **Доступность и адаптивность** с первого дня.
6. **Мультиязычность** (en/ru) без раздувания зависимостей.

## 2. Информационная архитектура

```text
WiiM Music Bridge
├── Overview          /                  статус моста, WiiM, сервисы, потоки, события
├── Music             /music             каталог Яндекса (коллекция, discovery, волна)
├── Search            /search            поиск по музыке
├── Queue             /queue             очередь сервера + текущий трек WiiM
├── Devices           /devices           DLNA-сервер и WiiM-рендереры
├── Monitoring        /monitoring        потоки, качество, логи
├── Settings          /settings          внешний вид, сервер (read-only), безопасность, диагностика
└── Now Playing       /now-playing       крупный экран текущего воспроизведения
```

Мини-плеер виден на всех страницах, кроме `/now-playing` (там он развёрнут).

### Навигация

| Устройство | Навигация |
|---|---|
| Desktop (≥1024px) | постоянный sidebar 240px слева |
| Tablet (640–1023px) | collapsible rail (иконки, раскрытие по клику) |
| Mobile (<640px) | top bar (заголовок + actions) + bottom tab bar: Overview, Music, Queue, Devices, More |

`More` открывает sheet со ссылками: Search, Monitoring, Settings.

## 3. Пользовательские сценарии

1. **Управление воспроизведением**: открыть Overview → увидеть текущий трек WiiM → Play/Pause → Next → убедиться, что состояние обновилось.
2. **Поиск и запуск**: Search → «Miyagi» → карточка трека → Play Now / Add to Queue.
3. **Очередь**: Queue → переставить/удалить → Play selected.
4. **Устройства**: Devices → Discover → выбрать WiiM Pro → выбрать вручную IP при необходимости.
5. **Диагностика**: Monitoring → отфильтровать логи по `error` → скопировать сообщение → Clear (с подтверждением).
6. **Проверка потока**: Monitoring → Recent Streams → кодек/битрейт/HTTP status.
7. **Настройка**: Settings → тема System/Light/Dark → язык en/ru.

## 4. Каркас и компоненты

```text
AdminLayout
├── Sidebar / Rail / BottomTabs
├── TopBar (page title, device status, theme toggle, refresh)
├── <router-view/>
├── MiniPlayer (fixed bottom, above bottom tabs on mobile)
└── ToastHost + ConfirmDialog host

UI components
├── Button (primary | secondary | ghost | danger, sm/md)
├── IconButton
├── Card / SectionCard
├── StatTile (label, value, hint, status)
├── StatusPill (ok | info | warning | danger | neutral | unknown)
├── QualityBadge (Lossless Reported | Lossy 320 | Lossy 192 | Unknown | Unavailable)
├── CoverArt (image + fallback с инициалами)
├── SearchField
├── SegmentedControl (theme/language)
├── Tabs
├── TrackRow / TrackCard
├── List (virtualized при >200)
├── DataTable (desktop) → CardList (mobile)
├── ProgressBar / SeekBar
├── VolumeSlider
├── EmptyState / ErrorState / Skeleton
├── LogViewer (filter, search, autoscroll)
├── Toast / ConfirmDialog / Sheet
└── DeviceCard
```

## 5. Экраны

### 5.1 Overview `/`

```text
┌ Overview ──────────────────────────────────────────────┐
│ Bridge Status                       [StatusPill OK]    │
│ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────────┐  │
│ │ Version  │ │ Uptime   │ │ Node     │ │ Python     │  │
│ │ 0.2.0    │ │ 3h 12m   │ │ v24.14.1 │ │ .venv      │  │
│ └──────────┘ └──────────┘ └──────────┘ └────────────┘  │
│                                                        │
│ WiiM / DLNA             Music Services                 │
│ ┌─────────────────────┐ ┌─────────────────────┐        │
│ │ Server running   ✓  │ │ Yandex Music    OK  │        │
│ │ DLNA advertising ✓  │ │ enabled · token ✓   │        │
│ │ Renderer observed ✓ │ │ [Open service →]    │        │
│ │ Playback  Unknown   │ └─────────────────────┘        │
│ └─────────────────────┘                                │
│                                                        │
│ Now / Last requested        Audio Quality              │
│ ┌─────────────────────┐ ┌─────────────────────┐        │
│ │ [cover] title       │ │ FLAC · Lossless     │        │
│ │ artist · album      │ │ Reported            │        │
│ │ 320 kbps · 206      │ │ Sample rate: n/a    │        │
│ └─────────────────────┘ └─────────────────────┘        │
│                                                        │
│ Recent Activity                                        │
│ 06:01 stream requested · 158480148 · 206 · flac-mp4    │
│ 05:59 server started                                   │
└────────────────────────────────────────────────────────┘
```

Данные: `/admin/api/status` (+ `/api/playback/state` после Phase 6, `/api/devices` после Phase 5).

Правила честности:
- `Server running` = HTTP отвечает.
- `DLNA advertising` = `ssdp.running`.
- `Renderer observed` = недавний stream-запрос с IP рендерера (после обогащения диагностики) или discovered device.
- `Playback` = только из WiiM `GetTransportInfo`; иначе `Unknown` / `Unavailable`.
- `Now / Last requested` — это последний запрошенный поток, не «сейчас играет».

### 5.2 Music `/music`

```text
┌ Music ────────────────────────────────────────────────┐
│ [Коллекция] [Discovery] [Моя волна]                    │
│                                                       │
│ Liked Tracks                        [▶ Play] [ + ]    │
│ ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐              │
│ │cov │ │cov │ │cov │ │cov │ │cov │ │cov │              │
│ └────┘ └────┘ └────┘ └────┘ └────┘ └────┘              │
│                                                       │
│ My Playlists                                          │
│ [card] [card] [card] [card]                           │
└───────────────────────────────────────────────────────┘
```

- Вкладки: Коллекция (Liked Tracks/Albums/Artists/Playlists, My Playlists, History),
  Discovery (New Releases, Chart, Made for You), My Wave.
- Drill-down страницы: `/music/album/:id`, `/music/artist/:id`, `/music/playlist/:owner/:kind`.
- Действия на треке: Play Now, Add to Queue, Like/Unlike.
- Пагинация «Load more» по `total`; skeleton при загрузке.
- Пустые разделы скрываются, а не показываются пустыми.

### 5.3 Search `/search`

```text
┌ Search ───────────────────────────────────────────────┐
│ [🔍 Miyagi                             ] [Search]     │
│ [Tracks] [Albums] [Artists] [Playlists]                │
│                                                       │
│ ┌────┐ I Got Love            ♡   [▶] [ + ]            │
│ │cov │ Miyagi & Эндшпиль · I Got Love · 4:36           │
│ └────┘                                                │
└───────────────────────────────────────────────────────┘
```

- Debounce 300 мс или Enter; AbortController отменяет предыдущий запрос.
- Результаты не смешиваются с DLNA-папкой: отдельная подпись «Search in admin does not change the WiiM Home folder» — **только если** это правда. Сейчас `/admin/yandex/search` меняет query папки, поэтому честная подпись: «This query also becomes the `Search: <query>` folder in WiiM Home».
- Like/Unlike: оптимистичное обновление запрещено; состояние после ответа сервера.

### 5.4 Queue `/queue`

```text
┌ Queue ────────────────────────────────────────────────┐
│ Сейчас на WiiM:  snake · skyfall beats · PLAYING       │
│ ───────────────────────────────────────────────────   │
│ Очередь WiiM Music Bridge                 [Clear]      │
│ 1 ≡ [cov] Трек A · Исполнитель           ▶  ✕         │
│ 2 ≡ [cov] Трек B · Исполнитель             ✕         │
└───────────────────────────────────────────────────────┘
```

- Раздел «Сейчас на WiiM» (факт) и «Очередь сервера» (намерение) визуально разделены.
- Drag&drop — опционально; v1: кнопки вверх/вниз + remove.
- Clear с подтверждением.

### 5.5 Devices `/devices`

```text
┌ Devices ──────────────────────────────────────────────┐
│ DLNA Media Server            [StatusPill Advertising] │
│ Name: WiiM Music Bridge · http://192.0.2.10:8899       │
│ SSDP last notify: 06:01:12                             │
│                                                       │
│ WiiM Devices                     [Discover] [+ Add IP]│
│ ┌───────────────────────────────────────────────────┐ │
│ │ ● Медиа комната · WiiM Pro Receiver · 192.0.2.20  │ │
│ │   online · selected                              │ │
│ └───────────────────────────────────────────────────┘ │
│ Advanced details ▸ (device.xml, AVTransport URL)      │
└───────────────────────────────────────────────────────┘
```

- Только реальные данные: discovered renderers, selected device, server SSDP.
- Нет фиктивной карточки WiiM, если устройство не найдено: `No WiiM renderer discovered` + инструкция.
- Ручное добавление: поле IP, валидация, ошибка `Could not read description.xml`.

### 5.6 Monitoring `/monitoring`

```text
┌ Monitoring ───────────────────────────────────────────┐
│ Uptime 3h · Node v24 · Python ok · SSDP running        │
│                                                       │
│ Recent Streams                                        │
│ Time   Track        Codec      Bitrate  HTTP  Range    │
│ 06:01  158480148    flac-mp4   —        206   0-        │
│                                                       │
│ Logs [level ▾] [search…] [Clear]                       │
│ ┌───────────────────────────────────────────────────┐ │
│ │ 06:01:02 INFO  [YAX] resolved track=...           │ │
│ └───────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────┘
```

- Таблица потоков на desktop → карточки на mobile.
- Логи: фильтр по уровню, поиск, пауза автообновления, autoscroll только у нижней границы, подтверждение очистки.
- Polling: streams 5 с, logs 5 с, overview 10 с; пауза при `document.hidden`.
- Stale-индикатор при ошибке.

### 5.7 Settings `/settings`

```text
┌ Settings ─────────────────────────────────────────────┐
│ Appearance   (System) (Light) (Dark)   Language (EN)(RU)│
│ Server       Friendly name, base URL, port  [read-only]│
│ Security     Basic auth: enabled/disabled · hint        │
│ Diagnostics  version, Node, Python, links to endpoints │
└───────────────────────────────────────────────────────┘
```

- Настройки, которые backend не умеет сохранять, показываются read-only с инструкцией «set in .env».
- Никакого фиктивного Save.

### 5.8 Now Playing `/now-playing`

- Крупная обложка (max 420px), title/artist/album, источник.
- Play/Pause/Stop, Previous/Next, SeekBar с временем, Like.
- QualityBadge + codec/bitrate (только факты).
- Volume/mute, если подтверждено.
- Device selector chip.

## 6. Мини-плеер

```text
┌────────────────────────────────────────────────────────┐
│ [cov] Title                  ◀◀   ▶/⏸   ▶▶   0:42 ──── │
│       Artist · Lossless Reported                       │
└────────────────────────────────────────────────────────┘
```

- Fixed bottom; на mobile над bottom tabs.
- Клик по треку → `/now-playing`.
- Offline: бейдж `WiiM offline`, кнопки disabled.
- Никаких `<audio>`-элементов.

## 7. Design tokens

### 7.1 Цвета (Light)

```css
--color-background: #f7f7f9;
--color-surface: #ffffff;
--color-surface-secondary: #f0f0f4;
--color-surface-hover: #ebebf1;
--color-border: #e2e2ea;
--color-text-primary: #17171c;
--color-text-secondary: #55555f;
--color-text-muted: #6f6f7a;
--color-accent: #6d5df6;
--color-accent-hover: #5b4be0;
--color-accent-contrast: #ffffff;
--color-success: #0b7d57;
--color-warning: #8f6414;
--color-danger: #c53030;
--color-info: #2b6cb0;
```

### 7.2 Цвета (Dark)

```css
--color-background: #101014;
--color-surface: #17171d;
--color-surface-secondary: #1e1e26;
--color-surface-hover: #262630;
--color-border: #2c2c38;
--color-text-primary: #f2f2f7;
--color-text-secondary: #b3b3c0;
--color-text-muted: #8a8a98;
--color-accent: #9b8cff;
--color-accent-hover: #b0a4ff;
--color-accent-contrast: #14121f;
--color-success: #34d399;
--color-warning: #fbbf24;
--color-danger: #f87171;
--color-info: #60a5fa;
```

Контраст проверен в браузере: light 4.62–17.86, dark 5.24–15.99 для всех текстовых/статусных пар; основной текст ≥ 4.5:1 на surface; статусные цвета используются в паре с текстом/иконкой, не только цветом.

### 7.3 Типографика

```css
--font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
--font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

--text-xs: 12px;  --leading-xs: 16px;
--text-sm: 13px;  --leading-sm: 18px;
--text-md: 15px;  --leading-md: 22px;
--text-lg: 18px;  --leading-lg: 26px;
--text-xl: 22px;  --leading-xl: 30px;
--text-2xl: 28px; --leading-2xl: 36px;
```

Заголовки страниц — `--text-2xl` (mobile `--text-xl`); секции `--text-lg`; body `--text-md`; метаданные `--text-sm`; технические значения — `--font-mono`.

Правило единиц: все размеры в CSS задаются в `rem` (1rem = 16px); единственное исключение — hairline-границы `1px`.

### 7.4 Spacing / radius / elevation / motion

```css
--space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px;
--space-5: 20px; --space-6: 24px; --space-8: 32px; --space-10: 40px; --space-16: 64px;

--radius-sm: 6px; --radius-md: 10px; --radius-lg: 14px; --radius-xl: 20px; --radius-full: 999px;

--shadow-sm: 0 1px 2px rgb(0 0 0 / 0.06);
--shadow-md: 0 4px 16px rgb(0 0 0 / 0.08);

--motion-fast: 120ms; --motion-base: 180ms;
--ease-standard: cubic-bezier(0.2, 0, 0, 1);

--sidebar-width: 240px; --rail-width: 72px; --mini-player-height: 72px; --bottom-tabs-height: 56px;
```

### 7.5 Темы

- `data-theme="light" | "dark"` на `<html>`; при `system` подставляется результат `prefers-color-scheme`.
- Сохранение в `localStorage` (`wmb.theme`).
- Слушатель `matchMedia('(prefers-color-scheme: dark)')` активен только в режиме System.
- Все компоненты используют только токены (запрещены литеральные цвета).

## 8. Состояния (для каждого экрана)

| Состояние | Отображение |
|---|---|
| Loading | skeleton-карточки/строки, без layout shift |
| Success | данные |
| Empty | иконка + текст + действие (например, «Search for music») |
| Error | ErrorState: сообщение, Retry, время последней попытки |
| Stale | последние данные + бейдж `stale · 12s ago` |
| Offline | бейдж `Offline`, команды disabled |
| Disabled | причина рядом (tooltip/подпись) |
| Updating | inline spinner на кнопке, без оптимистичной подмены состояния |

## 9. Адаптивность

| Breakpoint | Layout |
|---|---|
| `<640px` (mobile) | 1 колонка, bottom tabs, карточки вместо таблиц, мини-плеер над табами |
| `640–1023px` (tablet) | rail-навигация, 2 колонки, компактные таблицы |
| `≥1024px` (desktop) | sidebar, доска из 2–4 колонок, полноценные таблицы |

Без горизонтальной прокрутки; touch-target ≥ 44×44px.

## 10. Доступность

- Landmarks (`nav`, `main`, `header`), заголовки по уровням, skip-link.
- `focus-visible` кольцо 2px accent + offset.
- Иконки-кнопки с `aria-label`; статусы текстом, не только цветом.
- Клавиатура: Tab, Enter/Space, Esc закрывает диалоги; focus trap в dialogs.
- `prefers-reduced-motion` отключает переходы.
- Контраст 4.5:1 (текст) / 3:1 (крупные элементы).

## 11. Мультиязычность (i18n)

- `en` (fallback) и `ru`; словари в `src/i18n/`, ключи типизированы.
- Определение: localStorage → `navigator.language` → `en`; переключение в Settings.
- Не переводятся: названия треков/исполнителей, trackId, URI, коды ошибок.
- Даты/числа через `Intl`.
- Язык DLNA-контейнеров задаётся отдельно (`WMB_LANGUAGE` на backend).

## 12. Маппинг данных (без фиктивных полей)

| UI | Источник | Примечание |
|---|---|---|
| Version, uptime, node, python | `/admin/api/status` | |
| SSDP state | `ssdp.running`, `lastNotifyAt` | |
| Provider state | `yandex.enabled`, `stats` | |
| Recent streams | `recentStreams` | track title/artist появится после обогащения диагностики |
| Audio quality | `codec`, `bitrate` | sample rate/bit depth не показываем без подтверждения |
| Logs | `/admin/api/logs` | |
| Search results | `/admin/yandex/search` | |
| Like | `/admin/yandex/like|unlike` | |
| WiiM current track | `/api/playback/state` (Phase 6) | до этого — `Unavailable` |
| Devices | `/api/devices` (Phase 5) | |

## 13. Что осознанно не делаем

- Собственный музыкальный плеер в браузере.
- Фиктивные карточки устройств/«Connected».
- Редактирование `.env`-настроек из UI, пока backend не умеет безопасно сохранять.
- Мультирум, пользователи/роли, drag&drop в v1.
- Тяжёлые UI-фреймворки и внешние шрифты.

## 14. Acceptance criteria дизайна

- Все 8 экранов описаны, включая состояния.
- Обе темы покрывают каждый компонент.
- Каждый виджет имеет реальный источник данных (таблица §12).
- Адаптивность и доступность заложены.
- i18n предусмотрен.
- Нет фиктивных функций и данных.
