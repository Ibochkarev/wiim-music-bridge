// DIDL-Lite builders for the DLNA MediaServer.

/**
 * Escapes a value for XML text/attributes.
 * @param {string} [s]
 * @returns {string}
 */
export function xmlEscape(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Formats seconds as H:MM:SS for DIDL `res@duration`.
 * @param {number} sec
 * @returns {string}
 */
export function formatDuration(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/**
 * Wraps DIDL-Lite items in the standard envelope.
 * @param {string} innerXml
 * @returns {string}
 */
export function didlEnvelope(innerXml) {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" ` +
    `xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" ` +
    `xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" ` +
    `xmlns:dlna="urn:schemas-dlna-org:metadata-1-0/">` +
    innerXml +
    `\n</DIDL-Lite>`
  );
}

/**
 * Local media file as a DIDL-Lite item.
 * @param {any} track
 * @param {string} baseUrl
 * @returns {string}
 */
export function didlItem(track, baseUrl) {
  const resUrl = `${baseUrl}${track.urlPath}`;
  const protocolInfo = `http-get:*:${track.mime}:*`;
  return (
    `\n<item id="${xmlEscape(track.id)}" parentID="${xmlEscape(track.parentID)}" restricted="1">` +
    `\n  <dc:title>${xmlEscape(track.title)}</dc:title>` +
    `\n  <upnp:class>object.item.audioItem.musicTrack</upnp:class>` +
    `\n  <upnp:artist>${xmlEscape(track.artist)}</upnp:artist>` +
    `\n  <upnp:album>${xmlEscape(track.album)}</upnp:album>` +
    `\n  <upnp:genre>${xmlEscape(track.genre)}</upnp:genre>` +
    `\n  <upnp:originalTrackNumber>${track.trackNumber}</upnp:originalTrackNumber>` +
    `\n  <res protocolInfo="${xmlEscape(protocolInfo)}" size="${track.size}">${xmlEscape(resUrl)}</res>` +
    `\n</item>`
  );
}

/**
 * Generic storage-folder container.
 * @param {string} id
 * @param {string} parentID
 * @param {string} title
 * @param {number|null} [childCount]
 * @param {string|null} [artUrl]
 * @returns {string}
 */
export function didlContainer(id, parentID, title, childCount, artUrl) {
  const count = childCount === null || childCount === undefined ? '' : ` childCount="${childCount}"`;
  return (
    `\n<container id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1" searchable="1"${count}>` +
    `\n  <dc:title>${xmlEscape(title)}</dc:title>` +
    `\n  <upnp:class>object.container.storageFolder</upnp:class>` +
    (artUrl ? `\n  <upnp:albumArtURI>${xmlEscape(artUrl)}</upnp:albumArtURI>` : '') +
    `\n</container>`
  );
}

/**
 * Music album container.
 * @param {string} id
 * @param {string} parentID
 * @param {string} title
 * @param {string} artist
 * @param {number|null} childCount
 * @param {string|null} [artUrl]
 * @returns {string}
 */
export function didlMusicAlbum(id, parentID, title, artist, childCount = null, artUrl) {
  const count = childCount === null || childCount === undefined ? '' : ` childCount="${childCount}"`;
  return (
    `\n<container id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1" searchable="1"${count}>` +
    `\n  <dc:title>${xmlEscape(title)}</dc:title>` +
    `\n  <upnp:class>object.container.album.musicAlbum</upnp:class>` +
    (artist ? `\n  <upnp:artist>${xmlEscape(artist)}</upnp:artist>` : '') +
    (artUrl ? `\n  <upnp:albumArtURI>${xmlEscape(artUrl)}</upnp:albumArtURI>` : '') +
    `\n</container>`
  );
}

/**
 * Music artist container.
 * @param {string} id
 * @param {string} parentID
 * @param {string} title
 * @param {number|null} childCount
 * @param {string|null} [artUrl]
 * @returns {string}
 */
export function didlMusicArtist(id, parentID, title, childCount = null, artUrl) {
  const count = childCount === null || childCount === undefined ? '' : ` childCount="${childCount}"`;
  return (
    `\n<container id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1" searchable="1"${count}>` +
    `\n  <dc:title>${xmlEscape(title)}</dc:title>` +
    `\n  <upnp:class>object.container.person.musicArtist</upnp:class>` +
    (artUrl ? `\n  <upnp:albumArtURI>${xmlEscape(artUrl)}</upnp:albumArtURI>` : '') +
    `\n</container>`
  );
}

/**
 * Playlist container.
 * @param {string} id
 * @param {string} parentID
 * @param {string} title
 * @param {number|null} childCount
 * @param {string|null} [artUrl]
 * @returns {string}
 */
export function didlPlaylistContainer(id, parentID, title, childCount = null, artUrl) {
  const count = childCount === null || childCount === undefined ? '' : ` childCount="${childCount}"`;
  return (
    `\n<container id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1" searchable="1"${count}>` +
    `\n  <dc:title>${xmlEscape(title)}</dc:title>` +
    `\n  <upnp:class>object.container.playlistContainer</upnp:class>` +
    (artUrl ? `\n  <upnp:albumArtURI>${xmlEscape(artUrl)}</upnp:albumArtURI>` : '') +
    `\n</container>`
  );
}

/**
 * Generic provider track as a DIDL-Lite item. The stream URL is resolved
 * lazily by the provider's HTTP proxy.
 * @param {{ itemId: string, parentID: string, title: string, artist?: string, album?: string, cover?: string|null, durationSec?: number|null, streamUrl: string, protocolInfo?: string }} t
 * @returns {string}
 */
export function trackToDidl({ itemId, parentID, title, artist, album, cover, durationSec, streamUrl, protocolInfo = 'http-get:*:audio/mpeg:*' }) {
  const dur = durationSec ? formatDuration(durationSec) : null;
  const coverTag = cover ? `<upnp:albumArtURI>${xmlEscape(cover)}</upnp:albumArtURI>` : '';
  const durTag = dur ? ` duration="${dur}"` : '';
  return (
    `\n<item id="${xmlEscape(itemId)}" parentID="${xmlEscape(parentID)}" restricted="1">` +
    `\n  <dc:title>${xmlEscape(title)}</dc:title>` +
    `\n  <upnp:class>object.item.audioItem.musicTrack</upnp:class>` +
    `\n  <upnp:artist>${xmlEscape(artist || 'Unknown Artist')}</upnp:artist>` +
    (album ? `\n  <upnp:album>${xmlEscape(album)}</upnp:album>` : '') +
    coverTag +
    `\n  <res protocolInfo="${xmlEscape(protocolInfo)}"${durTag}>${xmlEscape(streamUrl)}</res>` +
    `\n</item>`
  );
}

// Yandex Music track. The stream URL is resolved lazily by the proxy;
// protocolInfo is deliberately conservative (see docs/development/POC-AUDIT.md).
/**
 * Yandex Music track as a DIDL-Lite item.
 * The stream URL is resolved lazily by the HTTP proxy.
 * @param {any} t
 * @param {string} parentID
 * @param {string} baseUrl
 * @returns {string}
 */
export function yandexTrackToDidl(t, parentID, baseUrl) {
  const id = t.track_id || t.id;
  return trackToDidl({
    itemId: `ytrack:${id}`,
    parentID,
    title: t.title || `Track ${t.id}`,
    artist: t.artist || 'Unknown Artist',
    album: t.album || '',
    cover: t.cover,
    durationSec: t.duration_sec,
    streamUrl: `${baseUrl}/yandex/stream/${encodeURIComponent(id)}`,
  });
}

/**
 * Zvuk track as a DIDL-Lite item. Stream URL is resolved lazily by
 * /zvuk/stream/<id>; protocolInfo stays conservative while the actual codec
 * (MP3 or FLAC-in-MP4) is announced via HTTP Content-Type.
 * @param {any} t
 * @param {string} parentID
 * @param {string} baseUrl
 * @returns {string}
 */
export function zvukTrackToDidl(t, parentID, baseUrl) {
  const id = t.track_id || t.id;
  return trackToDidl({
    itemId: `ztrack:${id}`,
    parentID,
    title: t.title || `Track ${t.id}`,
    artist: t.artist || 'Unknown Artist',
    album: t.album || '',
    cover: t.cover,
    durationSec: t.duration_sec,
    streamUrl: `${baseUrl}/zvuk/stream/${encodeURIComponent(id)}`,
  });
}

/**
 * Radio station as a DIDL-Lite item. Radio is an infinite stream: no
 * duration and no seek attributes are emitted.
 * @param {{ id: string, parentID: string, title: string, url: string, mime: string, artUrl?: string|null }} station
 * @returns {string}
 */
export function didlRadioItem({ id, parentID, title, url, mime, artUrl }) {
  return (
    `\n<item id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1">` +
    `\n  <dc:title>${xmlEscape(title)}</dc:title>` +
    `\n  <upnp:class>object.item.audioItem.audioBroadcast</upnp:class>` +
    (artUrl ? `\n  <upnp:albumArtURI>${xmlEscape(artUrl)}</upnp:albumArtURI>` : '') +
    `\n  <res protocolInfo="http-get:*:${xmlEscape(mime)}:*">${xmlEscape(url)}</res>` +
    `\n</item>`
  );
}

/**
 * Finite audio item (podcast episode, mix) as DIDL-Lite.
 * @param {{ id: string, parentID: string, title: string, url: string, mime: string, artist?: string, album?: string, artUrl?: string|null, durationSec?: number|null }} item
 * @returns {string}
 */
export function didlAudioItem({ id, parentID, title, url, mime, artist, album, artUrl, durationSec }) {
  const duration = durationSec ? ` duration="${formatDuration(durationSec)}"` : '';
  return (
    `\n<item id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1">` +
    `\n  <dc:title>${xmlEscape(title)}</dc:title>` +
    `\n  <upnp:class>object.item.audioItem.musicTrack</upnp:class>` +
    (artist ? `\n  <upnp:artist>${xmlEscape(artist)}</upnp:artist>` : '') +
    (album ? `\n  <upnp:album>${xmlEscape(album)}</upnp:album>` : '') +
    (artUrl ? `\n  <upnp:albumArtURI>${xmlEscape(artUrl)}</upnp:albumArtURI>` : '') +
    `\n  <res protocolInfo="http-get:*:${xmlEscape(mime)}:*"${duration}>${xmlEscape(url)}</res>` +
    `\n</item>`
  );
}
