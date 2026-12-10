# Release Readiness

Дата: 2026-12-10
Версия: 0.2.0 (main)
Рекомендуемая версия сейчас: **pre-release**, не `1.0.0`.

## Статус

| Область | Статус | Комментарий |
|---|---|---|
| DLNA discovery | PASS | WiiM Home видит сервер |
| Browse каталога | PASS | root/collection/albums/artists/playlists/history/discovery |
| Search | PARTIAL | SOAP Search работает (curl, тесты); UI WiiM Home Search не наблюдался |
| Liked Tracks | PASS | hardware |
| Playlists | PASS | свои и любимые, персональные |
| Albums / Artists | PASS | hardware (альбом/плейлист) |
| My Wave | PARTIAL | динамический батч; feedback/next не реализованы |
| MP3 playback | PASS | hardware |
| FLAC playback | PASS | hardware (на слух) |
| Next / Previous | PASS | hardware |
| Pause / Resume | PASS | hardware |
| Seek | PASS | hardware |
| URL expiration | PARTIAL | реализовано + unit; на устройстве не воспроизведено |
| Network errors | PARTIAL | таймауты/abort есть; стресс-тест не проводился |
| Restart recovery | PARTIAL | UUID переживает рестарт; повторное обнаружение WiiM не тестировалось |
| Long-running stability | NOT TESTED | |
| Large catalogs (1k/10k) | NOT TESTED | |
| Linux x64 | PARTIAL | CI (ubuntu-latest) гоняет тесты; ручной установки не было |
| Linux ARM64 / Khadas VIM2 Max | NOT TESTED | нет устройства |
| Secrets | PASS | `.env` 600, не в git, не логируется |
| Admin security | PARTIAL | Basic auth опционален; rate limit/CSRF нет |
| Auto tests | PARTIAL | 26 тестов (unit + integration) |
| Docs | PASS | README EN/RU, installation, configuration, security, troubleshooting |
| CI | PASS | GitHub Actions green (Node 22/24, Python, secrets check) |
| License | **BLOCKED** | не выбрана владельцем (MIT / Apache-2.0 / GPL-3.0) |

## Блокеры для 1.0.0

1. **Лицензия** не выбрана → нет `LICENSE`, нет поля в `package.json`.
2. Чистая установка по документации не проверена на новой машине.
3. Linux ARM64 (Khadas VIM2 Max) не проверен.
4. Истечение подписанного URL и восстановление после потери сети не проверены на устройстве.
5. Длительные прогоны и большие каталоги не проверены.
6. DLNA Search из UI WiiM Home не доказан (может быть ограничением приложения).

## Можно ли публиковать репозиторий

Да, как **pre-release / proof of concept**: секретов в истории нет (проверка CI + `.env` игнорируется), документация и тесты есть. Нельзя объявлять `1.0.0`, пока не закрыты блокеры 1–5.

## Проверки перед тегированием 1.0.0

```bash
npm run typecheck
npm test
gh run list --limit 5          # CI green
git status --short            # clean
git grep -nE 'y0_[A-Za-z0-9_-]{20,}'   # no tokens
```
