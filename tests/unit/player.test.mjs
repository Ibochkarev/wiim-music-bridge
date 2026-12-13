import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer } from '../../src/playback/player.mjs';
import { createQueue } from '../../src/playback/queue.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Fake WiiM controller recording AVTransport/RenderingControl calls. */
function fakeController() {
  const calls = [];
  return {
    calls,
    av: async (action, args) => {
      calls.push(['av', action, args]);
      return {};
    },
    rc: async (action, args) => {
      calls.push(['rc', action, args]);
      return {};
    },
  };
}

function setup() {
  const controller = fakeController();
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-player-'));
  const queue = createQueue({ cacheDir });
  const state = { pollOnce: async () => {}, refreshVolume: async () => {}, get: () => ({ ok: true }) };
  const player = createPlayer({ controller, queue, state, config: { baseUrl: 'http://192.0.2.10:8899' } });
  return { controller, queue, player };
}

test('playNow adds the item and sends SetAVTransportURI + Play', async () => {
  const { controller, queue, player } = setup();
  await player.playNow({ trackId: '42', title: 'Song', artist: 'Artist' });
  assert.equal(queue.snapshot().items.length, 1);
  assert.equal(queue.snapshot().currentIndex, 0);
  const actions = controller.calls.map((c) => c[1]);
  assert.deepEqual(actions, ['SetAVTransportURI', 'Play']);
  const uri = controller.calls[0][2].CurrentURI;
  assert.equal(uri, 'http://192.0.2.10:8899/yandex/stream/42');
  assert.match(controller.calls[0][2].CurrentURIMetaData, /<dc:title>Song<\/dc:title>/);
});

test('playList replaces the queue and next walks the list', async () => {
  const { queue, player } = setup();
  queue.add({ trackId: 'old', title: 'Old' });
  await player.playList(
    [
      { trackId: '1', title: 'One' },
      { trackId: '2', title: 'Two' },
      { trackId: '3', title: 'Three' },
    ],
    1,
  );
  assert.deepEqual(
    queue.snapshot().items.map((i) => i.title),
    ['One', 'Two', 'Three'],
  );
  assert.equal(queue.snapshot().currentIndex, 1);
  await player.next();
  assert.equal(queue.snapshot().currentIndex, 2);
  assert.equal(queue.current().title, 'Three');
});

test('playList with startPositionSec seeks after play', async () => {
  const { controller, player } = setup();
  await player.playList([{ trackId: '1', title: 'One' }], 0, 37);
  const seekCall = controller.calls.find((c) => c[1] === 'Seek');
  assert.ok(seekCall, 'Seek should be issued');
  assert.equal(seekCall[2].Target, '0:00:37');
});

test('next/previous walk the queue and respect boundaries', async () => {
  const { queue, player } = setup();
  await player.playNow({ trackId: '1', title: 'One' });
  queue.add({ trackId: '2', title: 'Two' });
  await player.next();
  assert.equal(queue.snapshot().currentIndex, 1);
  await player.previous();
  assert.equal(queue.snapshot().currentIndex, 0);
  await assert.rejects(() => player.previous(), /Start of queue/);
  await player.next();
  await assert.rejects(() => player.next(), /End of queue/);
});

test('seek formats REL_TIME and volume clamps', async () => {
  const { controller, player } = setup();
  await player.seek(75);
  const seek = controller.calls.find((c) => c[1] === 'Seek');
  assert.equal(seek[2].Unit, 'REL_TIME');
  assert.equal(seek[2].Target, '0:01:15');

  await player.setVolume(150);
  const vol = controller.calls.find((c) => c[0] === 'rc' && c[1] === 'SetVolume');
  assert.equal(vol[2].DesiredVolume, 100);
});
