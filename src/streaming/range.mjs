// Parses an HTTP Range header against a known resource size.
// Returns:
//   null                      - no Range header
//   { malformed: true }       - invalid header (respond 400)
//   { unsatisfiable: true }   - valid but outside the resource (respond 416)
//   { start, end }            - inclusive byte range (respond 206)
/**
 * Parses an HTTP Range header against a resource size.
 * @param {string|undefined} header
 * @param {number} size
 * @returns {null|{ malformed: true }|{ unsatisfiable: true }|{ start: number, end: number }}
 */
export function parseByteRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!m) return { malformed: true };
  let start = m[1] === '' ? NaN : Number(m[1]);
  let end = m[2] === '' ? NaN : Number(m[2]);
  if (Number.isNaN(start) && Number.isNaN(end)) return { malformed: true };
  if (Number.isNaN(start)) {
    // Suffix range: last N bytes.
    const suffix = end;
    if (!Number.isFinite(suffix) || suffix <= 0) return { malformed: true };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else if (Number.isNaN(end) || end >= size) {
    end = size - 1;
  }
  if (start < 0 || end < start || start >= size) return { unsatisfiable: true };
  return { start, end };
}
