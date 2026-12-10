import { unescapeXml } from '../wiim/upnp.mjs';

/**
 * Parses UPnP time "H:MM:SS" or "HH:MM:SS.mmm" into seconds.
 * @param {string|undefined} value
 * @returns {number}
 */
export function parseTimeToSec(value) {
  const m = /^(\d+):(\d+):(\d+)/.exec(String(value || ''));
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

/**
 * @param {number} sec
 * @returns {string} H:MM:SS
 */
export function formatSec(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/**
 * Reads a tag from a DIDL-Lite metadata string.
 * @param {string} meta
 * @param {string} tag
 * @returns {string}
 */
function metaField(meta, tag) {
  const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(meta || '');
  return m ? unescapeXml(m[1]).trim() : '';
}

/**
 * Polls the selected WiiM renderer and maintains a snapshot for the web UI.
 * The device is the source of truth for what is playing; the queue is only
 * kept in sync by track id.
 *
 * @param {{ controller: any, queue: any, events: any, log: Function, pollMs?: number, onTrackEnd?: () => Promise<void>, describeStream?: (uri: string) => any }} deps
 */
export function createPlaybackState({ controller, queue, events, log, pollMs = 2000, onTrackEnd = async () => {}, describeStream = () => null }) {
  /** @type {any} */
  let snapshot = {
    ok: true,
    device: null,
    transport: { state: 'UNKNOWN', status: 'not polled yet' },
    track: null,
    streamInfo: null,
    positionSec: 0,
    durationSec: 0,
    volume: null,
    muted: null,
    updatedAt: null,
    stale: true,
  };
  /** @type {NodeJS.Timeout|null} */
  let timer = null;
  let polling = false;
  let volumeTick = 0;
  let previousTransport = 'UNKNOWN';

  /** @param {any} patch */
  function update(patch) {
    snapshot = { ...snapshot, ...patch, updatedAt: new Date().toISOString() };
    events.broadcast('state', snapshot);
  }

  function queueTitle(trackId) {
    const item = queue.snapshot().items.find((x) => String(x.trackId) === String(trackId));
    return item ? item.title : '';
  }

  async function pollOnce() {
    if (polling) return;
    polling = true;
    try {
      const dev = controller.selected();
      if (!dev) {
        update({ device: null, transport: { state: 'UNKNOWN', status: 'no device selected' }, stale: true });
        return;
      }
      const ti = await controller.av('GetTransportInfo');
      const pi = await controller.av('GetPositionInfo');
      const uri = pi.TrackURI || '';
      const streamMatch = /\/yandex\/stream\/([^/?#]+)/.exec(uri);
      const trackId = streamMatch ? decodeURIComponent(streamMatch[1]) : null;

      const meta = pi.TrackMetaData || '';
      const track = uri
        ? {
            uri,
            title: metaField(meta, 'dc:title') || (trackId ? queueTitle(trackId) : ''),
            artist: metaField(meta, 'upnp:artist'),
            album: metaField(meta, 'upnp:album'),
            cover: metaField(meta, 'upnp:albumArtURI'),
            durationSec: parseTimeToSec(pi.TrackDuration),
          }
        : null;

      // Track end (not a user Stop): the renderer stopped at the very end.
      const transportState = ti.CurrentTransportState || 'UNKNOWN';
      const positionSec = parseTimeToSec(pi.RelTime);
      const durationSec = parseTimeToSec(pi.TrackDuration);
      const ended = previousTransport === 'PLAYING' && transportState === 'STOPPED' && durationSec > 0 && positionSec >= durationSec - 2;
      previousTransport = transportState;

      let volume = snapshot.volume;
      let muted = snapshot.muted;
      if (volumeTick++ % 5 === 0) {
        try {
          volume = Number((await controller.rc('GetVolume')).CurrentVolume);
        } catch {}
        try {
          muted = (await controller.rc('GetMute')).CurrentMute === '1';
        } catch {}
      }

      dev.online = true;
      update({
        device: { id: dev.id, name: dev.friendlyName, model: dev.modelName, ip: dev.ip, online: true },
        transport: { state: transportState, status: ti.CurrentTransportStatus || '' },
        track,
        streamInfo: uri ? describeStream(uri) : null,
        positionSec,
        durationSec,
        volume,
        muted,
        stale: false,
      });

      if (ended) {
        try {
          await onTrackEnd();
        } catch (e) {
          log('onTrackEnd failed:', e.message);
        }
      }
    } catch (e) {
      const dev = controller.selected();
      update({
        device: dev ? { id: dev.id, name: dev.friendlyName, model: dev.modelName, ip: dev.ip, online: false } : null,
        transport: { state: 'UNKNOWN', status: e.message },
        stale: true,
      });
    } finally {
      polling = false;
    }
  }

  /** Reads volume/mute immediately after a command and publishes the result. */
  async function refreshVolume() {
    let volume = snapshot.volume;
    let muted = snapshot.muted;
    try {
      volume = Number((await controller.rc('GetVolume')).CurrentVolume);
    } catch {}
    try {
      muted = (await controller.rc('GetMute')).CurrentMute === '1';
    } catch {}
    update({ volume, muted });
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    // Faster polling while a browser is listening, slower when idle.
    const delay = events.count() > 0 ? pollMs : Math.max(pollMs, 5000);
    timer = setTimeout(async () => {
      await pollOnce();
      schedule();
    }, delay);
    timer.unref?.();
  }

  function start() {
    if (timer) return;
    pollOnce();
    schedule();
  }

  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  return { start, stop, pollOnce, refreshVolume, get: () => snapshot };
}
