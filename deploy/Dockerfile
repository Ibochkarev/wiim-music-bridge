# syntax=docker/dockerfile:1
# Multi-stage build: Vue SPA -> static assets, Python adapter in a venv,
# Node runtime. See docs/deployment/DEPLOYMENT-OPTIONS.md.

# --- 1. Frontend build (always on the build host, not the target arch) ---
ARG BUILDPLATFORM
FROM --platform=$BUILDPLATFORM node:24-bookworm AS web
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/
RUN npm ci --workspace wiim-music-bridge-web --include-workspace-root=false
COPY frontend/ frontend/
RUN npm run build -w wiim-music-bridge-web

# --- 2. Runtime ---
FROM node:24-bookworm-slim AS runtime

# Python is only needed for the music provider adapter; curl for the healthcheck.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json requirements.txt ./
RUN python3 -m venv /app/.venv \
    && /app/.venv/bin/pip install --no-cache-dir -r requirements.txt

COPY src ./src
COPY scripts ./scripts
COPY --from=web /app/frontend/dist ./frontend/dist

# Writable state (device UUID, queue). Mount a volume here.
# The base image already provides the non-root "node" user (UID 1000).
ENV WMB_CACHE_DIR=/data
RUN mkdir -p /data && chown -R node:node /data

USER node
EXPOSE 8899
# SSDP needs UDP 1900; on network_mode: host add cap NET_BIND_SERVICE.

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8899/healthz || exit 1

CMD ["node", "src/main.mjs"]
