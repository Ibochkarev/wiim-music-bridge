import { didlEnvelope, didlItem, didlContainer, didlMusicAlbum, xmlEscape } from './didl.mjs';
import { soapEnvelope } from './soap.mjs';
import { extractSearchTerm, paginate } from './search-criteria.mjs';
import { log, warn } from '../utils/log.mjs';

// ContentDirectory service: Browse/Search over the local test catalog and
// the Yandex Music catalog.
/**
 * ContentDirectory service (Browse/Search).
 * @param {{ localCatalog: any, yandexCatalog: any, friendlyName: string, searchCaps?: string }} deps
 */
export function createContentDirectory({ localCatalog, yandexCatalog, friendlyName, searchCaps: advertisedSearchCaps = '' }) {
  async function browseResult(baseUrl, objectId, browseFlag, startingIndex, requestedCount) {
    const tracks = localCatalog.list();
    const flag = browseFlag || 'BrowseDirectChildren';
    const yandexEnabled = yandexCatalog && yandexCatalog.enabled;

    const rootChildren = [didlContainer('music:1', '0', 'Test Music', 1)];
    if (yandexEnabled) rootChildren.push(didlContainer('yandex:root', '0', 'Yandex Music', 2));

    if (flag === 'BrowseMetadata') {
      const meta = [];
      if (objectId === '0') meta.push(didlContainer('0', '-1', friendlyName, rootChildren.length));
      else if (objectId === 'music:1') meta.push(didlContainer('music:1', '0', 'Test Music', 1));
      else if (objectId === 'album:1') meta.push(didlMusicAlbum('album:1', 'music:1', 'Test Album', tracks.length));
      else if (yandexEnabled && yandexCatalog.metadata(objectId)) meta.push(yandexCatalog.metadata(objectId));
      else {
        const t = tracks.find((x) => x.id === objectId);
        if (t) meta.push(didlItem(t, baseUrl));
      }
      return { result: meta.join(''), numberReturned: meta.length, totalMatches: meta.length, updateID: '1' };
    }

    if (objectId === '0') {
      return { result: rootChildren.join(''), numberReturned: rootChildren.length, totalMatches: rootChildren.length, updateID: '1' };
    }
    if (objectId === 'music:1') {
      const kids = [didlMusicAlbum('album:1', 'music:1', 'Test Album', tracks.length)];
      return { result: kids.join(''), numberReturned: kids.length, totalMatches: kids.length, updateID: '1' };
    }
    if (objectId === 'album:1') {
      const items = tracks.map((t) => didlItem(t, baseUrl)).join('');
      return { result: items, numberReturned: tracks.length, totalMatches: tracks.length, updateID: '1' };
    }

    if (yandexEnabled && objectId.startsWith('yandex:')) {
      // The Yandex catalog pages against the provider API itself, so the
      // generic slicing below must not run twice.
      const page = await yandexCatalog.browse(objectId, startingIndex, requestedCount);
      if (page) {
        return { result: page.items.join(''), numberReturned: page.items.length, totalMatches: page.total, updateID: '1', alreadyPaged: true };
      }
    }

    return { result: '', numberReturned: 0, totalMatches: 0, updateID: '1' };
  }

  async function browse(argsMap, baseUrl) {
    const objectId = argsMap.ObjectID ?? '0';
    const browseFlag = argsMap.BrowseFlag ?? 'BrowseDirectChildren';
    const startingIndex = Number(argsMap.StartingIndex || 0);
    const requestedCount = Number(argsMap.RequestedCount || 0);
    log(
      `[SOAP] Browse ObjectID=${JSON.stringify(objectId)} BrowseFlag=${JSON.stringify(browseFlag)} StartingIndex=${startingIndex} RequestedCount=${requestedCount} Filter=${JSON.stringify(argsMap.Filter || '')} Sort=${JSON.stringify(argsMap.SortCriteria || '')}`
    );
    const full = await browseResult(baseUrl, objectId, browseFlag, startingIndex, requestedCount);
    let itemsXml = full.result;
    let returned = full.numberReturned;
    let total = full.totalMatches;
    if (!full.alreadyPaged && browseFlag !== 'BrowseMetadata' && (startingIndex > 0 || requestedCount > 0)) {
      const parts = full.result.split(/\n(?=<item |<container )/g).filter(Boolean);
      total = parts.length;
      const slice = requestedCount > 0 ? parts.slice(startingIndex, startingIndex + requestedCount) : parts.slice(startingIndex);
      itemsXml = slice.join('');
      returned = slice.length;
    }
    const didl = didlEnvelope(itemsXml);
    const body =
      `<u:BrowseResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1">` +
      `<Result>${xmlEscape(didl)}</Result>` +
      `<NumberReturned>${returned}</NumberReturned>` +
      `<TotalMatches>${total}</TotalMatches>` +
      `<UpdateID>${full.updateID}</UpdateID>` +
      `</u:BrowseResponse>`;
    return soapEnvelope(body);
  }

  async function search(argsMap) {
    const criteria = argsMap.SearchCriteria || '';
    const containerId = argsMap.ContainerID || '0';
    log(
      `[SOAP] Search ContainerID=${JSON.stringify(containerId)} Criteria=${JSON.stringify(criteria)} StartingIndex=${argsMap.StartingIndex || 0} RequestedCount=${argsMap.RequestedCount || 0}`
    );
    const query = extractSearchTerm(criteria);
    if (query && yandexCatalog && yandexCatalog.enabled) {
      try {
        const data = await yandexCatalog.searchTracks(query, containerId || 'yandex:search');
        const page = paginate(data.items, argsMap.StartingIndex, argsMap.RequestedCount);
        const didl = didlEnvelope(page.items.join(''));
        const body =
          `<u:SearchResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1">` +
          `<Result>${xmlEscape(didl)}</Result><NumberReturned>${page.items.length}</NumberReturned><TotalMatches>${page.totalMatches}</TotalMatches><UpdateID>1</UpdateID>` +
          `</u:SearchResponse>`;
        return soapEnvelope(body);
      } catch (e) {
        warn('Yandex search failed', e.message);
      }
    }
    const didl = didlEnvelope('');
    const body =
      `<u:SearchResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1">` +
      `<Result>${xmlEscape(didl)}</Result><NumberReturned>0</NumberReturned><TotalMatches>0</TotalMatches><UpdateID>1</UpdateID>` +
      `</u:SearchResponse>`;
    return soapEnvelope(body);
  }

  function searchCaps() {
    // Advertising capabilities lets control points offer a search UI; the
    // actual SearchCriteria sent by WiiM Home is logged and parsed.
    return soapEnvelope(
      `<u:GetSearchCapabilitiesResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><SearchCaps>${xmlEscape(advertisedSearchCaps)}</SearchCaps></u:GetSearchCapabilitiesResponse>`
    );
  }

  function sortCaps() {
    return soapEnvelope(
      `<u:GetSortCapabilitiesResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><SortCaps></SortCaps></u:GetSortCapabilitiesResponse>`
    );
  }

  function systemUpdateId() {
    return soapEnvelope(
      `<u:GetSystemUpdateIDResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><Id>1</Id></u:GetSystemUpdateIDResponse>`
    );
  }

  return { browse, search, searchCaps, sortCaps, systemUpdateId };
}
