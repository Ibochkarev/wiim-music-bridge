#!/usr/bin/env bash
# Generates a self-signed certificate for the local Web UI (LAN only).
# Browsers will show a warning for self-signed certs; for a trusted cert use
# mkcert or a reverse proxy with a real certificate.
#
# Usage: scripts/gen-self-signed-cert.sh [LAN-IP]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/.cache/tls"
IP="${1:-}"
if [ -z "$IP" ]; then
  IP="$(node -e "import('$ROOT/src/config/config.mjs').then(m=>{const c=m.loadConfig([]);console.log(c.host)})" 2>/dev/null || true)"
fi
IP="${IP:-127.0.0.1}"

mkdir -p "$OUT"
openssl req -x509 -newkey rsa:2048 -nodes \
  -keyout "$OUT/key.pem" -out "$OUT/cert.pem" -days 825 \
  -subj "/CN=WiiM Music Bridge" \
  -addext "subjectAltName=IP:$IP,IP:127.0.0.1,DNS:localhost"

chmod 600 "$OUT/key.pem"
echo "Certificate: $OUT/cert.pem"
echo "Key:         $OUT/key.pem"
echo
echo "Add to .env:"
echo "WMB_TLS_CERT=.cache/tls/cert.pem"
echo "WMB_TLS_KEY=.cache/tls/key.pem"
