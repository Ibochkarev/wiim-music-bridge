# Proposed Architecture (Draft)

Статус: черновик после Phase 0 (без подтверждения совместимости WiiM Home/DLNA).

## Целевая схема (гипотеза)

WiiM Home -> (UPnP/DLNA Browse/Search) -> WiiM Music Bridge (DMS)  
WiiM Pro -> (HTTP GET/Range) -> WiiM Music Bridge (stream proxy) -> Yandex Music URL

## Компоненты (минимум)

- `dlna/ssdp` — анонс/ответы SSDP
- `dlna/upnp` — device/service descriptions, SOAP control
- `dlna/content-directory` — Browse/Search/ObjectID mapping
- `catalog/` — модель каталогов и маппинг provider -> DIDL
- `providers/yandex/` — изолированный адаптер Яндекс Музыки
- `stream/` — resolve/refresh URL, proxy, Range/HEAD
- `app/` — конфиг, логи, health/diagnostics

## Принципы
- Без транскодинга по умолчанию.
- Без полной буферизации трека в память.
- Без утечки токенов в логи.
- DLNA слой не знает детали API Яндекс Музыки.
