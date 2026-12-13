import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStationStore } from '../../src/providers/lossless/station-store.mjs';
import { createLosslessRadio, qualityBucket, resolutionText, genreCategory } from '../../src/providers/lossless/lossless-radio.mjs';
import { createLosslessCatalog } from '../../src/catalog/lossless.mjs';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-lossless-'));
}

test('quality buckets come from real probe parameters', () => {
  assert.equal(qualityBucket({ sampleRate: 192000, bitDepth: 24 }), 'hi-res-192');
  assert.equal(qualityBucket({ sampleRate: 176400, bitDepth: 24 }), 'hi-res-192');
  assert.equal(qualityBucket({ sampleRate: 96000, bitDepth: 24 }), 'hi-res-96');
  assert.equal(qualityBucket({ sampleRate: 88200, bitDepth: 24 }), 'hi-res-96');
  assert.equal(qualityBucket({ sampleRate: 48000, bitDepth: 24 }), 'hi-res-48');
  assert.equal(qualityBucket({ sampleRate: 44100, bitDepth: 24 }), 'lossless-24');
  assert.equal(qualityBucket({ sampleRate: 48000, bitDepth: 16 }), 'lossless-other');
  assert.equal(qualityBucket({ sampleRate: 44100, bitDepth: 16 }), 'cd-quality');
  assert.equal(qualityBucket({ sampleRate: 48000, bitDepth: 0 }), null);
  assert.equal(qualityBucket(null), null);
  assert.equal(resolutionText({ sampleRate: 48000, bitDepth: 24 }), '24/48');
  assert.equal(resolutionText(null), '—');
});

test('curated catalog entries are unique and bucketed', () => {
  const curated = JSON.parse(fs.readFileSync(new URL('../../src/providers/lossless/curated.json', import.meta.url), 'utf8'));
  assert.ok(curated.length >= 8);
  const ids = new Set();
  const urls = new Set();
  for (const s of curated) {
    assert.ok(!ids.has(s.id), `duplicate id ${s.id}`);
    assert.ok(!urls.has(s.url), `duplicate url ${s.url}`);
    ids.add(s.id);
    urls.add(s.url);
    assert.ok(qualityBucket(s.probe), `${s.id} must have a quality bucket`);
  }
});

test('genre categories map free-form genres', () => {
  assert.equal(genreCategory('Jazz'), 'jazz');
  assert.equal(genreCategory('Classical'), 'classical');
  assert.equal(genreCategory('Trance'), 'trance');
  assert.equal(genreCategory('Dance / House'), 'dance');
  assert.equal(genreCategory('Electronic / Ambient'), 'electronic');
  assert.equal(genreCategory('Techno / Progressive'), 'electronic');
  assert.equal(genreCategory('Rock / Pop'), 'rock-pop');
  assert.equal(genreCategory('Podcast'), null);
});

test('station store persists and supports update/favorite/remove', () => {
  const dir = tmpDir();
  const store = createStationStore({ dataDir: dir });
  const station = store.add({ name: 'Test', url: 'https://example.com/stream', genre: 'Jazz' });
  assert.equal(store.list().length, 1);
  store.update(station.id, { description: 'desc', probe: { codec: 'flac' }, quality: 'lossless-verified' });
  store.setFavorite(station.id, true);

  const reloaded = createStationStore({ dataDir: dir });
  const saved = reloaded.get(station.id);
  assert.equal(saved.description, 'desc');
  assert.equal(saved.favorite, true);
  assert.equal(saved.probe.codec, 'flac');

  reloaded.remove(station.id);
  assert.equal(reloaded.list().length, 0);
  assert.equal(createStationStore({ dataDir: dir }).list().length, 0);
});

test('favorites work for curated stations too', () => {
  const dir = tmpDir();
  const store = createStationStore({ dataDir: dir });
  const radio = createLosslessRadio({ store, probe: async () => { throw new Error('unused'); } });
  assert.notEqual(radio.stations().find((s) => s.id === 'radio-calico')?.favorite, true);
  const updated = radio.setFavorite('radio-calico', true);
  assert.equal(updated.favorite, true);
  assert.equal(updated.name, 'Radio Calico');
  assert.equal(radio.byCategory('favorites').some((s) => s.id === 'radio-calico'), true);
  radio.setFavorite('radio-calico', false);
  assert.equal(radio.byCategory('favorites').some((s) => s.id === 'radio-calico'), false);
  assert.throws(() => radio.setFavorite('nope', true), /Station not found/);
});

test('station store rejects unknown fields and missing data', () => {
  const store = createStationStore({ dataDir: tmpDir() });
  assert.throws(() => store.add({ name: 'x' }), /name and url/);
  const station = store.add({ name: 'x', url: 'https://e.com/s', evil: 'drop me' });
  assert.equal(Object.prototype.hasOwnProperty.call(station, 'evil'), false);
});

test('lossless summary and categories use verified data only', async () => {
  const store = createStationStore({ dataDir: tmpDir() });
  // Fake probe: FLAC 24/96.
  const radio = createLosslessRadio({
    store,
    probe: async () => ({ ok: true, status: 200, contentType: 'audio/flac', format: { codec: 'flac', container: 'flac', sampleRate: 96000, bitDepth: 24, channels: 2 }, bytesRead: 1024 }),
  });
  const station = store.add({ name: 'Hi-Res Jazz', url: 'https://e.com/s', genre: 'Jazz' });
  await radio.validate(station.id);

  const summary = radio.summary();
  assert.equal(summary.best, 'hi-res-192');
  assert.equal(summary.bestText, '24/192');
  assert.ok(summary.lossless >= 1);
  assert.ok(radio.byCategory('hi-res-96').length >= 1);
  assert.ok(radio.byCategory('jazz').length >= 1);
});

test('lossless catalog builds categories and station DIDL', async () => {
  const store = createStationStore({ dataDir: tmpDir() });
  const radio = createLosslessRadio({ store, probe: async () => ({ ok: true, status: 200, contentType: 'application/ogg', format: { codec: 'flac', container: 'ogg', sampleRate: 48000, bitDepth: 24, channels: 2 }, bytesRead: 1024 }) });
  const station = store.add({ name: 'Radio Test', url: 'https://e.com/s', genre: 'Jazz' });
  await radio.validate(station.id);

  const catalog = createLosslessCatalog({ radio, baseUrl: 'http://192.0.2.10:8899', language: 'ru' });
  const root = await catalog.browse('lossless:root', 0, 50);
  assert.ok(root.items.some((i) => i.includes('Hi-Res 24/48')));
  assert.ok(root.items.some((i) => i.includes('Джаз')));

  // The curated Radio Calico station is also 24/48, so the bucket has >= 1 item.
  const page = await catalog.browse('lossless:quality:hi-res-48', 0, 50);
  assert.ok(page.total >= 1);
  const item = page.items.find((i) => i.includes(station.id));
  assert.ok(item);
  assert.match(item, /audioBroadcast/);
  assert.match(item, /http:\/\/192\.0\.2\.10:8899\/stream\/lossless\//);
  assert.match(item, /application\/ogg/);
});
