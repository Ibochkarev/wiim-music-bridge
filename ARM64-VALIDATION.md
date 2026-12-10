# ARM64 Validation

Дата: 2026-12-10
Окружение: macOS arm64; Docker Desktop 29.7.2 (Linux VM на arm64); BuildKit 0.32.2.

## Что проверено

| Проверка | Метод | Результат |
|---|---|---|
| Node.js runtime (arm64) | образ `node:24-bookworm-slim` для linux/arm64 | PASS |
| Python runtime | `python3` из Debian bookworm в образе | PASS |
| npm зависимости | frontend-сборка в multi-stage build | PASS |
| Python зависимости (`yandex-music`) | `pip install -r requirements.txt` в образе | PASS |
| Нативные модули | нет (Node-код на встроенных модулях) | NOT APPLICABLE |
| ffmpeg/ffprobe | не используются в runtime path | NOT APPLICABLE |
| Docker image `linux/arm64` | `docker buildx build --platform linux/arm64` | PASS |
| Запуск backend | контейнер стартует | PASS |
| Health API | `GET /healthz` → `{"ok":true,"version":"0.2.0"}` | PASS |
| Web UI (SPA) | `GET /` → 200 | PASS |
| SSDP multicast | `[SSDP] NOTIFY alive sent` в логах контейнера | PASS (в пределах контейнера) |
| HTTP streaming | не проверялся в этом прогоне | NOT TESTED |
| Python adapter | не вызывался (нет токена в тестовом прогоне) | NOT TESTED |
| DLNA discovery из WiiM Home | на macOS Docker сеть не показательна | NOT TESTED |

Команды:

```bash
docker buildx build --platform linux/arm64 -f deploy/Dockerfile -t wiim-music-bridge:arm64 --load .
docker run -d --name wmb-arm64 --platform linux/arm64 -p 8903:8899 -e WMB_CACHE_DIR=/data wiim-music-bridge:arm64
curl -s http://127.0.0.1:8903/healthz
```

## Интерпретация

Docker Desktop на Apple Silicon запускает arm64 Linux VM, поэтому образ arm64
исполнялся нативно по архитектуре (не через QEMU), но это **не** реальное ARM-устройство
с другой платформой (SoC, ядро, сеть). Успешный запуск доказывает совместимость пользовательского
пространства (Node/Python/зависимости/статика), но не проверяет SSDP/DLNA в реальной сети
и производительность на слабом ARM-хосте.

## Поддерживаемая ARM64-конфигурация (предварительно)

- Linux ARM64, Node.js >= 22, Python 3.10+.
- multicast UDP 1900 в локальной сети (как и для x64).
- Реальный ARM64-хост: **NOT TESTED**.

## Что осталось

- Реальный запуск на ARM64-хосте (Raspberry Pi / Khadas / другой) с WiiM в той же сети.
- Проверка DLNA discovery и воспроизведения.
- Khadas VIM2 Max — отдельный аудит: `KHADAS-AUDIT.md` (BLOCKED без доступа к устройству).
