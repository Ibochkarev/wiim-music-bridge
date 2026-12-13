# Yandex Music Feature Matrix

Актуально на 2026-12-13 (код 0.5.1+). Каждая строка подтверждена реальным API/устройством, а не только наличием метода в библиотеке.

Статусы: `IMPLEMENTED`, `IMPLEMENTED_WITH_LIMITATIONS`, `INVESTIGATING`, `NOT_SUPPORTED_BY_API`, `NOT_SUPPORTED_BY_DLNA`, `DEFERRED`, `NOT_TESTED`.

## Проверено в этой итерации (реальный аккаунт)

| Группа | Функция | API (yandex-music 3.2.3) | Статус | Примечание |
|---|---|---|---|---|
| Collection | Liked Tracks | `users_likes_tracks` + `tracks` | IMPLEMENTED | Пагинация через adapter offset/limit; total из API |
| Collection | Liked Albums | `users_likes_albums` | IMPLEMENTED | total из API |
| Collection | Liked Artists | `users_likes_artists` | IMPLEMENTED | total из API |
| Collection | Liked Playlists | `users_likes_playlists` | IMPLEMENTED | total из API |
| Collection | My Playlists | `users_playlists_list` | IMPLEMENTED | total из API |
| Playlists | Playlist tracks | `users_playlists` + `fetch_tracks` | IMPLEMENTED | Пагинация по шорт-листу + batch `tracks` |
| Albums | Album tracks | `albums_with_tracks` | IMPLEMENTED | `volumes` в 3.2.3 — список списков треков |
| Artists | Popular tracks | `artists_tracks` | IMPLEMENTED | page/page_size |
| Search | Track search | `search(type_='track')` | IMPLEMENTED | Контейнер `Search: <query>` + SOAP Search |
| Streaming | Resolve + FLAC (library file-info) | `tracks_file_info` | IMPLEMENTED | `Lossless Reported`; MP3 fallback. Ручная подпись заменена штатным методом библиотеки (2026-12-11, эквивалентность проверена вживую); `transport=raw`, `encraw` не используется |
| Streaming | MP3 320/192 | `get_download_info` | IMPLEMENTED | |
| Likes | Like/unlike операции | `users_likes_tracks_add/remove` | IMPLEMENTED | Backend: `POST /admin/yandex/like|unlike?id=`; тоггл в Web UI (Music/Search/Now Playing); в DLNA UI недоступен |

## Не реализовано пока (исследование API доступно)

| Группа | Функция | API | Статус | Примечание |
|---|---|---|---|---|
| Search | Albums/Artists/Playlists в Web UI поиске | `search(type_=...)` | IMPLEMENTED | Вкладки типов в `/search` и `/api/music/search?type=...`; Podcasts в поиске Яндекса нет |
| Artists | Discography / albums | `artists_direct_albums` | DEFERRED | |
| Albums | Album metadata / similar | `albums_with_tracks`, `albums_similar_entities` | DEFERRED | |
| Discovery | New Releases | `new_releases` | IMPLEMENTED | 100 альбомов; открываются как `yandex:album:<id>` |
| Discovery | Chart | `chart` | IMPLEMENTED | Плейлист чарта, 100 треков |
| Discovery | Personal playlists / Плейлист дня | `landing(['personalplaylists'])` | IMPLEMENTED | `yandex:personal`: Дежавю, Мой 2026, Премьера, Тайник, Плейлист дня |
| Discovery | Genres | `genres` | IMPLEMENTED | Дерево жанров в Web UI Discovery и DLNA; playable-поджанры ведут на wave-станции, остальные скрыты |
| Discovery | Feed | `feed` | INVESTIGATING | Структура не разобрана |
| My Wave | Rotor stations / sessions / feedback | `rotor_session_new/tracks`, `rotor_session_feedback_*` | IMPLEMENTED_WITH_LIMITATIONS | Сессия персистится адаптером (`.cache/yandex-wave-session.json`, права 600), legacy `rotor_station_tracks` — fallback; feedback `started/finished/skip` от реальных переходов воспроизведения в Node.js, дедупликация с обеих сторон. Проверено на WiiM Pro: started/skip; finished — по эвристике естественного конца |
| History | Recently played | `music_history` | IMPLEMENTED | Вложенная структура `MusicHistoryTab -> MusicHistoryGroup -> tracks[]`; треки добираются batch-запросом |
| Podcasts | Catalog/episodes | `podcasts` | DEFERRED | P2 |
| Audiobooks | Catalog/chapters/progress | `search(type_='podcast')`, `albums_with_tracks` | IMPLEMENTED_WITH_LIMITATIONS | Аудиокниги Яндекса — podcast-альбомы, главы — треки MP3 192 (lossless нет); поиск: Web UI вкладка «Аудиокниги» + DLNA Search; прогресс не сохраняется |
| Lyrics | Text | `tracks_lyrics` | NOT_SUPPORTED_BY_DLNA | Нет представления в DLNA-каталоге |
| Clips/video | Video content | `clips` | NOT_SUPPORTED_BY_DLNA | Не аудио-треки |
| Cross-device progress | Audiobook/podcast resume | API | DEFERRED | Требует записи прогресса |

## Ограничения, зафиксированные фактами

- Renderer `actualQuality` пустой; `Lossless Verified` как статус трека не используется (для lossless-станций поле качества — по пробе потока).
- Наличие FLAC индивидуально для трека; fallback на MP3 320/192.
- Ynison исследован (2026-12-11): websocket-протокол состояния устройств, требует extras `yandex-music[ynison]`; второй control plane рядом с DLNA не даёт пользы — в основной путь не внедряется.
- Неофициальные API могут меняться; адаптер изолирован в `scripts/yandex_adapter.py`.
- DLNA Search из UI WiiM Home не наблюдался; протокол нужно проверять отдельно с непустым `SearchCaps`.
