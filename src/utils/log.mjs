// Leveled logging with a small in-memory ring buffer for the admin UI.
// Secrets and signed URLs must never be logged.

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const MAX_RECENT = 500;
/** @type {{ at: string, level: string, message: string }[]} */
const recent = [];

function currentLevel() {
  const name = String(process.env.WMB_LOG_LEVEL || 'info').toLowerCase();
  return LEVELS[name] ?? LEVELS.info;
}

export function now() {
  return new Date().toISOString();
}

/** @param {any} p */
function fmt(p) {
  if (typeof p === 'string') return p;
  if (p instanceof Error) return p.message;
  try {
    return JSON.stringify(p);
  } catch {
    return String(p);
  }
}

/**
 * @param {string} level
 * @param {any[]} parts
 */
function record(level, parts) {
  recent.push({ at: now(), level, message: parts.map(fmt).join(' ') });
  if (recent.length > MAX_RECENT) recent.shift();
}

/** @returns {{ at: string, level: string, message: string }[]} */
export function getRecentLogs() {
  return recent.slice();
}

export function clearRecentLogs() {
  recent.length = 0;
}

export function error(...parts) {
  record('error', parts);
  if (currentLevel() >= LEVELS.error) console.error(now(), 'ERROR', ...parts);
}

export function warn(...parts) {
  record('warn', parts);
  if (currentLevel() >= LEVELS.warn) console.warn(now(), 'WARN', ...parts);
}

export function log(...parts) {
  record('info', parts);
  if (currentLevel() >= LEVELS.info) console.log(now(), ...parts);
}

export function debug(...parts) {
  record('debug', parts);
  if (currentLevel() >= LEVELS.debug) console.log(now(), 'DEBUG', ...parts);
}
