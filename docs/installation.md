# Installation

Поддерживаемые платформы: Linux x64 / ARM64 (основные), macOS (разработка). Windows не входит в 1.0.
Требования: Node.js >= 22, Python 3.10+.

## 1. Быстрая установка (из исходников)

```bash
git clone https://github.com/Ibochkarev/wiim-music-bridge.git
cd wiim-music-bridge

npm ci                       # или npm install
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

cp .env.example .env
# отредактировать .env: YANDEX_MUSIC_TOKEN=...
```

Токен Яндекс Музыки: см. `docs/configuration.md`. В чат/логи он не выводится.

## 2. Запуск

```bash
node src/main.mjs
# или
npm start
```

Полезные параметры:

```text
--host <ip>            bind-адрес (default 0.0.0.0)
--advertise-ip <ip>    LAN-IP для DLNA (default: авто)
--port <port>          HTTP-порт (default 8899)
--name "<name>"        имя в WiiM Home
--media-dir <dir>      локальные тестовые файлы
--python <path>        Python для адаптера
```

Проверка: `curl http://<LAN-IP>:8899/device.xml` и `http://<LAN-IP>:8899/admin`.

## 3. Подключение из WiiM Home

WiiM Home → Browse → Home Music Share → `WiiM Music Bridge` → Yandex Music.

## 4. systemd (Linux)

```bash
sudo useradd --system --home /opt/wiim-music-bridge --shell /usr/sbin/nologin wiim
sudo mkdir -p /opt/wiim-music-bridge /etc/wiim-music-bridge
sudo rsync -a ./ /opt/wiim-music-bridge/
sudo mkdir -p /etc/wiim-music-bridge
sudo install -m 600 .env /etc/wiim-music-bridge/wiim-music-bridge.env
sudo chown -R wiim:wiim /opt/wiim-music-bridge
sudo install -m 644 deploy/wiim-music-bridge.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now wiim-music-bridge
journalctl -u wiim-music-bridge -f
```

Unit ожидает Node в `/usr/bin/node` и конфиг в `/etc/wiim-music-bridge/wiim-music-bridge.env`.
`WorkingDirectory` — `/opt/wiim-music-bridge`; `.cache` должен быть доступен на запись пользователю `wiim`.

## 5. Сеть и firewall

- UPnP/DLNA работает в локальной сети; наружу порты открывать не нужно.
- Нужны: TCP 8899 (HTTP), UDP 1900 (SSDP multicast `239.255.255.250`).
- На Linux разрешите входящие для Node в локальной подсети (firewalld/ufw/nftables).
- Если включён VPN с policy routing, multicast может уходить не в тот интерфейс — задайте
  `--advertise-ip`/`WMB_ADVERTISE_IP` и проверьте `ip maddr` / маршрут `239.255.255.250`.
- Не включайте автоматический UPnP port forwarding на роутере для этого сервиса.
- SSDP слушает UDP **1900** (<1024): на Linux непривилегированному пользователю нужен
  `CAP_NET_BIND_SERVICE` (в systemd unit: `AmbientCapabilities=CAP_NET_BIND_SERVICE`,
  в Docker Compose: `cap_add: [NET_BIND_SERVICE]`). На macOS порт доступен без этого.

## 6. Khadas VIM2 Max (ARM)

Пока не проверено на реальном устройстве. Перед развёртыванием подтвердите:

```bash
uname -m                      # ожидается aarch64 (иначе 32-bit пользовательское пространство)
node --version                # нужен >= 22
python3 --version
ip -4 addr; ip maddr show      # multicast на LAN-интерфейсе
```

Если ОС 32-bit (armv7l) или Node 22+ недоступен, развёртывание потребует отдельного
решения (обновление ОС / сборка Node / перенос на другую плату) — зафиксируйте это до установки.

## 7. Docker

Не поддерживается официально в 1.0: SSDP multicast требует `--network host` и отдельной
проверки. Нативная установка Linux предпочтительна.
