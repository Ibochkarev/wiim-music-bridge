import test from 'node:test';
import assert from 'node:assert/strict';
import { createRadioRecord } from '../../src/providers/radiorecord/radio-record.mjs';

const stationRecord = (id, slug, name, streams) =>
  `[${id},"${slug}","${name}",59,false,[[276,"CHILL"]],"https://radiorecord.ru/station/${slug}",${streams},"${slug}","https://www.radiorecord.ru/upload/iblock/${slug}.jpeg","https://www.radiorecord.ru/upload/stations_images/${slug}.png",null]`;

const SITE_HTML = `<script>self.__next_f.push([1,"...[[${stationRecord('15016', 'record', 'Record', '[["https://radiorecord.hostingradio.ru/rr_main96.aacp","aac"],["https://radiorecord.hostingradio.ru/rr_main64.aacp","aac"]]')},${stationRecord('42650', 'ambient', 'Ambient', '[["https://hls/x.m3u8","hls"],["https://radiorecord.hostingradio.ru/ambient96.aacp","aac"]]')}]..."])</script>`.replace(/"/g, '\\"');

/**
 * Minimal fetch mock: routes by URL substring and counts calls.
 */
function mockFetch() {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    if (String(url).includes('radiorecord.ru/') && !String(url).includes('app-api')) {
      return new Response(SITE_HTML, { status: 200, headers: { 'content-type': 'text/html' } });
    }
    if (String(url).endsWith('/podcasts/')) {
      return new Response(JSON.stringify({ result: [{ id: 7, name: 'Pod', description: 'd', cover_vertical: 'https://img/p.png', talk_show: 1 }] }), { status: 200 });
    }
    if (String(url).includes('/podcast/?id=7')) {
      return new Response(
        JSON.stringify({
          result: {
            tracks: [
              { id: 11, song: 'Episode 1', artist: 'Host', link: 'https://itunes.radiorecord.ru/ep11.mp3', image600: 'https://img/e.jpg', created_at: 1796842469 },
            ],
          },
        }),
        { status: 200 }
      );
    }
    return new Response('not found', { status: 404 });
  };
  return { impl, calls };
}

test('stations and categories come from the official catalog', async () => {
  const { impl, calls } = mockFetch();
  const provider = createRadioRecord({ fetchImpl: impl });
  const stations = await provider.stations();
  assert.equal(stations.length, 2);
  assert.equal(stations[0].name, 'Record');
  const categories = await provider.categories();
  assert.deepEqual(categories, [{ id: '276', name: 'CHILL' }]);
  // Catalog is cached: only one site request.
  await provider.stations();
  assert.equal(calls.filter((c) => c.includes('radiorecord.ru/')).length, 1);
});

test('resolve returns the best AAC stream and never HLS', async () => {
  const { impl } = mockFetch();
  const provider = createRadioRecord({ fetchImpl: impl });
  const stream = await provider.resolve('station:42650');
  assert.equal(stream.url, 'https://radiorecord.hostingradio.ru/ambient96.aacp');
  assert.equal(stream.mime, 'audio/aac');
  assert.equal(stream.infinite, true);
  await assert.rejects(() => provider.resolve('station:missing'), /not found/);
});

test('podcasts, episodes and episode resolution', async () => {
  const { impl } = mockFetch();
  const provider = createRadioRecord({ fetchImpl: impl });
  const podcasts = await provider.podcasts();
  assert.equal(podcasts[0].name, 'Pod');

  const episodes = await provider.podcastEpisodes('7');
  assert.equal(episodes.length, 1);
  assert.equal(episodes[0].title, 'Episode 1');
  assert.equal(episodes[0].cover, 'https://img/e.jpg');

  const stream = await provider.resolve('episode:7:11');
  assert.equal(stream.url, 'https://itunes.radiorecord.ru/ep11.mp3');
  assert.equal(stream.infinite, false);
  await assert.rejects(() => provider.resolve('episode:7:999'), /not found/);
  await assert.rejects(() => provider.resolve('nope'), /Unknown/);
});

test('HTTP errors surface as provider errors', async () => {
  const provider = createRadioRecord({ fetchImpl: async () => new Response('boom', { status: 500 }) });
  await assert.rejects(() => provider.podcasts(), /HTTP 500/);
});

test('a failed refresh keeps the last good station catalog', async () => {
  const { impl } = mockFetch();
  let online = true;
  const provider = createRadioRecord({
    fetchImpl: (url) => (online ? impl(url) : Promise.reject(new Error('ECONNRESET'))),
  });
  const first = await provider.stations();
  online = false;
  const second = await provider.stations({ refresh: true });
  assert.deepEqual(second, first);
});

test('a failed podcast refresh keeps the last good list', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { impl } = mockFetch();
  let online = true;
  const provider = createRadioRecord({
    fetchImpl: (url) => (online ? impl(url) : Promise.reject(new Error('ECONNRESET'))),
  });
  const first = await provider.podcasts();
  online = false;
  t.mock.timers.tick(11 * 60_000);
  const second = await provider.podcasts();
  assert.deepEqual(second, first);
});
