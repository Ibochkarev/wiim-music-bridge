import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlaybackState } from '../../src/playback/state.mjs';

/**
 * Fake controller whose AVTransport answers follow a scripted sequence of
 * GetTransportInfo/GetPositionInfo responses (one pair per poll).
 * @param {Array<{ transport: string, uri: string, rel: string, dur: string }>} script
 */
function scriptedController(script) {
  let i = -1;
  const device = { id: 'dev1', friendlyName: 'WiiM Pro', modelName: 'WiiM Pro', ip: '192.0.2.20', online: true };
  return {
    selected: () => device,
    av: async (action) => {
      if (action === 'GetTransportInfo') {
        i++;
        return { CurrentTransportState: script[Math.min(i, script.length - 1)].transport, CurrentTransportStatus: 'OK' };
      }
      if (action === 'GetPositionInfo') {
        const step = script[Math.min(i, script.length - 1)];
        return { TrackURI: step.uri, TrackMetaData: '', TrackDuration: step.dur, RelTime: step.rel };
      }
      return {};
    },
    rc: async () => ({ CurrentVolume: '40', CurrentMute: '0' }),
  };
}

function makeState(script, ends) {
  const controller = scriptedController(script);
  const state = createPlaybackState({
    controller,
    queue: { snapshot: () => ({ items: [], currentIndex: -1 }), current: () => null },
    events: { broadcast: () => {}, count: () => 0 },
    log: () => {},
    onTrackEnd: async (info) => {
      ends.push(info);
    },
  });
  return state;
}

const PODCAST_URI = 'http://192.0.2.10:8899/stream/podcasts/marusya-fm%3Aabc123';

test('podcast natural end calls onTrackEnd with the podcast id, not the yandex path', async () => {
  const ends = [];
  const state = makeState(
    [
      { transport: 'PLAYING', uri: PODCAST_URI, rel: '0:04:20', dur: '0:04:28' },
      { transport: 'PLAYING', uri: PODCAST_URI, rel: '0:04:25', dur: '0:04:28' },
      { transport: 'STOPPED', uri: PODCAST_URI, rel: '0:04:28', dur: '0:04:28' },
    ],
    ends,
  );
  await state.pollOnce();
  await state.pollOnce();
  await state.pollOnce();
  assert.deepEqual(ends, [{ kind: 'podcast', id: 'marusya-fm:abc123' }]);
});

test('yandex track natural end still routes to the yandex path', async () => {
  const ends = [];
  const uri = 'http://192.0.2.10:8899/yandex/stream/103855234';
  const state = makeState(
    [
      { transport: 'PLAYING', uri, rel: '0:03:10', dur: '0:03:14' },
      { transport: 'PLAYING', uri, rel: '0:03:13', dur: '0:03:14' },
      { transport: 'STOPPED', uri, rel: '0:03:14', dur: '0:03:14' },
    ],
    ends,
  );
  await state.pollOnce();
  await state.pollOnce();
  await state.pollOnce();
  assert.deepEqual(ends, [{ kind: 'yandex', id: '103855234' }]);
});

test('a user stop mid-episode does not count as a natural end', async () => {
  const ends = [];
  const state = makeState(
    [
      { transport: 'PLAYING', uri: PODCAST_URI, rel: '0:01:00', dur: '0:04:28' },
      { transport: 'STOPPED', uri: PODCAST_URI, rel: '0:01:02', dur: '0:04:28' },
    ],
    ends,
  );
  await state.pollOnce();
  await state.pollOnce();
  assert.deepEqual(ends, []);
});
