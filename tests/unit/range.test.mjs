import test from 'node:test';
import assert from 'node:assert/strict';
import { parseByteRange } from '../../src/streaming/range.mjs';

test('no Range header', () => {
  assert.equal(parseByteRange(undefined, 100), null);
});

test('malformed ranges', () => {
  for (const h of ['bytes=abc', 'bytes=-', 'bytes=5-2-3', 'items=0-1']) {
    assert.deepEqual(parseByteRange(h, 100), { malformed: true }, h);
  }
});

test('normal range is clamped to size', () => {
  assert.deepEqual(parseByteRange('bytes=0-9', 100), { start: 0, end: 9 });
  assert.deepEqual(parseByteRange('bytes=90-200', 100), { start: 90, end: 99 });
});

test('open-ended range', () => {
  assert.deepEqual(parseByteRange('bytes=50-', 100), { start: 50, end: 99 });
});

test('suffix range', () => {
  assert.deepEqual(parseByteRange('bytes=-10', 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange('bytes=-200', 100), { start: 0, end: 99 });
});

test('unsatisfiable range', () => {
  assert.deepEqual(parseByteRange('bytes=100-200', 100), { unsatisfiable: true });
});
