import test from 'node:test';
import assert from 'node:assert/strict';
import { startFakeZvuk } from '../fixtures/zvuk-fake-server.mjs';
import { createZvukClient } from '../../src/providers/zvuk/client.mjs';

/**
 * @param {{ url: string }} fake
 * @param {any} [overrides]
 */
function clientFor(fake, overrides = {}) {
  return createZvukClient({ zvukToken: 'test-token', zvukEnabled: true, zvukBaseUrl: fake.url, ...overrides });
}

const track = { id: 1, title: 'T', duration: 10, artists: [{ id: 2, title: 'A' }], release: { id: 3, title: 'Al', image: { src: 'https://cdn-image.zvuk.com/pic?size={size}&type=release' } } };

test('search works over real HTTP and sends the token header', async () => {
  const fake = await startFakeZvuk(() => ({ body: { data: { search: { tracks: { page: {}, items: [track] } } } } }));
  try {
    const result = await clientFor(fake).search('nirvana');
    assert.equal(result.tracks[0].track_id, '1');
    assert.equal(result.tracks[0].cover, 'https://cdn-image.zvuk.com/pic?size=600x600&type=release');
    assert.equal(fake.requests[0].headers['x-auth-token'], 'test-token');
    assert.match(fake.requests[0].body.query, /search\(/);
  } finally {
    await fake.close();
  }
});

test('418 and 401 map to readable errors', async () => {
  const fake = await startFakeZvuk(() => ({ status: 418, body: '' }));
  try {
    await assert.rejects(() => clientFor(fake).search('q'), /bot protection/);
    fake.setHandler(() => ({ status: 401, body: '' }));
    await assert.rejects(() => clientFor(fake).search('q'), /check ZVUK_TOKEN/);
  } finally {
    await fake.close();
  }
});

test('invalid JSON and oversized replies are rejected', async () => {
  const fake = await startFakeZvuk(() => ({ status: 200, body: '<html>not json</html>' }));
  try {
    await assert.rejects(() => clientFor(fake).search('q'), /invalid response/);
    fake.setHandler(() => ({ body: { data: { pad: 'x'.repeat(200) } } }));
    await assert.rejects(() => clientFor(fake, { zvukResponseLimit: 32 }).search('q'), /too large/);
  } finally {
    await fake.close();
  }
});

test('GraphQL errors are surfaced as API errors', async () => {
  const fake = await startFakeZvuk(() => ({ body: { errors: [{ message: 'bad operation' }] } }));
  try {
    await assert.rejects(() => clientFor(fake).search('q'), /Zvuk API error: bad operation/);
  } finally {
    await fake.close();
  }
});

test('a 5xx is retried once', async () => {
  let calls = 0;
  const fake = await startFakeZvuk(() => {
    calls++;
    if (calls === 1) return { status: 500, body: '' };
    return { body: { data: { search: { tracks: { page: {}, items: [track] } } } } };
  });
  try {
    const result = await clientFor(fake).search('q');
    assert.equal(result.tracks.length, 1);
    assert.equal(fake.requests.length, 2);
  } finally {
    await fake.close();
  }
});
