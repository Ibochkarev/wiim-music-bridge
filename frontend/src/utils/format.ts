import { QualityStatus } from '../types/enums';

/**
 * Formats seconds as m:ss (or h:mm:ss for an hour or more).
 * @param {number|null|undefined} sec
 * @returns {string}
 */
export function formatTime(sec: number | null | undefined): string {
  const total = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

/**
 * Formats an uptime in seconds as "3h 12m" / "12m 5s" / "5s".
 * @param {number} sec
 * @returns {string}
 */
export function formatUptime(sec: number): string {
  const total = Math.max(0, Math.floor(Number(sec) || 0));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/**
 * Maps a provider codec/bitrate to the UI quality status.
 * Never returns a "verified lossless" state: the renderer cannot confirm it.
 * @param {string|null|undefined} codec
 * @param {number|null|undefined} bitrateKbps
 * @returns {QualityStatus}
 */
export function qualityFromCodec(codec: string | null | undefined, bitrateKbps: number | null | undefined): QualityStatus {
  const c = String(codec || '').toLowerCase();
  if (c.startsWith('flac')) return QualityStatus.LosslessReported;
  if (c === 'mp3' || c.startsWith('aac')) {
    if (Number(bitrateKbps) >= 320) return QualityStatus.Lossy320;
    if (Number(bitrateKbps) > 0) return QualityStatus.Lossy192;
    return QualityStatus.Unknown;
  }
  return QualityStatus.Unknown;
}

/**
 * Short relative time ("12s ago", "3m ago", "2h ago").
 * @param {string|Date|null|undefined} value
 * @param {Date} [now]
 * @returns {string}
 */
export function timeAgo(value: string | Date | null | undefined, now: Date = new Date()): string {
  if (!value) return '';
  const at = value instanceof Date ? value : new Date(value);
  const sec = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 1000));
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}
