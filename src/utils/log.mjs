/**
 * Leveled logging helpers. Never log tokens or signed stream URLs.
 * Level is read from WMB_LOG_LEVEL at call time (error|warn|info|debug).
 */
// Minimal leveled logging. Secrets and signed URLs must never be logged.

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

function currentLevel() {
  const name = String(process.env.WMB_LOG_LEVEL || 'info').toLowerCase();
  return LEVELS[name] ?? LEVELS.info;
}

export function now() {
  return new Date().toISOString();
}

export function error(...parts) {
  if (currentLevel() >= LEVELS.error) console.error(now(), 'ERROR', ...parts);
}

export function warn(...parts) {
  if (currentLevel() >= LEVELS.warn) console.warn(now(), 'WARN', ...parts);
}

export function log(...parts) {
  if (currentLevel() >= LEVELS.info) console.log(now(), ...parts);
}

export function debug(...parts) {
  if (currentLevel() >= LEVELS.debug) console.log(now(), 'DEBUG', ...parts);
}
