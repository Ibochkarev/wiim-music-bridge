import test from 'node:test';
import assert from 'node:assert/strict';
import { describeStream, streamInfoLabel } from '../../src/playback/stream-info.mjs';

test('describeStream returns null without a URI or for an unknown endpoint', () => {
  assert.equal(describeStream(''), null);
  assert.equal(describeStream('http://192.0.2.10:8899/media/song.mp3'), null);
});

test('Yandex stream uses recorded codec and bitrate', () => {
  const info = describeStream('http://192.0.2.10:8899/yandex/stream/42', {
    recentStreams: () => [
      { trackId: '42', codec: 'flac', contentType: 'audio/mp4', bitrate: 1411 },
      { trackId: 'other', codec: 'mp3', bitrate: 320 },
    ],
  });
  assert.equal(info.provider, 'yandex');
  assert.equal(info.codec, 'flac');
  assert.equal(info.mime, 'audio/mp4');
  assert.equal(info.bitrateKbps, 1411);
  assert.equal(info.lossless, true);
  assert.equal(streamInfoLabel(info), 'FLAC 1411 kbps');
});

test('Yandex stream without healthy diagnostics has no invented quality', () => {
  const info = describeStream('http://192.0.2.10:8899/yandex/stream/7', {
    recentStreams: () => [{ trackId: '7', codec: 'mp3', bitrate: 192, error: 'timeout' }],
  });
  assert.equal(info.codec, null);
  assert.equal(info.bitrateKbps, null);
  assert.equal(info.lossless, null);
  assert.equal(streamInfoLabel(info), 'Audio');
});

test('Zvuk stream uses recorded codec and stays explicit without diagnostics', () => {
  const info = describeStream('http://192.0.2.10:8899/zvuk/stream/12181204', {
    recentStreams: () => [{ trackId: '12181204', codec: 'flac-mp4', contentType: 'audio/mp4' }],
  });
  assert.equal(info.provider, 'zvuk');
  assert.equal(info.codec, 'flac-mp4');
  assert.equal(info.mime, 'audio/mp4');
  assert.equal(info.lossless, true);
  assert.equal(info.label, 'Zvuk');

  const empty = describeStream('http://192.0.2.10:8899/zvuk/stream/1', {});
  assert.equal(empty.codec, null);
  assert.equal(empty.lossless, null);
  assert.equal(streamInfoLabel(empty), 'Audio');
});

test('Lossless stream reads codec and resolution from the station probe', () => {
  const info = describeStream('http://192.0.2.10:8899/stream/lossless/radio%20calico', {
    lossless: {
      get: (id) =>
        id === 'radio calico'
          ? { name: 'Radio Calico', probe: { codec: 'flac', mime: 'application/ogg', sampleRate: 48000, bitDepth: 24 } }
          : null,
    },
  });
  assert.equal(info.provider, 'lossless');
  assert.equal(info.label, 'Radio Calico');
  assert.equal(info.codec, 'flac');
  assert.equal(info.sampleRate, 48000);
  assert.equal(info.bitDepth, 24);
  assert.equal(info.lossless, true);
  assert.equal(streamInfoLabel(info), 'FLAC 24/48');
});

test('unknown Lossless station stays explicit about missing data', () => {
  const info = describeStream('http://192.0.2.10:8899/stream/lossless/missing', { lossless: { get: () => null } });
  assert.equal(info.label, 'Lossless Radio');
  assert.equal(info.codec, null);
  assert.equal(info.lossless, null);
  assert.equal(streamInfoLabel(info), 'Audio');
});

test('Radio Record derives AAC bitrate from the stream URL', () => {
  const info = describeStream('http://192.0.2.10:8899/stream/radiorecord/station%3Arr_main', {
    recentStreams: () => [{ trackId: 'radiorecord:station:rr_main', mime: 'audio/aac', url: 'https://host/rr_main96.aacp' }],
  });
  assert.equal(info.provider, 'radiorecord');
  assert.equal(info.codec, 'aac');
  assert.equal(info.mime, 'audio/aac');
  assert.equal(info.bitrateKbps, 96);
  assert.equal(streamInfoLabel(info), 'AAC 96 kbps');
});

test('Radio Record without diagnostics still reports a conservative AAC default', () => {
  const info = describeStream('http://192.0.2.10:8899/stream/radiorecord/station%3Arr_main', {});
  assert.equal(info.mime, 'audio/aac');
  assert.equal(info.codec, 'aac');
  assert.equal(info.bitrateKbps, null);
});

test('PromoDJ defaults to MP3 and uses the observed MIME when available', () => {
  const uri = 'http://192.0.2.10:8899/stream/promodj/123';
  assert.equal(describeStream(uri, {}).codec, 'mp3');
  const info = describeStream(uri, { recentStreams: () => [{ trackId: 'promodj:123', mime: 'audio/mpeg' }] });
  assert.equal(info.codec, 'mp3');
  assert.equal(info.lossless, false);
});

test('streamInfoLabel handles an absent info object', () => {
  assert.equal(streamInfoLabel(null), '');
});
