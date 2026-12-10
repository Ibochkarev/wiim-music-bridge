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

/**
 * ISO timestamp for log lines.
 * @returns {string}
 */
export function now() {
  return new Date().toISOString();
}

/**
 * Logs at the error level.
 * @param {...any} parts
 */
export function error(...parts) {
  if (currentLevel() >= LEVELS.error) console.error(now(), 'ERROR', ...parts);
}

/**
 * Logs at the warn level.
 * @param {...any} parts
 */
export function warn(...parts) {
  if (currentLevel() >= LEVELS.warn) console.warn(now(), 'WARN', ...parts);
}

/**
 * Logs at the info level.
 * @param {...any} parts
 */
export function log(...parts) {
  if (currentLevel() >= LEVELS.info) console.log(now(), ...parts);
}

/**
 * Logs at the debug level.
 * @param {...any} parts
 */
export function debug(...parts) {
  if (currentLevel() >= LEVELS.debug) console.log(now(), 'DEBUG', ...parts);
}
