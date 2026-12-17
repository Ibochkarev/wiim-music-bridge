export interface StreamSource {
  provider: string;
  trackId: string;
}

/**
 * Parses a finite provider stream URI (`/<provider>/stream/<trackId>`).
 * Radio URIs (`/stream/<provider>/<id>`) do not match.
 */
export function parseStreamUri(uri?: string | null): StreamSource | null {
  const m = /\/(yandex|zvuk)\/stream\/([^/?#]+)/.exec(uri || '');
  if (!m) return null;
  try {
    return { provider: m[1], trackId: decodeURIComponent(m[2]) };
  } catch {
    return { provider: m[1], trackId: m[2] };
  }
}
