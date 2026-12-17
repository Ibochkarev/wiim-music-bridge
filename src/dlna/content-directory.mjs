import { didlEnvelope, didlContainer, xmlEscape } from './didl.mjs';
import { soapEnvelope } from './soap.mjs';
import { extractSearchTerm, detectSearchKind, paginate } from './search-criteria.mjs';
import { log, warn } from '../utils/log.mjs';

/**
 * ContentDirectory service: Browse/Search over all registered provider
 * catalogs. Object IDs are namespaced as `<providerId>:...`.
 *
 * @param {{ catalogs?: Array<[string, any]>, friendlyName: string, searchCaps?: string }} deps
 */
export function createContentDirectory({ catalogs = [], friendlyName, searchCaps: advertisedSearchCaps = '' }) {
  const catalogById = new Map(catalogs);
  /**
   * Builds the DIDL payload for one browse request.
   *
   * @param {string} objectId UPnP object ID from the client
   * @param {string} browseFlag BrowseMetadata | BrowseDirectChildren
   * @param {number} startingIndex first child index
   * @param {number} requestedCount number of children (0 = all remaining)
   * @returns {Promise<{ result: string, numberReturned: number, totalMatches: number, updateID: string, alreadyPaged?: boolean }>}
   */
  async function browseResult(objectId, browseFlag, startingIndex, requestedCount) {
    const flag = browseFlag || 'BrowseDirectChildren';

    /** Root containers, in provider registration order. */
    const rootChildren = [];
    for (const [providerId, catalog] of catalogs) {
      if (catalog && catalog.enabled === false) continue;
      const container = catalog.rootContainer ? catalog.rootContainer() : didlContainer(`${providerId}:root`, '0', catalog.rootTitle, null);
      rootChildren.push(container);
    }

    if (flag === 'BrowseMetadata') {
      const meta = [];
      if (objectId === '0') meta.push(didlContainer('0', '-1', friendlyName, rootChildren.length));
      else {
        const providerId = String(objectId).split(':')[0];
        const catalog = catalogById.get(providerId);
        const metadata = catalog && catalog.metadata ? catalog.metadata(objectId) : null;
        if (metadata) meta.push(metadata);
      }
      return { result: meta.join(''), numberReturned: meta.length, totalMatches: meta.length, updateID: '1' };
    }

    if (objectId === '0') {
      return {
        result: rootChildren.join(''),
        numberReturned: rootChildren.length,
        totalMatches: rootChildren.length,
        updateID: '1',
      };
    }

    const providerId = String(objectId).split(':')[0];
    const catalog = catalogById.get(providerId);
    if (catalog && catalog.browse) {
      // Provider catalogs page against their own API, so the generic slicing
      // below must not run twice.
      const page = await catalog.browse(objectId, startingIndex, requestedCount);
      if (page) {
        return {
          result: page.items.join(''),
          numberReturned: page.items.length,
          totalMatches: page.total,
          updateID: '1',
          // Providers that page themselves set true; generic catalogs get sliced below.
          alreadyPaged: page.alreadyPaged !== false,
        };
      }
    }

    return { result: '', numberReturned: 0, totalMatches: 0, updateID: '1' };
  }

  /**
   * Handles a ContentDirectory:Browse action.
   *
   * @param {Record<string, string>} argsMap parsed SOAP arguments
   * @returns {Promise<string>} SOAP response XML
   */
  async function browse(argsMap) {
    const objectId = argsMap.ObjectID ?? '0';
    const browseFlag = argsMap.BrowseFlag ?? 'BrowseDirectChildren';
    const startingIndex = Number(argsMap.StartingIndex || 0);
    const requestedCount = Number(argsMap.RequestedCount || 0);
    log(
      `[SOAP] Browse ObjectID=${JSON.stringify(objectId)} BrowseFlag=${JSON.stringify(browseFlag)} StartingIndex=${startingIndex} RequestedCount=${requestedCount} Filter=${JSON.stringify(argsMap.Filter || '')} Sort=${JSON.stringify(argsMap.SortCriteria || '')}`
    );

    const full = await browseResult(objectId, browseFlag, startingIndex, requestedCount);
    let itemsXml = full.result;
    let returned = full.numberReturned;
    let total = full.totalMatches;

    // Providers that do not page themselves get sliced here. The DIDL string
    // is split on top-level item/container boundaries.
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

  /**
   * Handles a ContentDirectory:Search action.
   * The user query is the quoted term after `contains` in SearchCriteria.
   *
   * @param {Record<string, string>} argsMap parsed SOAP arguments
   * @returns {Promise<string>} SOAP response XML
   */
  async function search(argsMap) {
    const criteria = argsMap.SearchCriteria || '';
    const containerId = argsMap.ContainerID || '0';
    log(
      `[SOAP] Search ContainerID=${JSON.stringify(containerId)} Criteria=${JSON.stringify(criteria)} StartingIndex=${argsMap.StartingIndex || 0} RequestedCount=${argsMap.RequestedCount || 0}`
    );

    const query = extractSearchTerm(criteria);
    const kind = detectSearchKind(criteria);
    // Every enabled catalog takes part; one provider failing must not hide
    // results from the others.
    const searchable = catalogs.filter(([, catalog]) => catalog && catalog.enabled !== false && typeof catalog.searchByType === 'function');
    if (query && searchable.length) {
      /** @type {string[]} */
      const items = [];
      let succeeded = 0;
      for (const [providerId, catalog] of searchable) {
        try {
          const data = await catalog.searchByType(query, kind, containerId || `${providerId}:search`);
          items.push(...(data.items || []));
          succeeded++;
        } catch (e) {
          warn(`${providerId} search failed`, e.message);
        }
      }
      if (succeeded > 0) {
        const page = paginate(items, Number(argsMap.StartingIndex || 0), Number(argsMap.RequestedCount || 0));
        const didl = didlEnvelope(page.items.join(''));
        const body =
          `<u:SearchResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1">` +
          `<Result>${xmlEscape(didl)}</Result><NumberReturned>${page.items.length}</NumberReturned><TotalMatches>${page.totalMatches}</TotalMatches><UpdateID>1</UpdateID>` +
          `</u:SearchResponse>`;
        return soapEnvelope(body);
      }
    }

    const didl = didlEnvelope('');
    const body =
      `<u:SearchResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1">` +
      `<Result>${xmlEscape(didl)}</Result><NumberReturned>0</NumberReturned><TotalMatches>0</TotalMatches><UpdateID>1</UpdateID>` +
      `</u:SearchResponse>`;
    return soapEnvelope(body);
  }

  /**
   * GetSearchCapabilities. Advertising capabilities lets control points offer
   * a search UI; the actual SearchCriteria sent by WiiM Home is logged.
   * @returns {string}
   */
  function searchCaps() {
    return soapEnvelope(
      `<u:GetSearchCapabilitiesResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><SearchCaps>${xmlEscape(advertisedSearchCaps)}</SearchCaps></u:GetSearchCapabilitiesResponse>`
    );
  }

  /**
   * GetSortCapabilities (no sortable properties implemented yet).
   * @returns {string}
   */
  function sortCaps() {
    return soapEnvelope(
      `<u:GetSortCapabilitiesResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><SortCaps></SortCaps></u:GetSortCapabilitiesResponse>`
    );
  }

  /**
   * GetSystemUpdateID (static catalog, so the ID never changes yet).
   * @returns {string}
   */
  function systemUpdateId() {
    return soapEnvelope(
      `<u:GetSystemUpdateIDResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><Id>1</Id></u:GetSystemUpdateIDResponse>`
    );
  }

  return { browse, search, searchCaps, sortCaps, systemUpdateId };
}
