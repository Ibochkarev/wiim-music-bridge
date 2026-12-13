import type { MessageKey } from '../i18n/en';

type Translate = (key: MessageKey) => string;

/**
 * Turns technical fetch/provider errors into plain, localized UI text.
 * The raw message stays in the browser console for diagnostics.
 * @param {unknown} error
 * @param {Translate} t
 * @returns {string}
 */
export function friendlyError(error: unknown, t: Translate): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  // Structured API errors (ApiError) carry status/code; trust them over digits
  // in the message (an upstream "HTTP 403" inside a provider_error 502 must
  // not read as a CSRF/host rejection).
  if (error && typeof error === 'object') {
    const status = (error as { status?: unknown }).status;
    const code = (error as { code?: unknown }).code;
    if (code === 'provider_error' || (typeof status === 'number' && status >= 500)) return t('errors.server');
    if (typeof status === 'number' && status === 401) return t('errors.unauthorized');
    if (typeof status === 'number' && status === 403) return t('errors.forbidden');
  }
  if (/fetch failed|failed to fetch|networkerror|ECONNREFUSED|ENOTFOUND|socket hang up/i.test(raw)) return t('errors.offline');
  if (/blocked address|not allowed|private (network|address)|SSRF/i.test(raw)) return t('errors.blockedAddress');
  if (/timed? ?out|ETIMEDOUT|aborted/i.test(raw)) return t('errors.timeout');
  if (/HTTP 5\d\d|internal server error|provider_error/i.test(raw)) return t('errors.server');
  if (/unauthorized|401/i.test(raw)) return t('errors.unauthorized');
  if (/cross-origin|forbidden|403/i.test(raw)) return t('errors.forbidden');
  return raw || t('errors.unknown');
}
