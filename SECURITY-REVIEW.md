# Security Review

Дата: 2026-12-11
Версия: 0.4.0 (main после релиза), commit на момент проверки — см. `git log`
Тип проверки: **code-level security review + автоматические проверки**. Это не penetration test.

## 1. Что проверено

| Область | Проверка | Результат | Примечание |
|---|---|---|---|
| Basic Auth | сравнение учётных данных | PASS | `timingSafeEqual` в `src/http-server.mjs` |
| Защита маршрутов | `/admin/*`, `/api/*` требуют auth при заданном пароле | PASS | Публичны только DLNA/stream/healthz |
| CSRF | HMAC-токен (`x-csrf-token`) + Origin/Sec-Fetch-Site для POST/PUT/DELETE | PASS | Токен из `GET /api/csrf-token`; cross-origin и form-POST отклоняются |
| DNS rebinding | Host allowlist для `/api/*` и `/admin/*` | PASS | Loopback + LAN-интерфейсы + `WMB_ALLOWED_HOSTS`; чужой Host → 403 |
| Rate limiting | лимит на защищённые endpoints | PASS | In-memory per IP, `WMB_RATE_LIMIT` (default 120/мин), 429 + Retry-After |
| SSRF | streaming proxy | PASS | Только track ID провайдера; upstream allowlist `*.yandex.net/ru/com` по финальному URL |
| Input validation | track ID, IPv4, query length, SOAP body size | PASS | Регулярки и лимиты |
| Path traversal | static SPA handler | PASS | `path.normalize` + проверка префикса root; покрыто тестом |
| CORS | — | PASS | CORS не включён (same-origin by design) |
| HTTPS | Web UI/API | PASS (опционально) | `WMB_TLS_CERT/KEY`; DLNA остаётся HTTP по необходимости |
| Security headers | CSP, nosniff, referrer, frame | PASS | Добавлены в ходе ревью |
| Secrets | `.env` в git, токены в tracked files | PASS | `.env` игнорируется; `git grep` не находит токенов |
| Права `.env` | 600 | PASS | Сервер предупреждает при ослабленных правах |
| Логи | токены/подписанные URL | PASS | Токен не логируется; в логах только host |
| API-ошибки | отсутствие stack trace клиенту | PASS | Единый формат `{code,message}` |
| Admin endpoints | нет доступа без auth | PASS | При заданном пароле |
| Docker | non-root пользователь | PASS | `USER node` |
| Зависимости | production | PASS | `npm audit --omit=dev`: 0 |
| Зависимости | dev | PARTIAL | moderate в `vitest`/`esbuild`/`minimatch` (dev-only, не в runtime) |

## 2. Найденные проблемы

### Исправлено в ходе ревью
- Отсутствовали security-заголовки. Добавлено:
  - `Content-Security-Policy` для SPA: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; media-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`.
  - `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.

### Остаточные риски (приняты/документированы)
| Риск | Уровень | Комментарий |
|---|---|---|
| Basic auth без HTTPS | Medium (условно) | Base64 не шифрует. Рекомендуется включить HTTPS или reverse proxy; DLNA-порт остаётся HTTP |
| CSRF-токен stateless | Low | HMAC от per-process секрета; живёт до перезапуска, SPA переполучает при 403 |
| Rate limit в памяти | Low | Сбрасывается при рестарте; достаточно для LAN |
| Нет HSTS | Low | DLNA требует HTTP; HSTS сломал бы сценарий |
| Сервер с��ушает `0.0.0.0` | Low | Требуется для DLNA; admin API защищён паролем (если задан) |
| Dev-only npm advisories | Low | Не попадают в production-образ |
| HTTP API WiiM на порту 80 | Info | Внешний сервис устройства, не наш код |

Критических и высоких проблем не обнаружено.

## 3. Рекомендации для пользователя

1. Задать `WMB_ADMIN_PASSWORD`.
2. Включить HTTPS (`WMB_TLS_CERT/KEY`, лучше mkcert).
3. Не публиковать порты в интернет, не включать UPnP port forwarding.
4. Отзывать токен Яндекса при подозрении на утечку.

## 4. Проверки

```bash
npm audit --omit=dev
git grep -nE 'y0_[A-Za-z0-9_-]{20,}' -- . ':!*.md'
git check-ignore -v .env
npm test        # path traversal, invalid track id, rate limit, HTTPS split
```

## 5. Заключение

Известных критических/высоких уязвимостей в коде проекта нет. Это не полноценный пентест:
не проверялись сетевые атаки, фаззинг SOAP, компрометация хоста и зависимости глубоко.
