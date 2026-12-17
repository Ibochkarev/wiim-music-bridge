import { xmlEscape } from '../dlna/didl.mjs';
import { formatSec } from './state.mjs';

/**
 * Playback orchestration: builds the stream URI + DIDL metadata for the WiiM
 * renderer, sends AVTransport commands and advances the server queue.
 *
 * @param {{ controller: any, queue: any, state: any, config: any }} deps
 */
export function createPlayer({ controller, queue, state, config }) {
  /**
   * Stream URL for a queue/catalog item.
   * @param {{ provider?: string, trackId: string }} item
   * @returns {string}
   */
  function streamUrl(item) {
    const route = item?.provider === 'zvuk' ? 'zvuk' : 'yandex';
    return `${config.baseUrl}/${route}/stream/${encodeURIComponent(item?.trackId)}`;
  }

  /**
   * Minimal DIDL metadata for SetAVTransportURI.
   * @param {any} item
   * @returns {string}
   */
  function didlFor(item) {
    const url = streamUrl(item);
    return (
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/">` +
      `<item id="${xmlEscape(item.id || item.trackId)}" parentID="0" restricted="1">` +
      `<dc:title>${xmlEscape(item.title || '')}</dc:title>` +
      `<upnp:class>object.item.audioItem.musicTrack</upnp:class>` +
      (item.artist ? `<upnp:artist>${xmlEscape(item.artist)}</upnp:artist>` : '') +
      (item.album ? `<upnp:album>${xmlEscape(item.album)}</upnp:album>` : '') +
      `<res protocolInfo="http-get:*:audio/mpeg:*">${xmlEscape(url)}</res>` +
      `</item></DIDL-Lite>`
    );
  }

  /**
   * Minimal DIDL metadata for an infinite radio stream.
   * @param {{ title: string, url: string, mime: string, cover?: string }} station
   * @returns {string}
   */
  function radioDidl(station) {
    return (
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/">` +
      `<item id="radio" parentID="0" restricted="1">` +
      `<dc:title>${xmlEscape(station.title || 'Radio')}</dc:title>` +
      `<upnp:class>object.item.audioItem.audioBroadcast</upnp:class>` +
      (station.cover ? `<upnp:albumArtURI>${xmlEscape(station.cover)}</upnp:albumArtURI>` : '') +
      `<res protocolInfo="http-get:*:${xmlEscape(station.mime || 'audio/mpeg')}:*">${xmlEscape(station.url)}</res>` +
      `</item></DIDL-Lite>`
    );
  }

  /**
   * Switches the renderer to a provider radio stream.
   * @param {{ providerId: string, itemId: string, title?: string, mime?: string, cover?: string }} radio
   */
  async function playRadio({ providerId, itemId, title, mime, cover }) {
    const url = `${config.baseUrl}/stream/${providerId}/${encodeURIComponent(itemId)}`;
    await controller.av('SetAVTransportURI', { CurrentURI: url, CurrentURIMetaData: radioDidl({ title: title || itemId, url, mime: mime || 'audio/mpeg', cover }) });
    await controller.av('Play', { Speed: 1 });
    await state.pollOnce();
    return state.get();
  }

  /**
   * Seeks to an absolute position, waiting for a confirmed PLAYING state
   * first (renderers drop Seek while TRANSITIONING) and retrying until
   * the reported position catches up (bounded).
   * @param {number} at
   */
  async function seekToPosition(at) {
    const target = Math.floor(Number(at) || 0);
    if (target <= 0) return;
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      await state.pollOnce();
      const snap = state.get();
      if (snap?.transport?.state === 'PLAYING' && Number(snap.positionSec || 0) >= 1) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      await seek(target);
      await state.pollOnce();
      const pos = Number(state.get()?.positionSec || 0);
      if (pos >= target - 10) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  /**
   * Plays a radio/podcast episode, optionally resuming at a position.
   * @param {{ providerId: string, itemId: string, title?: string, mime?: string, cover?: string }} radio
   * @param {number} [positionSec]
   */
  async function playRadioAt(radio, positionSec = 0) {
    await playRadio(radio);
    await seekToPosition(positionSec);
    return state.get();
  }

  // Sleep timer: wall-clock stop, independent of the renderer.
  /** @type {NodeJS.Timeout|null} */
  let sleepTimer = null;
  /** @type {string|null} */
  let sleepEndsAt = null;

  function clearSleepTimer() {
    if (sleepTimer) {
      clearTimeout(sleepTimer);
      sleepTimer = null;
    }
    sleepEndsAt = null;
  }

  function sleepInfo() {
    return { sleepEndsAt };
  }

  /**
   * @param {number} minutes 0 cancels
   * @returns {Promise<any>} current state snapshot
   */
  async function setSleepTimer(minutes) {
    clearSleepTimer();
    const m = Number(minutes) || 0;
    if (m > 0) {
      sleepEndsAt = new Date(Date.now() + m * 60_000).toISOString();
      sleepTimer = setTimeout(() => {
        sleepTimer = null;
        sleepEndsAt = null;
        stop().catch(() => {});
      }, m * 60_000);
      sleepTimer.unref?.();
    }
    return state.get();
  }

  async function cancelSleepTimer() {
    clearSleepTimer();
    return state.get();
  }

  /**
   * @param {any} item
   */
  async function playItem(item) {
    if (!item) throw new Error('Nothing to play');
    await controller.av('SetAVTransportURI', {
      CurrentURI: streamUrl(item),
      CurrentURIMetaData: didlFor(item),
    });
    await controller.av('Play', { Speed: 1 });
  }

  async function play() {
    await controller.av('Play', { Speed: 1 });
    await state.pollOnce();
    return state.get();
  }

  async function pause() {
    await controller.av('Pause');
    await state.pollOnce();
    return state.get();
  }

  async function stop() {
    clearSleepTimer();
    await controller.av('Stop');
    await state.pollOnce();
    return state.get();
  }

  /**
   * @param {number} positionSec
   */
  async function seek(positionSec) {
    const sec = Math.max(0, Math.floor(Number(positionSec) || 0));
    await controller.av('Seek', { Unit: 'REL_TIME', Target: formatSec(sec) });
    await state.pollOnce();
    return state.get();
  }

  async function next() {
    const idx = queue.nextIndex();
    if (idx === -1) throw new Error('End of queue');
    queue.setCurrent(idx);
    await playItem(queue.current());
    await state.pollOnce();
    return state.get();
  }

  async function previous() {
    const idx = queue.prevIndex();
    if (idx === -1) throw new Error('Start of queue');
    queue.setCurrent(idx);
    await playItem(queue.current());
    await state.pollOnce();
    return state.get();
  }

  /**
   * Plays a queue item by its queue id, or adds+plays a catalog item.
   * @param {any} item
   */
  async function playNow(item) {
    const items = queue.snapshot().items;
    let idx = item.id ? items.findIndex((x) => x.id === item.id) : -1;
    if (idx === -1) {
      const entry = queue.add(item);
      idx = queue.snapshot().items.findIndex((x) => x.id === entry.id);
    }
    queue.setCurrent(idx);
    await playItem(queue.current());
    await state.pollOnce();
    return state.get();
  }

  /**
   * Plays a whole catalog list (album/playlist) starting at startIndex:
   * replaces the queue with the list so Next/Previous walk it natively.
   * @param {any[]} list
   * @param {number} [startIndex]
   */
  async function playList(list, startIndex = 0, startPositionSec = 0) {
    const valid = (Array.isArray(list) ? list : []).filter((i) => i && i.trackId && i.title);
    if (!valid.length) throw new Error('Nothing to play');
    queue.replaceAll(valid, startIndex);
    await playItem(queue.current());
    await state.pollOnce();
    await seekToPosition(startPositionSec);
    return state.get();
  }

  /**
   * @param {number} index
   */
  async function playIndex(index) {
    const items = queue.snapshot().items;
    const idx = Number(index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= items.length) throw new Error('Invalid queue index');
    queue.setCurrent(idx);
    await playItem(queue.current());
    await state.pollOnce();
    return state.get();
  }

  /** @param {number} volume 0-100 */
  async function setVolume(volume) {
    const v = Math.max(0, Math.min(100, Math.round(Number(volume) || 0)));
    await controller.rc('SetVolume', { DesiredVolume: v });
    await state.refreshVolume();
    return state.get();
  }

  /** @param {boolean} muted */
  async function setMute(muted) {
    await controller.rc('SetMute', { DesiredMute: muted ? 1 : 0 });
    await state.refreshVolume();
    return state.get();
  }

  return { play, pause, stop, seek, next, previous, playNow, playList, playIndex, playRadio, playRadioAt, setVolume, setMute, streamUrl, setSleepTimer, cancelSleepTimer, sleepInfo };
}
