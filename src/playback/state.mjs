import { unescapeXml } from '../wiim/upnp.mjs';
import { parseStreamUri } from './stream-uri.mjs';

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
 * @param {{ controller: any, queue: any, events: any, log: Function, pollMs?: number, onTrackEnd?: (info?: { kind: string, id: string|null }) => Promise<void>, describeStream?: (uri: string) => any, onTrackEvent?: (event: { type: 'started'|'finished'|'skip', trackId: string, provider: string|null, playedSec: number, durationSec: number }) => void }} deps
 */
export function createPlaybackState({ controller, queue, events, log, pollMs = 2000, onTrackEnd = async () => {}, describeStream = () => null, onTrackEvent = () => {} }) {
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
  // Previous poll's track identity, for started/finished/skip transitions.
  let prevTrackId = null;
  let prevProvider = null;
  let prevPodcastId = null;
  let prevPositionSec = 0;
  let prevDurationSec = 0;
  let startedForId = null;
  let stoppedSkipForId = null;

  /**
   * Emits a playback transition; never throws into the poll loop.
   * @param {'started'|'finished'|'skip'} type
   * @param {string} tid
   * @param {number} playedSec
   * @param {number} durSec
   * @param {string|null} provider
   */
  function emitTrackEvent(type, tid, playedSec, durSec, provider = null) {
    if (!tid) return;
    try {
      onTrackEvent({ type, trackId: tid, provider, playedSec: Math.max(0, Math.round(playedSec || 0)), durationSec: Math.max(0, durSec || 0) });
    } catch (e) {
      log('onTrackEvent failed:', e.message);
    }
  }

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
      const stream = parseStreamUri(uri);
      const trackId = stream ? stream.trackId : null;
      const provider = stream ? stream.provider : null;
      const podcastMatch = /\/stream\/podcasts\/([^/?#]+)/.exec(uri);
      let podcastId = null;
      if (podcastMatch) {
        try {
          podcastId = decodeURIComponent(podcastMatch[1]);
        } catch {
          podcastId = podcastMatch[1];
        }
      }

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
      const wasPlaying = previousTransport === 'PLAYING';
      // Natural end only when the previous poll already saw the position at
      // the end of the track: after a user Stop some renderers report
      // RelTime == TrackDuration, which must not count as "finished".
      // trackId is required: for podcast/radio URIs it is null on both polls
      // (null === null), which must not route a podcast end to the track path.
      const ended = Boolean(trackId) && wasPlaying && transportState === 'STOPPED' && durationSec > 0 && positionSec >= durationSec - 2
        && prevTrackId === trackId && prevDurationSec > 0 && prevPositionSec >= prevDurationSec - 6;
      // Same natural-end detection for finite podcast episodes (auto-next).
      const endedPodcast = Boolean(podcastId) && wasPlaying && transportState === 'STOPPED' && durationSec > 0 && positionSec >= durationSec - 2
        && prevPodcastId === podcastId && prevDurationSec > 0 && prevPositionSec >= prevDurationSec - 6;

      // Playback transitions for feedback consumers (e.g. rotor sessions).
      // "finished" is only the natural end above; a track change or stop well
      // before the end counts as a skip with the played seconds so far.
      if (trackId && transportState === 'PLAYING' && startedForId !== trackId) {
        startedForId = trackId;
        stoppedSkipForId = null;
        emitTrackEvent('started', trackId, positionSec, durationSec, provider);
      }
      if (prevTrackId && trackId !== prevTrackId && wasPlaying && prevDurationSec > 0 && prevPositionSec < prevDurationSec - 2) {
        emitTrackEvent('skip', prevTrackId, prevPositionSec, prevDurationSec, prevProvider);
      }
      if (ended && trackId) {
        emitTrackEvent('finished', trackId, durationSec, durationSec, provider);
      } else if (wasPlaying && transportState === 'STOPPED' && prevTrackId && stoppedSkipForId !== prevTrackId && prevDurationSec > 0 && prevPositionSec < prevDurationSec - 2) {
        // User stop (URI may already be cleared by the renderer): the track
        // was left well before its end, so it counts as skipped.
        stoppedSkipForId = prevTrackId;
        emitTrackEvent('skip', prevTrackId, prevPositionSec, prevDurationSec, prevProvider);
      }
      prevTrackId = trackId;
      prevProvider = provider;
      prevPodcastId = podcastId;
      prevPositionSec = positionSec;
      prevDurationSec = durationSec;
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
          await onTrackEnd({ kind: stream?.provider || 'yandex', id: trackId });
        } catch (e) {
          log('onTrackEnd failed:', e.message);
        }
      } else if (endedPodcast) {
        try {
          await onTrackEnd({ kind: 'podcast', id: podcastId });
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
