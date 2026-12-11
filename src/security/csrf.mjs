import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Stateless CSRF token for browser-facing mutations.
 *
 * The token is an HMAC of a per-process secret: any same-origin page can
 * fetch it from GET /api/csrf-token (auth-gated when a password is set),
 * while a cross-origin attacker page cannot read it (SOP) and cannot set
 * the custom header a mutation requires. Rotates on every restart; the
 * SPA refetches it on load and retries once after a 403.
 *
 * @param {Buffer|string} [secret]
 * @returns {{ token: string, isValid: (candidate: unknown) => boolean }}
 */
export function createCsrfGuard(secret = randomBytes(32)) {
  const token = createHmac('sha256', secret).update('wmb-csrf-v1').digest('base64url');
  const expected = Buffer.from(token);
  return {
    token,
    isValid(candidate) {
      if (typeof candidate !== 'string' || !candidate) return false;
      const actual = Buffer.from(candidate);
      return actual.length === expected.length && timingSafeEqual(actual, expected);
    },
  };
}
