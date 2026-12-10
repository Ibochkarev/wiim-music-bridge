# Test Report

Дата: 2026-12-10
Версия: 0.2.0 (main)
Окружение: macOS arm64, Node.js 24.14.1, Python 3.14.5 (`yandex-music 3.2.3`)
Оборудование: WiiM Pro (LAN), WiiM Home на iPhone

## Автоматические тесты

| Набор | Количество | Результат |
|---|---|---|
| Unit: DIDL/XML escaping, Range-парсер, Search criteria, upstream allowlist, queue, player, static handler | 22 | PASS |
| Integration: adapter client (dedup, cancel, retry) | 4 | PASS |
| Integration: rate limiting и class-based Search | 2 | PASS |
| Integration: HTTP/DLNA (descriptions, Browse, Search, Range/416, stream proxy, invalid id, URL refresh, HTTPS split) | 8 | PASS |
| Integration: streaming stability (100 sequential, 10 concurrent, aborted clients) | 3 | PASS |
| Integration: large catalog (10k items: Browse pages + Search pagination) | 2 | PASS |
| `tsc --noEmit` (JSDoc types) | — | PASS |
| `node --check` всех модулей | — | PASS |

Запуск: `npm test`, `npm run typecheck`.

Deployment checks (2026-12-10): Docker image собирается и контейнер отдаёт `/healthz`, SPA,
admin API и поиск; `docker compose config` валиден. Чистая установка из `git archive`
(`npm ci`, venv + pip, frontend build, запуск) — PASS. SSDP/DLNA внутри Docker на Linux и
ARM64 не проверялись.
Frontend: `npm run test -w wiim-music-bridge-web` (vitest, 8 тестов).

## Ручные тесты (WiiM Pro + WiiM Home)

| Сценарий | Результат |
|---|---|
| Обнаружение сервера в Home Music Share | PASS |
| Открытие каталога | PASS |
| Воспроизведение MP3 | PASS |
| Воспроизведение FLAC | PASS |
| Liked Tracks | PASS |
| Next / Previous | PASS |
| Pause / Resume | PASS |
| Seek | PASS |
| Альбомы/плейлисты/персональные плейлисты в каталоге | PASS |

## NOT TESTED

- Длительная стабильность (многочасовые прогоны).
- Истечение подписанного URL на реальном устройстве.
- Большие каталоги (1000/10000 элементов).
- Потеря сети и восстановление.
- Khadas VIM2 Max / Linux ARM64.
- ContentDirectory `Search` из UI WiiM Home (WiiM запрашивал capabilities, но Search не отправлял).

## Известные ограничения

- Renderer не подтверждает декодированный формат → `Lossless Reported`, не Verified.
- `protocolInfo` консервативный `audio/mpeg` при реальном MIME в HTTP.
- Подкасты/аудиокниги не реализованы.
