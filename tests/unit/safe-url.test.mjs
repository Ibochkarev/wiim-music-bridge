import test from 'node:test';
import assert from 'node:assert/strict';
import { isBlockedAddress, resolveSafeAddress, safeRequest } from '../../src/security/safe-url.mjs';

test('blocks private, loopback, link-local and metadata IPv4 ranges', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.10', '169.254.169.254', '0.0.0.0', '224.0.0.1']) {
    assert.equal(isBlockedAddress(ip), true, ip);
  }
});

test('allows public IPv4 addresses', () => {
  for (const ip of ['8.8.8.8', '93.184.216.34', '5.255.255.77']) {
    assert.equal(isBlockedAddress(ip), false, ip);
  }
});

test('blocks IPv6 loopback, link-local and ULA, including mapped IPv4', () => {
  for (const ip of ['::1', '::', 'fe80::1', 'fd00::1', 'fc00::1', '::ffff:127.0.0.1', '::ffff:192.168.1.1']) {
    assert.equal(isBlockedAddress(ip), true, ip);
  }
  assert.equal(isBlockedAddress('2a02:6b8::2:242'), false);
});

test('resolveSafeAddress rejects local targets', async () => {
  await assert.rejects(() => resolveSafeAddress('127.0.0.1'), /blocked address/);
  await assert.rejects(() => resolveSafeAddress('localhost'), /blocked address/);
  await assert.rejects(() => resolveSafeAddress('::1'), /blocked address/);
});

test('safeRequest refuses local URLs before connecting', async () => {
  await assert.rejects(() => safeRequest('http://127.0.0.1:8899/'), /blocked address/);
  await assert.rejects(() => safeRequest('http://192.168.1.1/'), /blocked address/);
  await assert.rejects(() => safeRequest('file:///etc/passwd'), /unsupported scheme/);
});
