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

/** Short time units per UI language. English is the default for compatibility. */
const UNITS = {
  en: { s: 's', m: 'm', h: 'h', d: 'd', sep: '', ago: 'ago' },
  ru: { s: 'с', m: 'мин', h: 'ч', d: 'д', sep: ' ', ago: 'назад' },
} as const;

type Lang = keyof typeof UNITS;

/**
 * Formats an uptime in seconds as "3h 12m" / "12m 5s" / "5s"
 * (ru: "3 ч 12 мин" / "12 мин 5 с" / "5 с").
 * @param {number} sec
 * @param {Lang} [lang] UI language
 * @returns {string}
 */
export function formatUptime(sec: number, lang: Lang = 'en'): string {
  const u = UNITS[lang] ?? UNITS.en;
  const total = Math.max(0, Math.floor(Number(sec) || 0));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const part = (n: number, unit: string) => `${n}${u.sep}${unit}`;
  if (d > 0) return `${part(d, u.d)} ${part(h, u.h)}`;
  if (h > 0) return `${part(h, u.h)} ${part(m, u.m)}`;
  if (m > 0) return `${part(m, u.m)} ${part(s, u.s)}`;
  return part(s, u.s);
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
    if (Number(bitrateKbps) >= 192) return QualityStatus.Lossy192;
    if (Number(bitrateKbps) > 0) return QualityStatus.Lossy;
    return QualityStatus.Unknown;
  }
  return QualityStatus.Unknown;
}

/**
 * Short relative time ("12s ago", "3m ago", "2h ago";
 * ru: "12 с назад", "3 мин назад", "2 ч назад").
 * @param {string|Date|null|undefined} value
 * @param {Date} [now]
 * @param {Lang} [lang] UI language
 * @returns {string}
 */
export function timeAgo(value: string | Date | null | undefined, now: Date = new Date(), lang: Lang = 'en'): string {
  if (!value) return '';
  const u = UNITS[lang] ?? UNITS.en;
  const at = value instanceof Date ? value : new Date(value);
  const sec = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 1000));
  const ago = (n: number, unit: string) => `${n}${u.sep}${unit} ${u.ago}`;
  if (sec < 60) return ago(sec, u.s);
  if (sec < 3600) return ago(Math.floor(sec / 60), u.m);
  if (sec < 86400) return ago(Math.floor(sec / 3600), u.h);
  return ago(Math.floor(sec / 86400), u.d);
}
