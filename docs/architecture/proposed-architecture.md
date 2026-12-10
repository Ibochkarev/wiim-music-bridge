# Proposed Architecture (Draft)

Статус: черновик после Phase 0 (без подтверждения совместимости WiiM Home/DLNA).

## Целевая схема (гипотеза)

WiiM Home -> (UPnP/DLNA Browse/Search) -> WiiM Music Bridge (DMS)  
WiiM Pro -> (HTTP GET/Range) -> WiiM Music Bridge (stream proxy) -> Yandex Music URL

## Компоненты (реализовано в Stage 1)

```text
src/
├── main.mjs                     # entrypoint, lifecycle
├── http-server.mjs              # HTTP routes
├── config/config.mjs            # args/.env/LAN IP detection
├── dlna/
│   ├── ssdp.mjs                 # SSDP notify/M-SEARCH
│   ├── device.mjs               # device + service descriptions
│   ├── soap.mjs                 # SOAP envelope/args
│   ├── didl.mjs                 # DIDL-Lite builders
│   ├── content-directory.mjs    # Browse/Search
│   └── connection-manager.mjs
├── catalog/
│   ├── local.mjs                # local test media
│   └── yandex.mjs               # Yandex catalog tree
├── providers/yandex/
│   └── adapter-client.mjs       # spawn queue, retry, dedup, cancel, cache
├── streaming/
│   ├── media.mjs                # local file + Range
│   └── yandex-proxy.mjs         # passthrough proxy + Range
├── admin/admin.mjs              # diagnostics endpoints
└── utils/log.mjs
```

## Принципы
- Без транскодинга по умолчанию.
- Без полной буферизации трека в память.
- Без утечки токенов в логи.
- DLNA слой не знает деталей API Яндекс Музыки.
