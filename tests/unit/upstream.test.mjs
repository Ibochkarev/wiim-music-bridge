import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedUpstreamHost, isAllowedUpstreamUrl } from '../../src/streaming/upstream.mjs';

test('allows Yandex hosts', () => {
  for (const h of ['api.music.yandex.net', 'strm-m9-1.strm.yandex.net', 'yandex.ru', 'music.yandex.com']) {
    assert.equal(isAllowedUpstreamHost(h), true, h);
  }
});

test('rejects other hosts', () => {
  for (const h of ['example.com', 'yandex.net.evil.com', 'notyandex.net', '', 'localhost']) {
    assert.equal(isAllowedUpstreamHost(h), false, h);
  }
});

test('validates full URLs including scheme', () => {
  assert.equal(isAllowedUpstreamUrl('https://strm-mar-205.strm.yandex.net/x'), true);
  assert.equal(isAllowedUpstreamUrl('http://api.music.yandex.net/x'), true);
  assert.equal(isAllowedUpstreamUrl('file:///etc/passwd'), false);
  assert.equal(isAllowedUpstreamUrl('ftp://yandex.net/x'), false);
  assert.equal(isAllowedUpstreamUrl('not a url'), false);
});

test('provider-specific suffixes are opt-in', () => {
  assert.equal(isAllowedUpstreamHost('cdn68.zvuk.com', ['zvuk.com']), true);
  assert.equal(isAllowedUpstreamHost('zvuk.com', ['zvuk.com']), true);
  // Not allowed by the default Yandex list.
  assert.equal(isAllowedUpstreamHost('cdn68.zvuk.com'), false);
  assert.equal(isAllowedUpstreamUrl('https://cdn.zvuk.com/x', ['zvuk.com']), true);
  assert.equal(isAllowedUpstreamUrl('https://zvuk.com.evil.example/x', ['zvuk.com']), false);
});
