import test from 'node:test';
import assert from 'node:assert/strict';
import { searchPage } from '../../src/api/router.mjs';

/**
 * @param {number} providerPageSize
 * @param {number} total
 */
function pagedSource(providerPageSize, total) {
  return async (/** @type {number} */ page) => {
    const start = page * providerPageSize;
    const n = Math.max(0, Math.min(providerPageSize, total - start));
    return { items: Array.from({ length: n }, (_, i) => start + i + 1), total };
  };
}

test('searchPage fills a window across provider pages (albums, page size 10)', async () => {
  const fetchPage = pagedSource(10, 35);
  const first = await searchPage(fetchPage, 0, 25, 10);
  assert.equal(first.items.length, 25);
  assert.equal(first.items[0], 1);
  assert.equal(first.items[24], 25);
  assert.equal(first.total, 35);
  const second = await searchPage(fetchPage, 25, 25, 10);
  assert.deepEqual(second.items, [26, 27, 28, 29, 30, 31, 32, 33, 34, 35]);
});

test('searchPage handles unaligned offsets and past-the-end', async () => {
  const fetchPage = pagedSource(20, 45);
  const mid = await searchPage(fetchPage, 15, 20, 20);
  assert.equal(mid.items.length, 20);
  assert.equal(mid.items[0], 16);
  assert.equal(mid.items[19], 35);
  const tail = await searchPage(fetchPage, 40, 20, 20);
  assert.deepEqual(tail.items, [41, 42, 43, 44, 45]);
  const beyond = await searchPage(fetchPage, 1000, 20, 20);
  assert.deepEqual(beyond.items, []);
});

test('searchPage continues past a short provider page mid-results', async () => {
  const base = pagedSource(10, 35);
  const fetchPage = async (/** @type {number} */ page) => {
    const r = await base(page);
    // Provider occasionally returns a short page (9 of 10) mid-results.
    return page === 1 ? { items: r.items.slice(0, 9), total: r.total } : r;
  };
  const res = await searchPage(fetchPage, 0, 25, 10);
  assert.equal(res.items.length, 25);
  assert.equal(res.items[0], 1);
  assert.equal(res.items[24], 26);
});
