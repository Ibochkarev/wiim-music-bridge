#!/usr/bin/env bash
# WiiM Music Bridge installer for Linux (x64 / ARM64: Raspberry Pi, Khadas, ...).
#
# Installs system packages, Node.js >= 22 (official tarball when missing/old),
# clones or updates the repo, creates the Python venv, installs npm deps,
# optionally builds the Web UI and registers the systemd service.
#
# Usage:
#   sudo ./scripts/install.sh [--no-ui] [--skip-systemd] [--prefix DIR] [--branch NAME]
#
# Options:
#   --no-ui         headless install: skip npm ci + frontend build, run with
#                   WMB_DISABLE_UI=1 (DLNA + APIs only; on SBCs this is much
#                   faster and needs no frontend build cache)
#   --skip-systemd  install files only; print the manual run command
#   --prefix DIR    install directory (default /opt/wiim-music-bridge)
#   --branch NAME   git branch/tag to install (default main)
#   -h, --help      show this help
set -euo pipefail

PREFIX=/opt/wiim-music-bridge
BRANCH=main
WITH_UI=1
SYSTEMD=1
REPO_URL=https://github.com/Ibochkarev/wiim-music-bridge.git
SERVICE_USER=wiim

usage() {
  sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
}

while [ $# -gt 0 ]; do
  case "$1" in
    --no-ui) WITH_UI=0 ;;
    --skip-systemd) SYSTEMD=0 ;;
    --prefix) PREFIX="$2"; shift ;;
    --branch) BRANCH="$2"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

SUDO=""
[ "$(id -u)" -ne 0 ] && SUDO="sudo"

log() { printf '\n==> %s\n' "$*"; }

# --- system packages ---------------------------------------------------------
if command -v apt-get >/dev/null 2>&1; then
  log "Installing system packages (git, python3-venv, curl, xz-utils)"
  export DEBIAN_FRONTEND=noninteractive
  $SUDO apt-get update -qq
  $SUDO apt-get install -y -qq git python3-venv curl xz-utils ca-certificates
fi

# --- Node.js >= 22 ------------------------------------------------------------
node_major() {
  command -v node >/dev/null 2>&1 || return 1
  local v
  v=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
  echo "$v"
}
MAJOR=$(node_major || echo 0)
if [ "${MAJOR:-0}" -lt 22 ]; then
  case "$(uname -m)" in
    aarch64|arm64) NODE_ARCH=arm64 ;;
    x86_64|amd64) NODE_ARCH=x64 ;;
    *) echo "Unsupported architecture: $(uname -m)" >&2; exit 1 ;;
  esac
  NODE_VER=$(curl -fsSL https://nodejs.org/dist/index.json | python3 -c "import json,sys; d=json.load(sys.stdin); print(next(x['version'] for x in d if x.get('lts')))")
  log "Installing Node.js $NODE_VER (linux-$NODE_ARCH) to /usr/local"
  curl -fsSL -o /tmp/node.tar.xz "https://nodejs.org/dist/$NODE_VER/node-$NODE_VER-linux-$NODE_ARCH.tar.xz"
  $SUDO tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1
  rm -f /tmp/node.tar.xz
  # The systemd unit expects /usr/bin/node.
  [ -e /usr/bin/node ] || $SUDO ln -sf /usr/local/bin/node /usr/bin/node
fi
log "Node $(node --version), npm $(npm --version)"

# --- repository ---------------------------------------------------------------
if [ -d "$PREFIX/.git" ]; then
  log "Updating $PREFIX (git pull --ff-only)"
  $SUDO git -C "$PREFIX" fetch -q origin "$BRANCH" || $SUDO git -C "$PREFIX" fetch -q origin
  $SUDO git -C "$PREFIX" checkout -q "$BRANCH" 2>/dev/null || true
  $SUDO git -C "$PREFIX" pull --ff-only -q
else
  log "Cloning $REPO_URL -> $PREFIX"
  $SUDO git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$PREFIX"
fi
cd "$PREFIX"

# --- Python venv (Yandex adapter) ---------------------------------------------
log "Creating Python venv and installing requirements"
python3 -m venv .venv
./.venv/bin/pip install -q --no-cache-dir -r requirements.txt

# --- Web UI (optional) ----------------------------------------------------------
if [ "$WITH_UI" -eq 1 ]; then
  log "Installing npm dependencies and building the Web UI"
  npm ci --no-audit --no-fund
  npm run build -w wiim-music-bridge-web
else
  log "Headless mode: skipping npm install and frontend build"
fi

# --- config ---------------------------------------------------------------------
if [ ! -f .env ]; then
  cp .env.example .env
  log "Created $PREFIX/.env from example — edit it and set YANDEX_MUSIC_TOKEN"
fi
chmod 600 .env

LAN_IP=$(hostname -I 2>/dev/null | awk '{print $1}')
LAN_IP=${LAN_IP:-<server-ip>}

# --- systemd --------------------------------------------------------------------
if [ "$SYSTEMD" -eq 1 ]; then
  log "Installing systemd service"
  if ! id "$SERVICE_USER" >/dev/null 2>&1; then
    $SUDO useradd --system --home "$PREFIX" --shell /usr/sbin/nologin "$SERVICE_USER"
  fi
  $SUDO mkdir -p /etc/wiim-music-bridge "$PREFIX/.cache" "$PREFIX/data"
  $SUDO install -m 600 .env /etc/wiim-music-bridge/wiim-music-bridge.env
  $SUDO install -m 644 deploy/wiim-music-bridge.service /etc/systemd/system/wiim-music-bridge.service
  if [ "$WITH_UI" -eq 0 ]; then
    $SUDO mkdir -p /etc/systemd/system/wiim-music-bridge.service.d
    printf '[Service]\nEnvironment=WMB_DISABLE_UI=1\n' | $SUDO tee /etc/systemd/system/wiim-music-bridge.service.d/ui.conf >/dev/null
  fi
  $SUDO chown -R "$SERVICE_USER:$SERVICE_USER" "$PREFIX"
  $SUDO systemctl daemon-reload
  $SUDO systemctl enable --now wiim-music-bridge
  log "Service running. Logs: journalctl -u wiim-music-bridge -f"
  log "Web UI: http://$LAN_IP:8899/   Admin: http://$LAN_IP:8899/admin"
else
  log "Skipping systemd. Run manually:"
  if [ "$WITH_UI" -eq 1 ]; then
    echo "  cd $PREFIX && node src/main.mjs"
  else
    echo "  cd $PREFIX && WMB_DISABLE_UI=1 node src/main.mjs"
  fi
fi

log "Done. Edit $PREFIX/.env (YANDEX_MUSIC_TOKEN) if you have not yet, then restart:"
echo "  sudo systemctl restart wiim-music-bridge   # or re-run the node command above"
echo "WiiM Home: Browse -> Home Music Share -> WiiM Music Bridge"
