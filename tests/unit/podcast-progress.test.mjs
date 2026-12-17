import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parsePodcastFeed, parseDuration, episodeKey, createPodcastProvider, parseMp3FrameHeader, estimateBitrateKbps } from '../../src/providers/podcast/podcast.mjs';
import { createFeedStore } from '../../src/providers/podcast/feed-store.mjs';
import { createProgressStore, playingTrackId, playingPodcastEpisodeId } from '../../src/playback/progress-store.mjs';

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>PRISMATIC</title>
<itunes:image href="https://example.com/cover.jpg"/>
<item><title>Episode 049</title><pubDate>Fri, 04 Dec 2026 15:00:00 GMT</pubDate>
<guid>ep-49</guid><itunes:duration>01:00:01</itunes:duration>
<enclosure url="https://cdn.example/ep49.mp3" type="audio/mpeg" length="57700519"/></item>
<item><title>Episode 048 &amp; More</title><pubDate>Fri, 27 Nov 2026 15:00:00 GMT</pubDate>
<enclosure url="https://cdn.example/ep48.mp3" type="audio/mpeg"/></item>
<item><title>No enclosure</title></item>
</channel></rss>`;

test('parsePodcastFeed extracts show and episodes, skips enclosure-less items', () => {
  const feed = parsePodcastFeed(SAMPLE, 'prismatic');
  assert.equal(feed.title, 'PRISMATIC');
  assert.equal(feed.cover, 'https://example.com/cover.jpg');
  assert.equal(feed.episodes.length, 2);
  assert.equal(feed.episodes[0].title, 'Episode 049');
  assert.equal(feed.episodes[0].enclosureUrl, 'https://cdn.example/ep49.mp3');
  assert.equal(feed.episodes[0].durationSec, 3601);
  assert.equal(feed.episodes[1].title, 'Episode 048 & More');
  assert.match(feed.episodes[0].id, /^prismatic:[0-9a-f]{12}$/);
  assert.equal(episodeKey('ep-49'), episodeKey('ep-49'));
});

test('parseDuration handles h:mm:ss, mm:ss and seconds', () => {
  assert.equal(parseDuration('01:00:01'), 3601);
  assert.equal(parseDuration('12:34'), 754);
  assert.equal(parseDuration('3600'), 3600);
  assert.equal(parseDuration(''), null);
  assert.equal(parseDuration('abc'), null);
});

test('progress store persists per-album position across reloads', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-progress-'));
  const store = createProgressStore({ dataDir: dir });
  assert.equal(store.get('22265729'), null);
  store.set('22265729', { trackId: '103855234', positionSec: 191 });
  const reloaded = createProgressStore({ dataDir: dir });
  const entry = reloaded.get('22265729');
  assert.equal(entry.trackId, '103855234');
  assert.equal(entry.positionSec, 191);
  reloaded.set('22265729', { trackId: '103855235', positionSec: -5 });
  assert.equal(reloaded.get('22265729').positionSec, 0);
});

test('playingTrackId matches yandex and zvuk stream URIs', () => {
  assert.equal(playingTrackId('http://192.168.1.108:8899/yandex/stream/103855234'), '103855234');
  assert.equal(playingTrackId('http://192.168.1.108:8899/zvuk/stream/12181204'), '12181204');
  assert.equal(playingTrackId('http://192.168.1.108:8899/stream/podcasts/prismatic%3A04b683d1a91b'), null);
  assert.equal(playingTrackId('https://cdn.example/ep49.mp3'), null);
  assert.equal(playingTrackId(''), null);
  assert.equal(playingTrackId(undefined), null);
});

test('playingPodcastEpisodeId matches only podcast proxy URIs', () => {
  assert.equal(playingPodcastEpisodeId('http://192.168.1.108:8899/stream/podcasts/hexagon%3A3022512535f5'), 'hexagon:3022512535f5');
  assert.equal(playingPodcastEpisodeId('http://192.168.1.108:8899/yandex/stream/103855234'), null);
  assert.equal(playingPodcastEpisodeId(''), null);
});

test('parseDuration treats zero as unknown (Radio Record feeds)', () => {
  assert.equal(parseDuration('0'), null);
  assert.equal(parseDuration('0:00:00'), null);
  assert.equal(parseDuration('1:00:00'), 3600);
});

test('parseMp3FrameHeader reads bitrate, skipping an ID3v2 tag', () => {
  // MPEG1 Layer III, 320 kbps (0xE), 44100 Hz (index 0): FF FB E0 00
  const plain = Buffer.from([0xff, 0xfb, 0xe0, 0x00, 0x11, 0x22]);
  assert.deepEqual(parseMp3FrameHeader(plain), { bitrateKbps: 320, sampleRate: 44100 });
  // ID3v2 with a 10-byte tag body, then the frame.
  const id3 = Buffer.concat([
    Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0a]),
    Buffer.alloc(10),
    plain,
  ]);
  assert.deepEqual(parseMp3FrameHeader(id3), { bitrateKbps: 320, sampleRate: 44100 });
  assert.equal(parseMp3FrameHeader(Buffer.from('not audio at all.....')), null);
});

test('estimateBitrateKbps uses enclosure length and duration', () => {
  assert.equal(estimateBitrateKbps({ lengthBytes: 144_000_000, durationSec: 3600 }), 320);
  assert.equal(estimateBitrateKbps({ lengthBytes: 0, durationSec: 3600 }), null);
  assert.equal(estimateBitrateKbps({ bitrateKbps: 256, lengthBytes: 144_000_000, durationSec: 3600 }), 256);
});

test('parsePodcastFeed captures enclosure length', () => {
  const xml = `<rss><channel><title>S</title><item><title>E1</title><enclosure url="https://x/e1.mp3" length="144000000" type="audio/mpeg"/><itunes:duration>1:00:00</itunes:duration></item></channel></rss>`;
  const feed = parsePodcastFeed(xml, 'show');
  assert.equal(feed.episodes[0].lengthBytes, 144_000_000);
  assert.equal(estimateBitrateKbps(feed.episodes[0]), 320);
});

test('feed store persists custom feeds, dedupes by url, removes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-feeds-'));
  const store = createFeedStore({ dataDir: dir });
  assert.deepEqual(store.list(), []);
  const feed = store.add({ url: 'https://example.com/feed.xml', title: 'Mine' });
  assert.equal(feed.custom, true);
  assert.match(feed.id, /^custom-/);
  const dup = store.add({ url: 'https://example.com/feed.xml', title: 'Again' });
  assert.equal(dup.id, feed.id);
  assert.equal(store.list().length, 1);
  assert.throws(() => store.add({ url: 'ftp://x/feed.xml' }), /http\(s\)/);
  const reloaded = createFeedStore({ dataDir: dir });
  assert.equal(reloaded.list()[0].title, 'Mine');
  reloaded.remove(feed.id);
  assert.deepEqual(reloaded.list(), []);
  assert.throws(() => reloaded.remove('nope'), /not found/);
});

test('progress store list() and custom file name, keeps title/cover/showId', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-progress2-'));
  const store = createProgressStore({ dataDir: dir, fileName: 'podcast-progress.json' });
  store.set('hexagon:abc', { trackId: 'hexagon:abc', positionSec: 191, title: 'Episode 619', showId: 'hexagon' });
  store.set('asot:def', { trackId: 'asot:def', positionSec: 50 });
  const entries = store.list();
  assert.equal(entries.length, 2);
  const hex = entries.find((e) => e.key === 'hexagon:abc');
  assert.equal(hex.title, 'Episode 619');
  assert.equal(hex.showId, 'hexagon');
  assert.equal(hex.positionSec, 191);
  const reloaded = createProgressStore({ dataDir: dir, fileName: 'podcast-progress.json' });
  assert.equal(reloaded.get('hexagon:abc').positionSec, 191);
  assert.equal(reloaded.get('hexagon:abc').title, 'Episode 619');
});

test('searchEpisodes finds episodes across all feeds (fake fetch)', async () => {
  const fetchImpl = async () => new Response(SAMPLE, { status: 200 });
  const provider = createPodcastProvider({ fetchImpl });
  const all = await provider.searchEpisodes('episode 049');
  assert.ok(all.total >= 13, `expected a match per show, got ${all.total}`);
  assert.equal(all.items[0].showId, 'prismatic');
  const page = await provider.searchEpisodes('episode', { offset: 0, limit: 5 });
  assert.equal(page.items.length, 5);
  assert.ok(page.total >= 26);
  const none = await provider.searchEpisodes('zzz-no-such-title');
  assert.equal(none.total, 0);
});

test('podcast provider falls back to fallbackUrl when primary feed fails', async () => {
  const fetchImpl = async (url) =>
    String(url).includes('miroppb')
      ? new Response('', { status: 502 })
      : new Response(SAMPLE, { status: 200 });
  const provider = createPodcastProvider({ fetchImpl });
  const eps = await provider.episodes('asot');
  assert.equal(eps.length, 2);
  assert.equal(eps[0].title, 'Episode 049');
  const resolved = await provider.resolve(eps[0].id);
  assert.equal(resolved.url, 'https://cdn.example/ep49.mp3');
  assert.equal(resolved.mime, 'audio/mpeg');
  assert.equal(resolved.infinite, false);
});

test('podcast provider caches failures briefly instead of refetching', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return new Response('', { status: 503 });
  };
  const provider = createPodcastProvider({ fetchImpl });
  await assert.rejects(() => provider.episodes('asot'));
  const afterFirst = calls;
  assert.ok(afterFirst >= 2, 'primary and fallback were both tried');
  await assert.rejects(() => provider.episodes('asot'));
  assert.equal(calls, afterFirst, 'second load within FAIL_TTL must not refetch');
});
