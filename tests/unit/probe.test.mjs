import test from 'node:test';
import assert from 'node:assert/strict';
import { detectFormat, qualityForFormat } from '../../src/streaming/probe.mjs';

/** FLAC header with STREAMINFO carrying sample rate, channels and bit depth. */
function flacBuffer(sampleRate, channels, bits) {
  const streamInfo = Buffer.alloc(34);
  const packed = (BigInt(sampleRate) << 44n) | (BigInt(channels - 1) << 41n) | (BigInt(bits - 1) << 36n) | 1000n;
  streamInfo.writeBigUInt64BE(packed, 10);
  return Buffer.concat([Buffer.from('fLaC', 'latin1'), Buffer.from([0x80, 0, 0, 34]), streamInfo]);
}

test('detects FLAC and reads STREAMINFO', () => {
  const format = detectFormat(flacBuffer(96000, 2, 24));
  assert.equal(format.codec, 'flac');
  assert.equal(format.container, 'flac');
  assert.equal(format.sampleRate, 96000);
  assert.equal(format.channels, 2);
  assert.equal(format.bitDepth, 24);
});

test('detects Ogg-FLAC (MIME is not trusted)', () => {
  const ogg = Buffer.concat([Buffer.from('OggS', 'latin1'), Buffer.alloc(20, 0), flacBuffer(48000, 2, 24)]);
  const format = detectFormat(ogg);
  assert.equal(format.codec, 'flac');
  assert.equal(format.container, 'ogg');
  assert.equal(format.sampleRate, 48000);
  assert.equal(format.bitDepth, 24);
});

test('detects WAV PCM parameters', () => {
  const fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(1, 0); // PCM
  fmt.writeUInt16LE(2, 2); // channels
  fmt.writeUInt32LE(44100, 4);
  fmt.writeUInt32LE(176400, 8);
  fmt.writeUInt16LE(4, 12);
  fmt.writeUInt16LE(16, 14);
  const wav = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.from([0, 0, 0, 0]), Buffer.from('WAVEfmt ', 'latin1'), Buffer.from([16, 0, 0, 0]), fmt]);
  const format = detectFormat(wav);
  assert.equal(format.codec, 'pcm');
  assert.equal(format.container, 'wav');
  assert.equal(format.sampleRate, 44100);
  assert.equal(format.bitDepth, 16);
});

test('detects MP3 (ID3 and frame sync)', () => {
  assert.equal(detectFormat(Buffer.from('ID3xxxxx', 'latin1')).codec, 'mp3');
  assert.equal(detectFormat(Buffer.from([0xff, 0xfb, 0x90, 0x00])).codec, 'mp3');
});

test('detects ADTS AAC with sample rate', () => {
  const format = detectFormat(Buffer.from([0xff, 0xf1, 0x50, 0x80, 0, 0, 0]));
  assert.equal(format.codec, 'aac');
  assert.equal(format.container, 'adts');
  assert.equal(format.sampleRate, 44100);
});

test('detects MP4 family', () => {
  const buf = Buffer.concat([Buffer.from([0, 0, 0, 0]), Buffer.from('ftypM4A ', 'latin1')]);
  assert.equal(detectFormat(buf).container, 'mp4');
});

test('unknown and empty buffers are safe', () => {
  assert.equal(detectFormat(Buffer.from([1, 2, 3, 4])).codec, 'unknown');
  assert.equal(detectFormat(Buffer.alloc(0)).codec, 'unknown');
});

test('qualityForFormat never promises more than the codec', () => {
  assert.equal(qualityForFormat({ codec: 'flac' }), 'lossless-verified');
  assert.equal(qualityForFormat({ codec: 'pcm' }), 'lossless-verified');
  assert.equal(qualityForFormat({ codec: 'mp3' }), 'lossy');
  assert.equal(qualityForFormat({ codec: 'aac' }), 'lossy');
  assert.equal(qualityForFormat({ codec: 'unknown' }), 'unknown');
});
