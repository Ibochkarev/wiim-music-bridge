import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createQueue } from '../../src/playback/queue.mjs';

/** @returns {string} */
function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-queue-'));
}

const track = (id) => ({ trackId: String(id), title: `Track ${id}`, artist: 'A' });

test('add/remove/move/clear and current index', () => {
  const q = createQueue({ cacheDir: tmpDir() });
  const a = q.add(track(1));
  const b = q.add(track(2));
  const c = q.add(track(3));
  assert.equal(q.snapshot().items.length, 3);

  q.setCurrent(1);
  assert.equal(q.current().id, b.id);

  q.move(c.id, 0);
  assert.equal(q.snapshot().items[0].id, c.id);
  assert.equal(q.snapshot().currentIndex, 2); // b moved to index 2

  q.remove(c.id);
  assert.equal(q.snapshot().items.length, 2);
  assert.equal(q.snapshot().currentIndex, 1);

  q.clear();
  assert.deepEqual(q.snapshot().items, []);
  assert.equal(q.snapshot().currentIndex, -1);
  assert.equal(q.current(), null);
  assert.equal(a.id.length > 0, true);
});

test('next/previous boundaries', () => {
  const q = createQueue({ cacheDir: tmpDir() });
  q.add(track(1));
  q.add(track(2));
  q.setCurrent(0);
  assert.equal(q.nextIndex(), 1);
  assert.equal(q.prevIndex(), -1);
  q.setCurrent(1);
  assert.equal(q.nextIndex(), -1);
  assert.equal(q.prevIndex(), 0);
});

test('queue is persisted across instances', () => {
  const dir = tmpDir();
  const q1 = createQueue({ cacheDir: dir });
  q1.add(track(1));
  q1.add(track(2));
  q1.setCurrent(1);

  const q2 = createQueue({ cacheDir: dir });
  assert.equal(q2.snapshot().items.length, 2);
  assert.equal(q2.snapshot().currentIndex, 1);
  assert.equal(q2.current().trackId, '2');
});

test('queue ids stay unique when the same catalog item is added twice', () => {
  const q = createQueue({ cacheDir: tmpDir() });
  const item = { id: 'zvuk:track:1', trackId: '1', title: 'T', provider: 'zvuk' };
  const a = q.add(item);
  const b = q.add(item);
  assert.notEqual(a.id, b.id);
  assert.equal(a.trackId, '1');
  q.remove(a.id);
  assert.deepEqual(q.snapshot().items.map((i) => i.id), [b.id]);
  q.replaceAll([item, item], 0);
  const ids = q.snapshot().items.map((i) => i.id);
  assert.equal(new Set(ids).size, 2);
});

test('syncFromUri aligns the cursor with the playing track', () => {
  const q = createQueue({ cacheDir: tmpDir() });
  q.add(track(10));
  q.add(track(20));
  q.add(track(30));
  q.setCurrent(0);
  q.syncFromUri('30');
  assert.equal(q.snapshot().currentIndex, 2);
  q.syncFromUri('unknown');
  assert.equal(q.snapshot().currentIndex, 2);
});
