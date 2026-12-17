import test from 'node:test';
import assert from 'node:assert/strict';
import { createContentDirectory } from '../../src/dlna/content-directory.mjs';

process.env.WMB_LOG_LEVEL = 'error';

/**
 * @param {string} id
 * @param {string[]} items
 * @param {Array<Record<string, any>>} calls
 */
function fakeCatalog(id, items, calls) {
  return {
    enabled: true,
    rootTitle: id,
    metadata: () => null,
    browse: async () => null,
    searchByType: async (query, kind, parentID) => {
      calls.push({ id, query, kind, parentID });
      if (id === 'broken') throw new Error('provider down');
      return { items, total: items.length };
    },
  };
}

test('ContentDirectory Search merges every enabled catalog', async () => {
  const calls = [];
  const cd = createContentDirectory({
    catalogs: [
      ['yandex', fakeCatalog('yandex', ['<item id="ytrack:1"/>'], calls)],
      ['zvuk', fakeCatalog('zvuk', ['<item id="ztrack:2"/>'], calls)],
      ['broken', fakeCatalog('broken', [], calls)],
    ],
    friendlyName: 'Bridge',
    searchCaps: 'dc:title',
  });
  const xml = await cd.search({
    SearchCriteria: 'upnp:class derivedfrom "object.item.audioItem" and dc:title contains "nirvana"',
    ContainerID: '0',
    StartingIndex: '0',
    RequestedCount: '10',
  });
  assert.match(xml, /ytrack:1/);
  assert.match(xml, /ztrack:2/);
  assert.deepEqual(
    calls.map((c) => c.id),
    ['yandex', 'zvuk', 'broken']
  );
  assert.equal(calls[0].kind, 'track');
  assert.equal(calls[0].query, 'nirvana');
});

test('ContentDirectory Search returns an empty response when every catalog fails', async () => {
  const cd = createContentDirectory({ catalogs: [['broken', fakeCatalog('broken', [], [])]], friendlyName: 'Bridge' });
  const xml = await cd.search({ SearchCriteria: 'dc:title contains "x"', ContainerID: '0' });
  assert.match(xml, /<NumberReturned>0<\/NumberReturned>/);
  assert.match(xml, /<TotalMatches>0<\/TotalMatches>/);
});
