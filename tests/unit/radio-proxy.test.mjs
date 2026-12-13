import test from 'node:test';
import assert from 'node:assert/strict';
import { ChunkBuffer, jitterTargetBytes } from '../../src/streaming/radio-proxy.mjs';

test('ChunkBuffer delivers FIFO chunks and tracks bytes', async () => {
  const buf = new ChunkBuffer();
  buf.push(Buffer.from('aa'));
  buf.push(Buffer.from('bbb'));
  assert.equal(buf.bytes, 5);
  assert.equal(buf.shiftNow().toString(), 'aa');
  assert.equal(buf.bytes, 3);
  buf.end();
  assert.equal(buf.shiftNow().toString(), 'bbb');
  assert.equal(buf.shiftNow(), null);
  assert.equal(buf.bytes, 0);
});

test('ChunkBuffer waitForBytes resolves on push and on end', async () => {
  const buf = new ChunkBuffer();
  let resolved = false;
  const waiting = buf.waitForBytes(10).then(() => {
    resolved = true;
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(resolved, false);
  buf.push(Buffer.alloc(10));
  await waiting;
  assert.equal(resolved, true);

  const buf2 = new ChunkBuffer();
  const waiting2 = buf2.waitForBytes(100);
  buf2.push(Buffer.from('x'));
  buf2.end();
  await waiting2; // resolves on end even below target
});

test('jitter target scales with stream rate and bypasses Range', () => {
  assert.equal(jitterTargetBytes({ sampleRate: 44100, bitDepth: 16 }, false), 264600);
  assert.ok(jitterTargetBytes({ sampleRate: 192000, bitDepth: 24 }, false) > 1_500_000);
  assert.equal(jitterTargetBytes({}, false), 400_000);
  assert.equal(jitterTargetBytes({ sampleRate: 192000, bitDepth: 24 }, true), 0);
});
