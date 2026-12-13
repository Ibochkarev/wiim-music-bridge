import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parsePodcastFeed, parseDuration, episodeKey, createPodcastProvider } from '../../src/providers/podcast/podcast.mjs';
import { createProgressStore, playingYandexTrackId } from '../../src/providers/yandex/progress-store.mjs';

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

test('playingYandexTrackId matches only yandex stream URIs', () => {
  assert.equal(playingYandexTrackId('http://192.168.1.108:8899/yandex/stream/103855234'), '103855234');
  assert.equal(playingYandexTrackId('http://192.168.1.108:8899/stream/podcasts/prismatic%3A04b683d1a91b'), null);
  assert.equal(playingYandexTrackId('https://cdn.example/ep49.mp3'), null);
  assert.equal(playingYandexTrackId(''), null);
  assert.equal(playingYandexTrackId(undefined), null);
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
