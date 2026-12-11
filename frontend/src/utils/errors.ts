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
  if (/fetch failed|failed to fetch|networkerror|ECONNREFUSED|ENOTFOUND|socket hang up/i.test(raw)) return t('errors.offline');
  if (/blocked address|not allowed|private (network|address)|SSRF/i.test(raw)) return t('errors.blockedAddress');
  if (/timed? ?out|ETIMEDOUT|aborted/i.test(raw)) return t('errors.timeout');
  if (/HTTP 5\d\d|internal server error|provider_error/i.test(raw)) return t('errors.server');
  if (/unauthorized|401/i.test(raw)) return t('errors.unauthorized');
  if (/cross-origin|forbidden|403/i.test(raw)) return t('errors.forbidden');
  return raw || t('errors.unknown');
}
