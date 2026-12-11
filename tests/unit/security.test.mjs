import test from 'node:test';
import assert from 'node:assert/strict';
import { createCsrfGuard } from '../../src/security/csrf.mjs';
import { collectAllowedHosts, isAllowedHost, normalizeHost } from '../../src/security/hosts.mjs';

test('csrf guard accepts its token and rejects everything else', () => {
  const guard = createCsrfGuard('test-secret');
  assert.equal(typeof guard.token, 'string');
  assert.ok(guard.token.length >= 32);
  assert.equal(guard.isValid(guard.token), true);
  assert.equal(guard.isValid(`${guard.token}x`), false);
  assert.equal(guard.isValid(guard.token.slice(0, -2)), false);
  assert.equal(guard.isValid(''), false);
  assert.equal(guard.isValid(undefined), false);
  assert.equal(guard.isValid(null), false);
  assert.equal(guard.isValid(42), false);
});

test('csrf tokens differ per secret', () => {
  assert.notEqual(createCsrfGuard('a').token, createCsrfGuard('b').token);
});

test('normalizeHost strips port/brackets and lowercases', () => {
  assert.equal(normalizeHost('Example.COM:8899'), 'example.com');
  assert.equal(normalizeHost('[::1]:8899'), '::1');
  assert.equal(normalizeHost('192.168.1.10:8899'), '192.168.1.10');
  assert.equal(normalizeHost('bridge.lan'), 'bridge.lan');
  assert.equal(normalizeHost(''), '');
  assert.equal(normalizeHost(undefined), '');
  assert.equal(normalizeHost('bad host with spaces'), '');
});

test('allowed hosts include loopback + configured host + extras, not wildcards', () => {
  const allowed = collectAllowedHosts({ host: '192.168.1.50', bindHost: '0.0.0.0', allowedHosts: ['bridge.lan'] });
  assert.ok(allowed.has('localhost'));
  assert.ok(allowed.has('127.0.0.1'));
  assert.ok(allowed.has('::1'));
  assert.ok(allowed.has('192.168.1.50'));
  assert.ok(allowed.has('bridge.lan'));
  assert.ok(!allowed.has('0.0.0.0'));
  assert.ok(!allowed.has('::'));
});

test('isAllowedHost matches by hostname regardless of port', () => {
  const allowed = collectAllowedHosts({ host: '192.168.1.50', allowedHosts: [] });
  const req = (host) => /** @type {any} */ ({ headers: host === undefined ? {} : { host } });
  assert.equal(isAllowedHost(req('192.168.1.50:8899'), allowed), true);
  assert.equal(isAllowedHost(req('LOCALHOST:5173'), allowed), true);
  assert.equal(isAllowedHost(req('evil.example.com'), allowed), false);
  assert.equal(isAllowedHost(req(undefined), allowed), false);
});
