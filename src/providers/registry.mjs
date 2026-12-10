/**
 * Minimal provider registry: catalogs for DLNA/Web UI and radio stream
 * resolvers. No plugin framework - just a map with a stable contract.
 */
export function createProviderRegistry() {
  /** @type {Map<string, any>} */
  const catalogs = new Map();
  /** @type {Map<string, (itemId: string) => any>} */
  const radioResolvers = new Map();

  /**
   * @param {string} id e.g. "yandex", "lossless"
   * @param {any} catalog object with rootTitle/metadata/browse
   */
  function registerCatalog(id, catalog) {
    catalogs.set(id, catalog);
  }

  /**
   * @param {string} id
   * @param {(itemId: string) => ({ url: string, mime: string, title: string, infinite?: boolean } | Promise<{ url: string, mime: string, title: string, infinite?: boolean }>)} resolver
   */
  function registerRadioResolver(id, resolver) {
    radioResolvers.set(id, resolver);
  }

  /** @returns {Array<[string, any]>} */
  function catalogEntries() {
    return [...catalogs.entries()];
  }

  /** @param {string} id */
  function catalog(id) {
    return catalogs.get(id) ?? null;
  }

  /**
   * Resolves a radio stream URL from the server-side catalog. The renderer
   * never supplies the URL itself.
   * @param {string} providerId
   * @param {string} itemId
   * @returns {Promise<{ url: string, mime: string, title: string, infinite?: boolean }>}
   */
  function resolveRadio(providerId, itemId) {
    const resolver = radioResolvers.get(providerId);
    if (!resolver) throw new Error(`No radio provider: ${providerId}`);
    return resolver(itemId);
  }

  return { registerCatalog, registerRadioResolver, catalogEntries, catalog, resolveRadio };
}
