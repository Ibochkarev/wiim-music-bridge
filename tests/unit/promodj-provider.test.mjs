import test from 'node:test';
import assert from 'node:assert/strict';
import { createPromoDJ } from '../../src/providers/promodj/promodj.mjs';

const ENTRY = (id, pos, title, user, dur) => `
<a name="${id}" class="no">${pos}</a>
<div class="title"><a href="https://promodj.com/${user}/mixes/${id}/${title.replace(/\s+/g, '_')}" class="invert">${title}</a></div>
<span class="player_standard_tool__time">${dur}</span>
<a href="https://promodj.com/download/${id}/${title.replace(/\s+/g, '%20')}.mp3">Download</a>
<span class="player_standard_tool__styles">Techno</span>`;

const HTML = ENTRY('7677959', 84, 'EDM Mix', 'dimas726', '136:12') + ENTRY('7836882', 1, 'Distinctive', 'ervtx', '59:59');

/**
 * @param {{ ok?: boolean }} [opts]
 */
function mockFetch({ ok = true } = {}) {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    if (!ok) return new Response('boom', { status: 500 });
    return new Response(HTML, { status: 200, headers: { 'content-type': 'text/html' } });
  };
  return { impl, calls };
}

test('top100 parses and caches the catalog', async () => {
  const { impl, calls } = mockFetch();
  const provider = createPromoDJ({ fetchImpl: impl });
  const mixes = await provider.top100();
  assert.equal(mixes.length, 2);
  assert.equal(mixes[0].id, '7677959');
  assert.equal(mixes[0].durationSec, 136 * 60 + 12);
  await provider.top100();
  assert.equal(calls.length, 1);
});

test('mix lookup and stream resolution', async () => {
  const { impl } = mockFetch();
  const provider = createPromoDJ({ fetchImpl: impl });
  const mix = await provider.mix('7836882');
  assert.equal(mix.title, 'Distinctive');

  const stream = await provider.resolve('7677959');
  assert.match(stream.url, /^https:\/\/promodj\.com\/download\/7677959\//);
  assert.equal(stream.mime, 'audio/mpeg');
  assert.equal(stream.infinite, false);

  await assert.rejects(() => provider.resolve('404'), /not found/);
});

test('HTTP errors surface as provider errors', async () => {
  const { impl } = mockFetch({ ok: false });
  const provider = createPromoDJ({ fetchImpl: impl });
  await assert.rejects(() => provider.top100(), /HTTP 500/);
});
