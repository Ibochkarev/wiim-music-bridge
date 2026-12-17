import test from 'node:test';
import assert from 'node:assert/strict';
import { xmlEscape, formatDuration, didlEnvelope, yandexTrackToDidl, zvukTrackToDidl, didlContainer } from '../../src/dlna/didl.mjs';

test('xmlEscape escapes XML special characters', () => {
  assert.equal(xmlEscape(`<a & "b" 'c'>`), '&lt;a &amp; &quot;b&quot; &apos;c&apos;&gt;');
  assert.equal(xmlEscape(''), '');
});

test('formatDuration formats seconds as H:MM:SS', () => {
  assert.equal(formatDuration(0), '0:00:00');
  assert.equal(formatDuration(75), '0:01:15');
  assert.equal(formatDuration(3661), '1:01:01');
  assert.equal(formatDuration(-5), '0:00:00');
});

test('didlEnvelope contains required namespaces', () => {
  const xml = didlEnvelope('');
  assert.match(xml, /DIDL-Lite/);
  assert.match(xml, /urn:schemas-upnp-org:metadata-1-0\/DIDL-Lite\//);
});

test('didlContainer escapes the title', () => {
  const xml = didlContainer('id:1', '0', 'A & B', 3);
  assert.match(xml, /<dc:title>A &amp; B<\/dc:title>/);
  assert.match(xml, /childCount="3"/);
});

test('yandexTrackToDidl builds a playable item', () => {
  const xml = yandexTrackToDidl(
    { id: 42, track_id: 42, title: 'Song', artist: 'Artist', album: 'Album', duration_sec: 65, cover: 'https://example.invalid/c.jpg' },
    'yandex:liked',
    'http://192.0.2.10:8899'
  );
  assert.match(xml, /id="ytrack:42"/);
  assert.match(xml, /parentID="yandex:liked"/);
  assert.match(xml, /duration="0:01:05"/);
  assert.match(xml, /http:\/\/192\.0\.2\.10:8899\/yandex\/stream\/42/);
  assert.match(xml, /upnp:albumArtURI/);
});

test('zvukTrackToDidl builds a playable item', () => {
  const xml = zvukTrackToDidl(
    { track_id: '77', title: 'Song & More', artist: 'Artist', album: 'Album', duration_sec: 65 },
    'zvuk:liked',
    'http://192.0.2.10:8899'
  );
  assert.match(xml, /id="ztrack:77"/);
  assert.match(xml, /parentID="zvuk:liked"/);
  assert.match(xml, /duration="0:01:05"/);
  assert.match(xml, /http:\/\/192\.0\.2\.10:8899\/zvuk\/stream\/77/);
  assert.match(xml, /<dc:title>Song &amp; More<\/dc:title>/);
  assert.match(xml, /protocolInfo="http-get:\*:audio\/mpeg:\*"/);
});
