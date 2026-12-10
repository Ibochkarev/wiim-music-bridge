import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStationCatalog, bestDirectStream } from '../../src/providers/radiorecord/catalog-parser.mjs';

// Real record shape from radiorecord.ru, with escaped quotes as on the site.
const ambient = [
  '[42650,"ambient","Ambient",59,false,[[276,"CHILL"],[992,"Сон"]],',
  '"https://radiorecord.ru/station/ambient",',
  '[["https://hls-01-radiorecord.hostingradio.ru/record-ambient/playlist.m3u8","hls"],',
  '["https://radiorecord.hostingradio.ru/ambient96.aacp","aac"],',
  '["https://radiorecord.hostingradio.ru/ambient64.aacp","aac"]],',
  '"ambient","https://www.radiorecord.ru/upload/iblock/094/ambient.jpeg",',
  '"https://www.radiorecord.ru/upload/stations_images/ambient_image600_gray_outline.png?a=1","https://www.radiorecord.ru/upload/stations_images/ambient_image600_white_fill.png?a=1",null]',
].join('');
const record = [
  '[15016,"record","Record",59,false,[[276,"CHILL"]],',
  '"https://radiorecord.ru/station/record",',
  '[["https://radiorecord.hostingradio.ru/rr_main96.aacp","aac"],',
  '["https://radiorecord.hostingradio.ru/rr_main64.aacp","aac"]],',
  '"record","https://www.radiorecord.ru/upload/iblock/fd8/record_new.jpeg",',
  '"https://www.radiorecord.ru/upload/stations_images/record_image600_gray_outline.png?a=2","https://www.radiorecord.ru/upload/stations_images/record_image600_white_fill.png?a=2",null]',
].join('');
// The catalog is embedded in a JS string, so quotes are escaped in the HTML.
const HTML = `<script>self.__next_f.push([1,"...[[${ambient},${record}]..."])</script>`.replace(/"/g, '\\"');

test('parses stations, streams and covers from the official HTML', () => {
  const stations = parseStationCatalog(HTML);
  assert.equal(stations.length, 2);

  const rec = stations.find((s) => s.slug === 'record');
  assert.equal(rec.id, '15016');
  assert.equal(rec.name, 'Record');
  assert.equal(rec.coverUrl, 'https://www.radiorecord.ru/upload/iblock/fd8/record_new.jpeg');
  assert.match(rec.iconUrl, /record_image600_gray_outline/);
  assert.equal(rec.streams.length, 2);

  const amb = stations.find((s) => s.slug === 'ambient');
  assert.equal(amb.streams.length, 3);
  assert.equal(amb.streams[0].type, 'hls');
});

test('bestDirectStream prefers the highest AAC bitrate and never HLS', () => {
  const stations = parseStationCatalog(HTML);
  const amb = stations.find((s) => s.slug === 'ambient');
  const best = bestDirectStream(amb);
  assert.equal(best.url, 'https://radiorecord.hostingradio.ru/ambient96.aacp');
  assert.equal(best.mime, 'audio/aac');

  assert.equal(
    bestDirectStream({ id: '1', slug: 'x', name: 'X', pageUrl: '', coverUrl: '', iconUrl: null, streams: [{ url: 'https://hls/x.m3u8', type: 'hls' }], categories: [] }),
    null
  );
});

test('empty or unrelated HTML yields no stations', () => {
  assert.deepEqual(parseStationCatalog(''), []);
  assert.deepEqual(parseStationCatalog('<html>hello</html>'), []);
});
