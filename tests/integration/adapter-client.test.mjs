import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createYandexClient } from '../../src/providers/yandex/adapter-client.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.resolve(here, '..', 'fixtures', 'fake_adapter.py');
const PYTHON = process.env.PYTHON || 'python3';

/** @returns {any} */
function makeClient() {
  return createYandexClient({
    yandexEnabled: true,
    pythonBin: PYTHON,
    adapterPath: FIXTURE,
    projectRoot: process.cwd(),
  });
}

/** @param {string} name @returns {string} */
function tmpFile(name) {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wmb-test-')), name);
}

test('resolve returns the provider stream', async () => {
  const c = makeClient();
  const { promise, release } = c.resolve('42');
  const info = await promise;
  release();
  assert.equal(info.direct_url, 'https://strm.test.yandex.net/42');
  assert.equal(info.codec, 'mp3');
  c.shutdown();
});

test('parallel resolves of the same track share one adapter run', async () => {
  const counter = tmpFile('counter.txt');
  process.env.FAKE_COUNTER = counter;
  try {
    const c = makeClient();
    const a = c.resolve('7');
    const b = c.resolve('7');
    await Promise.all([a.promise, b.promise]);
    a.release();
    b.release();
    const runs = fs.readFileSync(counter, 'utf8').trim().split('\n').filter((l) => l === 'resolve').length;
    assert.equal(runs, 1);
    c.shutdown();
  } finally {
    delete process.env.FAKE_COUNTER;
  }
});

test('abandoned resolve is cancelled', async () => {
  process.env.FAKE_RESOLVE_DELAY = '3';
  try {
    const c = makeClient();
    const { promise, release } = c.resolve('99');
    release(); // renderer disconnected immediately
    await assert.rejects(promise, /cancelled/);
    c.shutdown();
  } finally {
    delete process.env.FAKE_RESOLVE_DELAY;
  }
});

test('adapter failure is retried once', async () => {
  const marker = tmpFile('marker');
  process.env.FAKE_FLAKY_MARKER = marker;
  try {
    const c = makeClient();
    const data = await c.wave(1);
    assert.equal(data.total, 1);
    c.shutdown();
  } finally {
    delete process.env.FAKE_FLAKY_MARKER;
  }
});

test('wave-issued tracks are remembered and feedback is delegated', async () => {
  const counter = tmpFile('counter.txt');
  process.env.FAKE_COUNTER = counter;
  try {
    const c = makeClient();
    const data = await c.wave(5, 'genre:rock');
    assert.equal(data.total, 1);
    assert.equal(c.isWaveTrack('1'), true);
    assert.equal(c.isWaveTrack('1:999'), true);
    assert.equal(c.isWaveTrack('nope'), false);
    const fb = await c.waveFeedback('started', '1', 0);
    assert.deepEqual(fb, { ok: true });
    const lines = fs.readFileSync(counter, 'utf8').trim().split('\n');
    assert.ok(lines.includes('wave-feedback started 1'), lines.join(','));
    c.shutdown();
  } finally {
    delete process.env.FAKE_COUNTER;
  }
});
