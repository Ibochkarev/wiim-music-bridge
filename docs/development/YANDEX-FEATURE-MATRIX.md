# Yandex Music Feature Matrix

Статус: initial (Stage 3). Каждая строка должна быть подтверждена реальным API/устройством, а не только наличием метода в библиотеке.

Статусы: `IMPLEMENTED`, `IMPLEMENTED_WITH_LIMITATIONS`, `INVESTIGATING`, `NOT_SUPPORTED_BY_API`, `NOT_SUPPORTED_BY_DLNA`, `DEFERRED`, `NOT_TESTED`.

## Проверено в этой итерации (реальный аккаунт)

| Группа | Функция | API (yandex-music 3.2.3) | Статус | Примечание |
|---|---|---|---|---|
| Collection | Liked Tracks | `users_likes_tracks` + `tracks` | IMPLEMENTED | Пагинация через adapter offset/limit; total из API |
| Collection | Liked Albums | `users_likes_albums` | IMPLEMENTED | 123 у тестового аккаунта |
| Collection | Liked Artists | `users_likes_artists` | IMPLEMENTED | 223 |
| Collection | Liked Playlists | `users_likes_playlists` | IMPLEMENTED | 29 |
| Collection | My Playlists | `users_playlists_list` | IMPLEMENTED | 31 |
| Playlists | Playlist tracks | `users_playlists` + `fetch_tracks` | IMPLEMENTED | Пагинация по шорт-листу + batch `tracks` |
| Albums | Album tracks | `albums_with_tracks` | IMPLEMENTED | `volumes` в 3.2.3 — список списков треков |
| Artists | Popular tracks | `artists_tracks` | IMPLEMENTED | page/page_size |
| Search | Track search | `search(type_='track')` | IMPLEMENTED | Контейнер `Search: <query>` + SOAP Search |
| Streaming | Resolve + FLAC (library file-info) | `tracks_file_info` | IMPLEMENTED | `Lossless Reported`; MP3 fallback. Ручная подпись заменена штатным методом библиотеки (2026-12-11, эквивалентность проверена вживую); `transport=raw`, `encraw` не используется |
| Streaming | MP3 320/192 | `get_download_info` | IMPLEMENTED | |
| Likes | Like/unlike операции | `users_likes_tracks_add/remove` | IMPLEMENTED | Через admin endpoints `POST /admin/yandex/like|unlike?id=` и страницу `/admin`; в DLNA UI недоступно |

## Не реализовано пока (исследование API доступно)

| Группа | Функция | API | Статус | Примечание |
|---|---|---|---|---|
| Search | Albums/Artists/Playlists/Podcasts in Search | `search(type_=...)` | DEFERRED | Сначала DLNA Search capabilities протокол |
| Artists | Discography / albums | `artists_direct_albums` | DEFERRED | |
| Albums | Album metadata / similar | `albums_with_tracks`, `albums_similar_entities` | DEFERRED | |
| Discovery | New Releases | `new_releases` | IMPLEMENTED | 100 альбомов; открываются как `yandex:album:<id>` |
| Discovery | Chart | `chart` | IMPLEMENTED | Плейлист чарта, 100 треков |
| Discovery | Personal playlists / Плейлист дня | `landing(['personalplaylists'])` | IMPLEMENTED | `yandex:personal`: Дежавю, Мой 2026, Премьера, Тайник, Плейлист дня |
| Discovery | Genres | `genres` | INVESTIGATING | 36 жанров, но контент жанра требует landing-блоков |
| Discovery | Feed | `feed` | INVESTIGATING | Структура не разобрана |
| My Wave | Rotor stations / sessions / feedback | `rotor_session_new/tracks`, `rotor_session_feedback_*` | IMPLEMENTED_WITH_LIMITATIONS | Сессия персистится адаптером (`.cache/yandex-wave-session.json`, права 600), legacy `rotor_station_tracks` — fallback; feedback `started/finished/skip` от реальных переходов воспроизведения в Node.js, дедуппликация с обеих сторон. Проверено вживую на WiiM Pro: started/skip; finished — по эвристике естественного конца (см. YANDEX-AUDIT) |
| History | Recently played | `music_history` | IMPLEMENTED | 211 записей у тестового аккаунта; вложенная структура `MusicHistoryTab -> MusicHistoryGroup -> tracks[]`, треки добираются batch-запросом |
| Podcasts | Catalog/episodes | `podcasts` | DEFERRED | P2 |
| Audiobooks | Catalog/chapters/progress | библиотека | DEFERRED | P2 |
| Lyrics | Text | `tracks_lyrics` | NOT_SUPPORTED_BY_DLNA | Нет представления в DLNA-каталоге |
| Clips/video | Video content | `clips` | NOT_SUPPORTED_BY_DLNA | Не аудио-треки |
| Cross-device progress | Audiobook/podcast resume | API | DEFERRED | Требует записи прогресса |

## Ограничения, зафиксированные фактами

- Renderer `actualQuality` пустой; `Lossless Verified` не используется.
- Наличие FLAC индивидуально для трека; fallback на MP3 320/192.
- Ynison исследован (2026-12-11): websocket-протокол состояния устройств, требует extras `yandex-music[ynison]`; второй control plane рядом с DLNA не даёт пользы — в основной путь не внедряется. См. `YANDEX-AUDIT-2026-12-11.md`.
- Неофициальные API могут меняться; адаптер изолирован в `scripts/yandex_adapter.py`.
- DLNA Search из UI WiiM Home не наблюдался; протокол нужно проверять отдельно с непустым `SearchCaps`.
