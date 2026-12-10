// Small in-memory diagnostics buffers for the admin UI.
// Nothing is persisted: no listening history is written to disk.

const MAX_STREAMS = 20;
/** @type {any[]} */
const recentStreams = [];

/**
 * Records one stream resolve/proxy attempt.
 * @param {{ trackId: string, codec?: string|null, bitrate?: number|null, sampleRate?: number|null, bitDepth?: number|null, status?: number, contentType?: string, mime?: string, url?: string, range?: string, error?: string }} entry
 */
export function recordStream(entry) {
  recentStreams.unshift({ at: new Date().toISOString(), ...entry });
  if (recentStreams.length > MAX_STREAMS) recentStreams.pop();
}

/** @returns {any[]} */
export function getRecentStreams() {
  return recentStreams.slice();
}
