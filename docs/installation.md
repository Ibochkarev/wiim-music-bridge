# Установка

Поддерживаемые платформы:

| Платформа | Статус |
|---|---|
| Linux x64 | ✅ основная |
| Raspberry Pi OS (64-bit), Pi 4/5 | ⚠️ инструкция §6 по аналогии с проверенным Khadas (отдельно не прогонялась) |
| Khadas VIM2 Max (Armbian) | ✅ проверено на железе 2026-12-13 (§7) |
| macOS | для разработки |
| Windows | не входит в 1.0 |

Требования: Node.js >= 22, Python 3.10+, git, ~2 ГБ свободного места на диске
(репозиторий + `node_modules` + venv + кэш сборки), локальная сеть с multicast
(SSDP) между платой и WiiM.

## 1. Быстрая установка (из исходников)

Самый простой путь на Linux (x64/ARM64) — установщик одной командой
(пакеты, Node >= 22, клон, venv, зависимости, сборка UI, systemd):

```bash
sudo ./scripts/install.sh              # с Web UI
sudo ./scripts/install.sh --no-ui      # headless: только DLNA + API, без сборки UI
```

Дальше — ручной вариант тех же шагов (для контроля или не-Linux хостов):

```bash
git clone https://github.com/Ibochkarev/wiim-music-bridge.git
cd wiim-music-bridge

npm ci                       # или npm install
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm run build -w wiim-music-bridge-web   # фронтенд (dist), без него Web UI пуст

cp .env.example .env
# отредактировать .env: YANDEX_MUSIC_TOKEN=...
chmod 600 .env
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
--no-ui                headless: не отдавать Web UI (только DLNA + API);
                       эквивалент WMB_DISABLE_UI=1. Удобно на слабых платах:
                       фронтенд можно даже не собирать
```

Без собранного фронтенда (`frontend/dist` отсутствует) корень всё равно отвечает
заглушкой «UI не собран», а DLNA и API работают — то есть headless-режим возможен
и без флага, но `--no-ui`/`WMB_DISABLE_UI=1` делает это явным.

Проверка: `curl http://<LAN-IP>:8899/device.xml` и `http://<LAN-IP>:8899/admin`.

## 3. Подключение из WiiM Home

WiiM Home → Browse → Home Music Share → `WiiM Music Bridge` → Yandex Music.

## 4. systemd (Linux)

Стандартный способ постоянной работы на Linux-хосте:

```bash
sudo useradd --system --home /opt/wiim-music-bridge --shell /usr/sbin/nologin wiim
sudo mkdir -p /etc/wiim-music-bridge
sudo rsync -a ./ /opt/wiim-music-bridge/
sudo install -m 600 .env /etc/wiim-music-bridge/wiim-music-bridge.env
sudo chown -R wiim:wiim /opt/wiim-music-bridge
sudo install -m 644 deploy/wiim-music-bridge.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now wiim-music-bridge
journalctl -u wiim-music-bridge -f
```

Unit ожидает Node в `/usr/bin/node` и конфиг в `/etc/wiim-music-bridge/wiim-music-bridge.env`.
`WorkingDirectory` — `/opt/wiim-music-bridge`; каталоги `.cache` (очередь и сессии
«Моей волны») и `data` (пользовательские lossless-станции и их избранное,
`WMB_DATA_DIR`) внутри него должны быть доступны на запись пользователю `wiim`.
Unit открывает на запись оба (`ReadWritePaths`) — не удаляйте их при обновлениях.

Если Node установлен не в `/usr/bin/node` (см. §6–7), поправьте `ExecStart` в копии
unit-файла на реальный путь или сделайте симлинк `/usr/bin/node`.

## 5. Сеть и firewall

- UPnP/DLNA работает в локальной сети; наружу порты открывать не нужно.
- Нужны: TCP 8899 (HTTP), UDP 1900 (SSDP multicast `239.255.255.250`).
- Плата и WiiM должны быть в одной подсети. Частые причины «мост не виден»:
  Wi-Fi client isolation на точке доступа, IGMP snooping/multicast-фильтрация
  на управляемом коммутаторе, гостевая сеть. Проверяется журналом: строки
  `[SSDP] NOTIFY alive sent` каждые 30 с и входящие `[SSDP] M-SEARCH` от WiiM.
- Рекомендуется резервирование IP платы в DHCP (или статический IP): advertise-IP
  моста изменится вместе с адресом, и WiiM Home может потерять запись.
- На Linux разрешите входящие для Node в локальной подсети (firewalld/ufw/nftables).
- Если включён VPN с policy routing, multicast может уходить не в тот интерфейс — задайте
  `--advertise-ip`/`WMB_ADVERTISE_IP` и проверьте `ip maddr` / маршрут `239.255.255.250`.
- Не включайте автоматический UPnP port forwarding на роутере для этого сервиса.
- SSDP слушает UDP **1900** (<1024): на Linux непривилегированному пользователю нужен
  `CAP_NET_BIND_SERVICE` (в systemd unit: `AmbientCapabilities=CAP_NET_BIND_SERVICE`,
  в Docker Compose: `cap_add: [NET_BIND_SERVICE]`). На macOS порт доступен без этого.

## 6. Raspberry Pi (Raspberry Pi OS, 64-bit)

Проверено на аналогичном ARM64-хосте (Khadas, §7); на Pi шаги те же.

1. Прошейте **64-битный** Raspberry Pi OS Lite через Raspberry Pi Imager, включите
   SSH (Imager → Settings → Services), задайте имя хоста и пользователя.
   Проверка после загрузки (`ssh pi@raspberrypi.local`):

   ```bash
   uname -m            # ожидается aarch64; armv7l = прошита 32-битная система — перепрошить
   cat /etc/os-release | head -2
   ```

2. Базовые пакеты:

   ```bash
   sudo apt update && sudo apt install -y git python3-venv curl xz-utils
   ```

   `python3-venv` обязателен: без него `python3 -m venv` падает на ensurepip.
3. Node >= 22. Системный `node` может быть старше — проверьте `node -v`; если
   меньше 22 (или отсутствует), поставьте официальный tarball:

   ```bash
   NODE_VER=$(curl -s https://nodejs.org/dist/index.json | python3 -c "import json,sys; d=json.load(sys.stdin); print(next(x['version'] for x in d if x.get('lts')))")
   curl -fsSL -o /tmp/node.tar.xz "https://nodejs.org/dist/$NODE_VER/node-$NODE_VER-linux-arm64.tar.xz"
   sudo tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1
   sudo ln -sf /usr/local/bin/node /usr/bin/node   # для systemd unit (§4)
   node -v   # >= 22
   ```

4. Код и зависимости (на Pi 4 установка занимает несколько минут — не прерывайте):

   ```bash
   sudo git clone https://github.com/Ibochkarev/wiim-music-bridge.git /opt/wiim-music-bridge
   sudo chown -R $USER:$USER /opt/wiim-music-bridge
   cd /opt/wiim-music-bridge
   npm ci --no-audit --no-fund
   python3 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   npm run build -w wiim-music-bridge-web
   ```

5. Конфиг и пробный запуск:

   ```bash
   cp .env.example .env && chmod 600 .env && nano .env   # YANDEX_MUSIC_TOKEN=..., WMB_LANGUAGE=ru
   node src/main.mjs                                     # Ctrl+C для остановки
   curl http://localhost:8899/healthz
   ```

6. Постоянная работа — по §4 (systemd). Перед `rsync` убедитесь, что фронтенд
   собран (шаг 4) — в `/opt` должен лежать `frontend/dist`.

Железо: Pi 4 (2 ГБ+ RAM достаточно, мост занимает ~80–120 МБ), официальный БП
(5 В/3 А для Pi 4, 5 В/5 А для Pi 5), охлаждение на время `npm ci` (сборка греет CPU).
Ethernet предпочтительнее Wi-Fi: меньше джиттера в стриминге и надёжнее SSDP.

## 7. Khadas VIM2 Max (Armbian) — проверено на железе

Проверенная конфигурация (2026-12-13): Khadas VIM2 Max, Armbian 26.8.1
(Ubuntu 26.04 «Resolute», aarch64), 3 ГБ RAM, eMMC 7.1 ГБ. Работало: healthz,
поиск Яндекса через Python-адаптер, SSDP-анонсы (WiiM опрашивает `device.xml`
каждые 30 с), lossless-каталог, воспроизведение Яндекс-трека и радио через мост.

Шаги (от root, вход по SSH):

```bash
# 0) проверки
uname -m            # aarch64
python3 --version   # >= 3.10 (на Armbian 26.x — 3.14)

# 1) инструменты (python3-venv обязателен — без него venv не создастся)
sudo apt update && sudo apt install -y git python3-venv

# 2) Node 22+ (официальный tarball, как в §6)
NODE_VER=$(curl -s https://nodejs.org/dist/index.json | python3 -c "import json,sys; d=json.load(sys.stdin); print(next(x['version'] for x in d if x.get('lts')))")
curl -fsSL -o /tmp/node.tar.xz "https://nodejs.org/dist/$NODE_VER/node-$NODE_VER-linux-arm64.tar.xz"
sudo mkdir -p /opt/node && sudo tar -xJf /tmp/node.tar.xz -C /opt/node --strip-components=1
sudo ln -sf /opt/node/bin/node /usr/local/bin/node
sudo ln -sf /opt/node/bin/npm /usr/local/bin/npm
node -v

# 3) код и зависимости
sudo git clone https://github.com/Ibochkarev/wiim-music-bridge.git /opt/wiim-music-bridge
cd /opt/wiim-music-bridge
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
npm ci --no-audit --no-fund
npm run build -w wiim-music-bridge-web

# 4) конфиг (не выводится в логи; права 600)
cp .env.example .env && chmod 600 .env   # вписать YANDEX_MUSIC_TOKEN

# 5) тестовый запуск (отдельное имя, если параллельно работает другой мост)
WMB_TLS_CERT= WMB_TLS_KEY= node src/main.mjs --name "WiiM Music Bridge (Khadas)"
```

Постоянная работа — systemd по §4: если Node лежит в `/opt/node`, поправьте
`ExecStart` на `/usr/local/bin/node` или сделайте симлинк в `/usr/bin/node`.
Проверка с другого устройства в LAN:

```bash
curl http://192.168.1.246:8899/healthz        # {"ok":true,"version":"..."}
curl http://192.168.1.246:8899/device.xml     # описание DLNA-сервера
# в журнале: [SSDP] NOTIFY alive sent каждые 30 с, WiiM забирает device.xml
```

Оптимизация под слабую eMMC (применено при тестировании, необязательно):
`sudo apt-get clean` + `apt-get autoremove --purge`, лимит журнала
(`SystemMaxUse=50M` в `journald.conf.d`), `vm.swappiness=10` в `sysctl.d`
(на машине уже есть zram-swap), governor `performance` на время сборки
(`npm ci` на S912 заметно быстрее; в покое мост CPU почти не грузит).
Питание — штатный БП Khadas; USB-порты не использовать для питания платы
нагрузкой сборки.

## 8. Обновление установленного моста

```bash
cd /opt/wiim-music-bridge
git pull
npm ci --no-audit --no-fund
.venv/bin/pip install -r requirements.txt
npm run build -w wiim-music-bridge-web
sudo systemctl restart wiim-music-bridge   # или перезапуск node вручную
```

Каталоги `.cache` (очередь, сессии «Моей волны») и `data` (пользовательские
lossless-станции и избранное) и `.env` при обновлении не трогаются.

## 9. Типичные проблемы

- **В WiiM Home мост не виден.** Проверьте: одна подсеть с WiiM; журнал —
  есть ли `[SSDP] NOTIFY alive`/`M-SEARCH`; отключите client isolation на AP;
  на управляемых коммутаторах — IGMP snooping/multicast. Задайте
  `--advertise-ip <IP платы>`, если у платы несколько интерфейсов (Docker bridge и т.п.).
- **SSDP: permission denied (порт 1900).** Нужен `CAP_NET_BIND_SERVICE`
  (в unit уже есть) или запуск от root (только для ручной пробы).
- **`python3 -m venv` падает на ensurepip.** Поставьте пакет `python3-venv`
  (на Ubuntu/Armbian) и пересоздайте venv.
- **`node: command not found` или версия < 22.** Поставьте официальный tarball (§6).
- **Web UI пустой/404.** Не собран фронтенд: `npm run build -w wiim-music-bridge-web`
  в корне репозитория; бэкенд раздаёт `frontend/dist`.
- **Не хватает места на диске (eMMC/SD).** `apt-get clean`, `journalctl --vacuum-size=50M`,
  `docker system prune` при наличии Docker; журнал ограничен конфигом из §7.
- **Сборка (`npm ci`) зависает/долго идёт на слабом CPU.** Нормально на S912/RPi:
  governor `performance` на время сборки + хорошее охлаждение; не прерывайте mid-install.

## 10. Docker

Образ собирается и работает (проверено на Docker Desktop/macOS: `/healthz`, SPA,
admin API, поиск). Единственное ограничение — SSDP/multicast: для DLNA discovery
нужен `network_mode: host` (см. `deploy/compose.yaml`); на Linux host network
отдельно не проверялся. Для постоянного хоста на SBC нативная установка (§6–7)
предпочтительнее.
