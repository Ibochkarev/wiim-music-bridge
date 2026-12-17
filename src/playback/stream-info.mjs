/**
 * Describes the quality of the stream currently loaded on the renderer.
 * The WiiM device does not report codec/bitrate, so this is derived only from
 * server-side facts: provider catalogs and recorded stream diagnostics.
 *
 * @param {string} uri renderer TrackURI
 * @param {{ lossless?: any, recentStreams?: () => any[] }} deps
 * @returns {{ provider: string, codec: string|null, mime: string|null, sampleRate: number|null, bitDepth: number|null, bitrateKbps: number|null, lossless: boolean|null, label: string } | null}
 */
export function describeStream(uri, deps = {}) {
  if (!uri) return null;
  const recent = (deps.recentStreams ? deps.recentStreams() : []) || [];

  // Yandex Music: the proxy records codec/bitrate for every stream it serves.
  const yandex = /\/yandex\/stream\/([^/?#]+)/.exec(uri);
  if (yandex) {
    const id = decodeURIComponent(yandex[1]);
    const entry = recent.find((s) => !s.error && String(s.trackId) === id);
    return {
      provider: 'yandex',
      codec: entry?.codec ?? null,
      mime: entry?.contentType ?? null,
      sampleRate: null,
      bitDepth: null,
      bitrateKbps: entry?.bitrate ?? null,
      lossless: entry?.codec ? String(entry.codec).startsWith('flac') : null,
      label: 'Yandex Music',
    };
  }

  // Zvuk: the proxy records codec/bitrate for every stream it serves.
  const zvuk = /\/zvuk\/stream\/([^/?#]+)/.exec(uri);
  if (zvuk) {
    const id = decodeURIComponent(zvuk[1]);
    const entry = recent.find((s) => !s.error && String(s.trackId) === id);
    return {
      provider: 'zvuk',
      codec: entry?.codec ?? null,
      mime: entry?.contentType ?? null,
      sampleRate: null,
      bitDepth: null,
      bitrateKbps: entry?.bitrate ?? null,
      lossless: entry?.codec ? String(entry.codec).startsWith('flac') : null,
      label: 'Zvuk',
    };
  }

  // Lossless Radio: curated/user station probe (codec, resolution).
  const lossless = /\/stream\/lossless\/([^/?#]+)/.exec(uri);
  if (lossless) {
    const station = deps.lossless ? deps.lossless.get(decodeURIComponent(lossless[1])) : null;
    const probe = station?.probe || {};
    const codec = probe.codec ?? null;
    return {
      provider: 'lossless',
      codec,
      mime: probe.mime ?? null,
      sampleRate: probe.sampleRate ?? null,
      bitDepth: probe.bitDepth ?? null,
      bitrateKbps: null,
      lossless: codec ? codec === 'flac' || codec === 'pcm' : null,
      label: station?.name || 'Lossless Radio',
    };
  }

  // Radio Record / PromoDJ: MIME and (for AAC) the bitrate from the stream URL.
  const radio = /\/stream\/(radiorecord|promodj)\/([^/?#]+)/.exec(uri);
  if (radio) {
    const provider = radio[1];
    const itemId = decodeURIComponent(radio[2]);
    const entry = recent.find((s) => !s.error && String(s.trackId) === `${provider}:${itemId}`);
    const mime = entry?.mime ?? (provider === 'promodj' ? 'audio/mpeg' : 'audio/aac');
    const aacBitrate = entry?.url ? Number((/(\d+)\.aacp/.exec(entry.url) || [])[1] || 0) : 0;
    const codec = mime.includes('aac') ? 'aac' : mime.includes('mpeg') ? 'mp3' : null;
    return {
      provider,
      codec,
      mime,
      sampleRate: null,
      bitDepth: null,
      bitrateKbps: aacBitrate || null,
      lossless: codec ? false : null,
      label: provider === 'radiorecord' ? 'Radio Record' : 'PromoDJ',
    };
  }

  return null;
}

/**
 * Compact human label, e.g. "FLAC 24/48", "AAC 96 kbps", "MP3".
 * @param {ReturnType<typeof describeStream>} info
 * @returns {string}
 */
export function streamInfoLabel(info) {
  if (!info) return '';
  const codec = (info.codec || '').toUpperCase();
  const parts = [codec || 'Audio'];
  if (info.sampleRate) parts.push(`${info.bitDepth || '?'}/${Math.round(info.sampleRate / 1000)}`);
  if (info.bitrateKbps) parts.push(`${info.bitrateKbps} kbps`);
  return parts.join(' ');
}
