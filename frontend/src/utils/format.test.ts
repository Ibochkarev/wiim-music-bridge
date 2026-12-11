import { describe, expect, it } from 'vitest';
import { formatTime, formatUptime, qualityFromCodec, timeAgo } from './format';
import { QualityStatus } from '../types/enums';

describe('formatTime', () => {
  it('formats minutes and seconds', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(75)).toBe('1:15');
    expect(formatTime(59.9)).toBe('0:59');
  });
  it('formats hours', () => {
    expect(formatTime(3661)).toBe('1:01:01');
  });
  it('handles null and negatives', () => {
    expect(formatTime(null)).toBe('0:00');
    expect(formatTime(-5)).toBe('0:00');
  });
});

describe('formatUptime', () => {
  it('formats ranges', () => {
    expect(formatUptime(5)).toBe('5s');
    expect(formatUptime(125)).toBe('2m 5s');
    expect(formatUptime(3 * 3600 + 12 * 60)).toBe('3h 12m');
    expect(formatUptime(86400 + 3600)).toBe('1d 1h');
  });
});

describe('formatUptime (ru)', () => {
  it('uses Russian short units', () => {
    expect(formatUptime(5, 'ru')).toBe('5 с');
    expect(formatUptime(125, 'ru')).toBe('2 мин 5 с');
    expect(formatUptime(3 * 3600 + 12 * 60, 'ru')).toBe('3 ч 12 мин');
    expect(formatUptime(86400 + 3600, 'ru')).toBe('1 д 1 ч');
  });
});

describe('qualityFromCodec', () => {
  it('maps flac to Lossless Reported, never Verified', () => {
    expect(qualityFromCodec('flac-mp4', null)).toBe(QualityStatus.LosslessReported);
    expect(qualityFromCodec('flac', null)).toBe(QualityStatus.LosslessReported);
  });
  it('maps mp3/aac bitrates', () => {
    expect(qualityFromCodec('mp3', 320)).toBe(QualityStatus.Lossy320);
    expect(qualityFromCodec('mp3', 192)).toBe(QualityStatus.Lossy192);
    expect(qualityFromCodec('aac', 256)).toBe(QualityStatus.Lossy192);
    expect(qualityFromCodec('aac', 96)).toBe(QualityStatus.Lossy);
    expect(qualityFromCodec('mp3', 128)).toBe(QualityStatus.Lossy);
  });
  it('returns Unknown for missing data', () => {
    expect(qualityFromCodec(null, null)).toBe(QualityStatus.Unknown);
    expect(qualityFromCodec('mp3', null)).toBe(QualityStatus.Unknown);
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  it('formats relative time', () => {
    expect(timeAgo('2026-12-10T11:59:48Z', now)).toBe('12s ago');
    expect(timeAgo('2026-12-10T11:57:00Z', now)).toBe('3m ago');
    expect(timeAgo('2026-12-10T09:00:00Z', now)).toBe('3h ago');
    expect(timeAgo(null, now)).toBe('');
  });
  it('uses Russian relative time', () => {
    expect(timeAgo('2026-12-10T11:59:48Z', now, 'ru')).toBe('12 с назад');
    expect(timeAgo('2026-12-10T11:57:00Z', now, 'ru')).toBe('3 мин назад');
    expect(timeAgo('2026-12-10T09:00:00Z', now, 'ru')).toBe('3 ч назад');
  });
});
