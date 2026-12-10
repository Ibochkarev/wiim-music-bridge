# Deployment Options

Статус: предложение (Phase 1). Все способы равноправны; Docker не обязателен, native не устаревает.
Проверено на 2026-12-10: native macOS + CI Linux x64; Docker image собирается и контейнер работает (macOS, bridge network). SSDP/DLNA в Docker на Linux ещё не проверялись; ARM64 не проверялся.

## 1. Варианты

| Вариант | Кому | Статус |
|---|---|---|
| Quick Start: Docker Compose | новым пользователям Linux | план, требуется проверка SSDP |
| Native: Node.js + Python | macOS, Linux, разработка | работает на macOS |
| systemd (native) | постоянный сервер Linux | unit есть, установка документирована |
| Platform Guides | Khadas VIM2 Max, Raspberry Pi и др. | Khadas — аудит нужен; RPi не проверялся |

## 2. Требования

- Node.js >= 22 (сервер), Python 3.10+ (адаптер).
- Локальная сеть: UDP 1900 multicast `239.255.255.250`, HTTP-порт (default 8899) доступен WiiM и браузеру.
- Без обязательной базы данных, без обязательного NAS.
- Секреты: `.env` (`YANDEX_MUSIC_TOKEN`, опционально `WMB_ADMIN_PASSWORD`).

## 3. Native install

См. `docs/installation.md`:

```bash
git clone https://github.com/Ibochkarev/wiim-music-bridge.git
cd wiim-music-bridge
npm ci
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env   # токен
npm start
```

Frontend production-сборка (`frontend/dist`) раздаётся тем же Node-сервером; для пользователя
это одна команда запуска. Для чистой установки сборка frontend либо включается в релизный
архив, либо выполняется `npm --prefix frontend ci && npm --prefix frontend run build`
(решение по поставке — за владельцем; Vite build не требует устройства).

## 4. systemd

`deploy/wiim-music-bridge.service`:

- пользователь `wiim`, `WorkingDirectory=/opt/wiim-music-bridge`;
- `EnvironmentFile=/etc/wiim-music-bridge/wiim-music-bridge.env` (600);
- `Restart=on-failure`, `KillSignal=SIGTERM`;
- hardening (`ProtectSystem=strict`, `ReadWritePaths` для `.cache`).

## 5. Docker / Compose

Планируемые файлы: `deploy/Dockerfile`, `deploy/compose.yaml`, `.dockerignore`.

### Dockerfile (multi-stage)

1. Stage `frontend`: Node 24, `npm ci && npm run build` в `frontend/`.
2. Stage `deps`: `pip install -r requirements.txt` в venv.
3. Stage `runtime`: Node LTS (22/24), копия `src/`, `scripts/`, `frontend/dist`, venv, non-root пользователь.

### Сеть (важно)

- **Linux host: `network_mode: host`** — рекомендуется: SSDP multicast и доступ WiiM к
  HTTP-потоку работают как при нативной установке.
- Bridge-сеть с `-p` не решает multicast discovery; WiiM может не увидеть сервер.
- **Docker Desktop (macOS/Windows)**: host networking не эмулируется полноценно; SSDP/multicast
  и доступ renderer к потоку не гарантируются. Документировать как «для разработки API/UI,
  не для проверки DLNA»; для DLNA использовать native.
- Никогда не подставлять IP контейнера в DIDL media URL: URL строится из `WMB_ADVERTISE_IP`
  (LAN-адрес хоста).
- Порт 1900 на хосте может быть занят другим UPnP-сервисом; при host network это общий стек.
- SSDP слушает UDP 1900 (<1024): нужен `cap_add: [NET_BIND_SERVICE]` (или непривилегированный
  порог `net.ipv4.ip_unprivileged_port_start=0` на хосте).

### Volumes

```yaml
volumes:
  - ./data:/data        # .cache (UUID), queue.json, будущие настройки
env_file: .env
```

### Healthcheck

`GET /healthz` → `200 {"ok":true,"version":"..."}` (без auth, без секретов; только локальный
статус). `healthcheck: curl -fsS http://127.0.0.1:8899/healthz`.

### Compose (ориентир)

```yaml
services:
  wiim-music-bridge:
    build: { context: .., dockerfile: deploy/Dockerfile }
    network_mode: host            # Linux
    env_file: .env
    volumes: [ "./data:/data" ]
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://127.0.0.1:8899/healthz"]
      interval: 30s
      timeout: 5s
      retries: 3
```

### Обновление

```bash
git pull
docker compose build
docker compose up -d
```

## 6. Khadas VIM2 Max (Phase 10, после согласования)

Текущая информация: ранее использовался с LibreELEC. Не предполагаем, что это подходящая ОС
для постоянного Node/Python-сервиса.

План read-only аудита (нужен доступ к устройству):

```bash
uname -a; uname -m           # архитектура (arm64/armv7)
cat /etc/os-release
free -h; df -h
ip -4 addr; ip maddr show
node --version 2>/dev/null; python3 --version
```

Возможные варианты (решение после аудита):
1. Оставить LibreELEC и запускать контейнер (если доступен Docker addon; проверить multicast).
2. Установить совместимый Linux (Armbian/Ubuntu Khadas) — только с явного разрешения владельца.
3. Использовать другую плату.

Никаких прошивок/изменений ОС и данных без разрешения.

## 7. Synology / NAS

Не используется как обязательная часть. Не устанавливать приложения/контейнеры на NAS, не менять
разделы, права и данные без отдельного согласования.

## 8. Матрица платформ

| Платформа | Native | Docker | Статус |
|---|---|---|---|
| macOS arm64 | да | ограниченно (без DLNA) | проверено native |
| Linux x64 | да | host network | CI-тесты; ручная установка — план |
| Linux ARM64 (Khadas) | аудит | аудит | NOT TESTED |
| Raspberry Pi | аудит | аудит | NOT TESTED |
| Windows | не заявлено | ограниченно | вне 1.0 |

## 9. Документация

- `docs/installation.md` — native/systemd.
- `docs/deployment/DEPLOYMENT-OPTIONS.md` (этот файл) — варианты и ограничения.
- Quick Start (Docker) и Platform Guides добавляются в Phase 9/11.
