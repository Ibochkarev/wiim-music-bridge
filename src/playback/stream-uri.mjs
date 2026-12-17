/**
 * Parses a finite provider stream URI of the form `/<provider>/stream/<trackId>`.
 * Radio URIs (`/stream/<provider>/<id>`) do not match.
 * @param {string} [uri]
 * @returns {{ provider: string, trackId: string } | null}
 */
export function parseStreamUri(uri) {
  const m = /\/(yandex|zvuk)\/stream\/([^/?#]+)/.exec(String(uri || ''));
  if (!m) return null;
  try {
    return { provider: m[1], trackId: decodeURIComponent(m[2]) };
  } catch {
    return { provider: m[1], trackId: m[2] };
  }
}
