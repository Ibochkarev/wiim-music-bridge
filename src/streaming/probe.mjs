import { safeFollow } from '../security/safe-url.mjs';

// Audio format detection from the first bytes of a stream.
// MIME types and file extensions are not trusted (e.g. Ogg-FLAC is often
// served as application/ogg).

const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

/**
 * Parses the FLAC STREAMINFO metadata block.
 * @param {Buffer} buf
 * @param {number} offset index of the "fLaC" marker
 * @returns {{ sampleRate?: number, bitDepth?: number, channels?: number } | null}
 */
function parseFlacStreamInfo(buf, offset) {
  // 'fLaC' (4) + block header (4) + STREAMINFO (34)
  if (buf.length < offset + 4 + 4 + 18) return null;
  const blockType = buf[offset + 4] & 0x7f;
  if (blockType !== 0) return null;
  const p = offset + 8;
  // min/max blocksize (2+2), min/max framesize (3+3)
  const i = p + 10;
  const b = buf.subarray(i, i + 8);
  if (b.length < 8) return null;
  const sampleRate = (b[0] << 12) | (b[1] << 4) | (b[2] >> 4);
  const channels = ((b[2] >> 1) & 0x07) + 1;
  const bitDepth = (((b[2] & 0x01) << 4) | (b[3] >> 4)) + 1;
  return { sampleRate, bitDepth, channels };
}

/**
 * Detects codec/container from a buffer prefix.
 * @param {Buffer} buf
 * @returns {{ codec: string, container: string, sampleRate?: number, bitDepth?: number, channels?: number }}
 */
export function detectFormat(buf) {
  if (!buf || buf.length < 4) return { codec: 'unknown', container: 'unknown' };
  const head = buf.subarray(0, 4).toString('latin1');

  if (head === 'fLaC') {
    const info = parseFlacStreamInfo(buf, 0) || {};
    return { codec: 'flac', container: 'flac', ...info };
  }

  if (head === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WAVE') {
    // Walk chunks to 'fmt '.
    let offset = 12;
    while (offset + 8 <= buf.length) {
      const id = buf.subarray(offset, offset + 4).toString('latin1');
      const size = buf.readUInt32LE(offset + 4);
      if (id === 'fmt ' && offset + 8 + 16 <= buf.length) {
        const p = offset + 8;
        const channels = buf.readUInt16LE(p + 2);
        const sampleRate = buf.readUInt32LE(p + 4);
        const bits = buf.readUInt16LE(p + 14);
        return { codec: 'pcm', container: 'wav', sampleRate, bitDepth: bits, channels };
      }
      offset += 8 + size + (size % 2);
    }
    return { codec: 'pcm', container: 'wav' };
  }

  if (head === 'OggS') {
    // Ogg-FLAC: the first packet contains 0x7f "FLAC" ... "fLaC" STREAMINFO.
    const marker = buf.indexOf('fLaC', 0, 'latin1');
    const info = marker !== -1 ? parseFlacStreamInfo(buf, marker) : null;
    if (marker !== -1) return { codec: 'flac', container: 'ogg', ...(info || {}) };
    return { codec: 'vorbis-or-opus', container: 'ogg' };
  }

  if (head.startsWith('ID3')) {
    return { codec: 'mp3', container: 'mp3' };
  }
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) {
    if ((buf[1] & 0x06) === 0) {
      // ADTS AAC
      const ratesIndex = (buf[2] >> 2) & 0x0f;
      const channels = ((buf[2] & 0x01) << 2) | ((buf[3] >> 6) & 0x03);
      return { codec: 'aac', container: 'adts', sampleRate: AAC_RATES[ratesIndex], channels: channels || undefined };
    }
    return { codec: 'mp3', container: 'mp3' };
  }
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') {
    return { codec: 'mp4-family', container: 'mp4' };
  }
  return { codec: 'unknown', container: 'unknown' };
}

/**
 * Fetches a small prefix of a stream and detects its format.
 * Never downloads the whole stream.
 *
 * @param {string} url
 * @param {{ fetchImpl?: typeof fetch, maxBytes?: number, timeoutMs?: number }} [options]
 * @returns {Promise<{ ok: boolean, status: number, contentType: string|null, format: ReturnType<typeof detectFormat>, bytesRead: number }>}
 */
export async function probeStream(url, { fetchImpl = fetch, maxBytes = 65536, timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { headers: { Range: `bytes=0-${maxBytes - 1}` }, signal: controller.signal, redirect: 'follow' });
    const reader = res.body?.getReader();
    /** @type {Buffer[]} */
    const chunks = [];
    let bytesRead = 0;
    while (reader && bytesRead < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      bytesRead += value.length;
    }
    try {
      await reader?.cancel();
    } catch {}
    const buf = Buffer.concat(chunks).subarray(0, maxBytes);
    return {
      ok: res.ok,
      status: res.status,
      contentType: res.headers.get('content-type'),
      format: detectFormat(buf),
      bytesRead,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Human-readable quality status from a detected format.
 * @param {{ codec: string }} format
 * @returns {'lossless-verified'|'lossy'|'unknown'}
 */
export function qualityForFormat(format) {
  const codec = String(format.codec || '').toLowerCase();
  if (codec === 'flac' || codec === 'pcm') return 'lossless-verified';
  if (codec === 'mp3' || codec === 'aac') return 'lossy';
  return 'unknown';
}

/**
 * SSRF-safe probe of a user-supplied URL: follows redirects with address
 * validation and reads only a small prefix.
 *
 * @param {string} url
 * @param {{ maxBytes?: number, timeoutMs?: number }} [options]
 * @returns {Promise<{ ok: boolean, status: number, contentType: string|null, format: ReturnType<typeof detectFormat>, bytesRead: number }>}
 */
export async function probeUrl(url, { maxBytes = 65536, timeoutMs = 8000 } = {}) {
  const { response } = await safeFollow(url, {
    headers: { Range: `bytes=0-${maxBytes - 1}`, 'User-Agent': 'WiiM-Music-Bridge' },
    timeoutMs,
  });
  /** @type {Buffer[]} */
  const chunks = [];
  let bytesRead = 0;
  await new Promise((resolve) => {
    const finish = () => resolve(undefined);
    const timer = setTimeout(() => {
      response.destroy();
      finish();
    }, 3000);
    response.on('data', (chunk) => {
      chunks.push(Buffer.from(chunk));
      bytesRead += chunk.length;
      if (bytesRead >= maxBytes) response.destroy();
    });
    response.on('end', () => {
      clearTimeout(timer);
      finish();
    });
    response.on('close', () => {
      clearTimeout(timer);
      finish();
    });
    response.on('error', () => {
      clearTimeout(timer);
      finish();
    });
  });
  const buf = Buffer.concat(chunks).subarray(0, maxBytes);
  const status = response.statusCode || 0;
  return {
    ok: status > 0 && status < 400,
    status,
    contentType: response.headers['content-type'] || null,
    format: detectFormat(buf),
    bytesRead,
  };
}
