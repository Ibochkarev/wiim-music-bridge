import { QualityStatus } from '../types/enums';
import type { MessageKey } from '../i18n/en';

/**
 * Maps a quality status to its i18n key. `Lossless Verified` is intentionally
 * not representable: the renderer cannot confirm the decoded format.
 * @param {QualityStatus} quality
 * @returns {MessageKey}
 */
export function qualityKey(quality: QualityStatus): MessageKey {
  switch (quality) {
    case QualityStatus.LosslessReported:
      return 'quality.losslessReported';
    case QualityStatus.Lossy320:
      return 'quality.lossy320';
    case QualityStatus.Lossy192:
      return 'quality.lossy192';
    case QualityStatus.Unavailable:
      return 'quality.unavailable';
    default:
      return 'quality.unknown';
  }
}
