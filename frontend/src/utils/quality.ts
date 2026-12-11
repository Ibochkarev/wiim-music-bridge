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
    case QualityStatus.Lossy:
      return 'quality.lossy';
    case QualityStatus.Unavailable:
      return 'quality.unavailable';
    default:
      return 'quality.unknown';
  }
}

/**
 * Maps a UPnP transport state to an i18n key.
 * @param {string|null|undefined} state
 * @returns {MessageKey}
 */
export function transportStateKey(state: string | null | undefined): MessageKey {
  switch (state) {
    case 'PLAYING':
      return 'player.state.playing';
    case 'PAUSED_PLAYBACK':
    case 'PAUSED':
      return 'player.state.paused';
    case 'STOPPED':
      return 'player.state.stopped';
    case 'TRANSITIONING':
      return 'player.state.transitioning';
    case 'NO_MEDIA_PRESENT':
      return 'player.state.noMedia';
    default:
      return 'player.state.unknown';
  }
}
