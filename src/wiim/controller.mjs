import fs from 'node:fs';
import path from 'node:path';
import { soapCall, parseDeviceDescription, resolveServiceUrl } from './upnp.mjs';
import { discoverRenderers } from './discovery.mjs';

const AVT = 'urn:schemas-upnp-org:service:AVTransport:1';
const RC = 'urn:schemas-upnp-org:service:RenderingControl:1';

/**
 * WiiM Controller: discovers renderers, remembers the selected device and
 * forwards UPnP AVTransport / RenderingControl commands to it.
 *
 * @param {{ config: any, log: Function, warn: Function }} deps
 */
export function createWiimController({ config, log, warn }) {
  /** @type {Map<string, any>} */
  const devices = new Map();
  const selectedFile = path.join(config.cacheDir, 'wiim-selected.json');
  /** @type {string|null} */
  let selectedId = null;
  /** @type {{ id: string|null, ip: string|null }|null} */
  let savedSelection = null;

  function loadSelection() {
    try {
      const data = JSON.parse(fs.readFileSync(selectedFile, 'utf8'));
      if (data) {
        savedSelection = { id: data.id ? String(data.id) : null, ip: data.ip ? String(data.ip) : null };
        if (savedSelection.id) selectedId = savedSelection.id;
      }
    } catch {}
  }
  function saveSelection() {
    try {
      fs.mkdirSync(path.dirname(selectedFile), { recursive: true });
      const ip = selectedId ? devices.get(selectedId)?.ip ?? null : null;
      fs.writeFileSync(selectedFile, JSON.stringify({ id: selectedId, ip }));
    } catch (e) {
      warn('Could not persist WiiM selection:', e.message);
    }
  }

  /**
   * Registers a renderer from its description URL (or a bare IP).
   * @param {string} ipOrLocation
   * @returns {Promise<any>}
   */
  async function addDevice(ipOrLocation) {
    const candidates = String(ipOrLocation).startsWith('http')
      ? [String(ipOrLocation)]
      : [`http://${ipOrLocation}:49152/description.xml`, `http://${ipOrLocation}:1400/description.xml`, `http://${ipOrLocation}/description.xml`];
    // Try all candidate ports in parallel: a wrong IP fails in ~4s, not 12s.
    const results = await Promise.allSettled(
      candidates.map(async (location) => {
        const res = await fetch(location, { signal: AbortSignal.timeout(4000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xml = await res.text();
        if (!/<deviceType>urn:schemas-upnp-org:device:MediaRenderer:1<\/deviceType>/.test(xml)) {
          throw new Error('not a MediaRenderer');
        }
        return parseDeviceDescription(xml, location);
      })
    );
    const success = results.find((r) => r.status === 'fulfilled');
    if (!success || success.status !== 'fulfilled') {
      const reason = results.find((r) => r.status === 'rejected');
      throw new Error(`Could not read device description for ${ipOrLocation}: ${reason && reason.status === 'rejected' ? reason.reason.message : 'unknown error'}`);
    }
    const dev = success.value;
    dev.id = dev.udn || `wiim-${dev.ip}`;
    dev.avEndpoint = dev.services.AVTransport ? resolveServiceUrl(dev.location, dev.services.AVTransport.controlURL) : null;
    dev.rcEndpoint = dev.services.RenderingControl ? resolveServiceUrl(dev.location, dev.services.RenderingControl.controlURL) : null;
    dev.online = true;
    dev.lastSeenAt = new Date().toISOString();
    devices.set(dev.id, dev);
    if (!selectedId) {
      selectedId = dev.id;
      saveSelection();
    }
    log(`[WiiM] registered ${dev.friendlyName} (${dev.modelName}) at ${dev.ip}`);
    return dev;
  }

  /**
   * Runs SSDP discovery and registers every MediaRenderer it can read.
   * @returns {Promise<any[]>}
   */
  async function discover() {
    const responses = await discoverRenderers({ host: config.host });
    const added = [];
    for (const r of responses) {
      try {
        added.push(await addDevice(r.location));
      } catch {
        // ignore non-MediaRenderer / unreachable responses
      }
    }
    return added;
  }

  /** @returns {any[]} */
  function list() {
    return [...devices.values()].map((d) => ({
      id: d.id,
      ip: d.ip,
      name: d.friendlyName,
      model: d.modelName,
      online: d.online,
      selected: d.id === selectedId,
      lastSeenAt: d.lastSeenAt,
    }));
  }

  /** @returns {any|null} */
  function selected() {
    return selectedId ? devices.get(selectedId) || null : null;
  }

  /** @param {string} id */
  function select(id) {
    if (!devices.has(id)) throw new Error('Unknown device');
    selectedId = id;
    saveSelection();
  }

  /**
   * Calls an AVTransport action on the selected device.
   * @param {string} action
   * @param {Record<string, any>} [args]
   * @returns {Promise<Record<string, string>>}
   */
  async function av(action, args = {}) {
    const dev = selected();
    if (!dev) throw new Error('No WiiM device selected');
    if (!dev.avEndpoint) throw new Error('Device has no AVTransport service');
    try {
      return await soapCall({ endpoint: dev.avEndpoint, serviceType: AVT, action, args: { InstanceID: 0, ...args } });
    } catch (e) {
      dev.online = false;
      throw e;
    }
  }

  /**
   * Calls a RenderingControl action on the selected device.
   * @param {string} action
   * @param {Record<string, any>} [args]
   * @returns {Promise<Record<string, string>>}
   */
  async function rc(action, args = {}) {
    const dev = selected();
    if (!dev) throw new Error('No WiiM device selected');
    if (!dev.rcEndpoint) throw new Error('Device has no RenderingControl service');
    return soapCall({ endpoint: dev.rcEndpoint, serviceType: RC, action, args: { InstanceID: 0, Channel: 'Master', ...args } });
  }

  /**
   * Starts the controller: restores the saved device or the configured IP.
   * @returns {Promise<void>}
   */
  async function start() {
    loadSelection();
    const target = config.wiimDevice || savedSelection?.ip;
    if (target) {
      try {
        await addDevice(target);
      } catch (e) {
        warn(`[WiiM] device ${target} unavailable: ${e.message}`);
      }
    } else if (savedSelection?.id) {
      // We know the device by UDN but not its IP: one discovery round restores it.
      try {
        await discover();
      } catch {}
    }
    // A saved UDN may no longer match (new IP/UDN): keep a valid selection.
    if (!selected() && devices.size) {
      selectedId = [...devices.keys()][0];
      saveSelection();
    }
  }

  return { start, discover, addDevice, list, selected, select, av, rc };
}
