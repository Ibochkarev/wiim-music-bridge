import test from 'node:test';
import assert from 'node:assert/strict';
import { extractSearchTerm, paginate } from '../../src/dlna/search-criteria.mjs';

test('extractSearchTerm finds the first quoted term', () => {
  assert.equal(extractSearchTerm('upnp:class derivedfrom "object.item.audioItem" and dc:title contains "Miyagi"'), 'Miyagi');
  assert.equal(extractSearchTerm('upnp:class = "object.item.audioItem"'), 'object.item.audioItem');
  assert.equal(extractSearchTerm('dc:title contains "Miyagi"'), 'Miyagi');
  assert.equal(extractSearchTerm('no quotes here'), '');
  assert.equal(extractSearchTerm(undefined), '');
});

test('paginate respects StartingIndex and RequestedCount', () => {
  const items = [1, 2, 3, 4, 5];
  assert.deepEqual(paginate(items, 0, 2), { items: [1, 2], startingIndex: 0, totalMatches: 5 });
  assert.deepEqual(paginate(items, 2, 2), { items: [3, 4], startingIndex: 2, totalMatches: 5 });
  assert.deepEqual(paginate(items, 4, 10), { items: [5], startingIndex: 4, totalMatches: 5 });
  assert.deepEqual(paginate(items, 9, 2), { items: [], startingIndex: 9, totalMatches: 5 });
});

test('paginate with RequestedCount=0 returns the rest', () => {
  assert.deepEqual(paginate([1, 2, 3], 1, 0), { items: [2, 3], startingIndex: 1, totalMatches: 3 });
});
