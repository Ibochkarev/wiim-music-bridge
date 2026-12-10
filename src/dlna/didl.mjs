// DIDL-Lite builders for the DLNA MediaServer.

export function xmlEscape(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function formatDuration(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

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

export function didlContainer(id, parentID, title, childCount) {
  return (
    `\n<container id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1" searchable="1" childCount="${childCount}">` +
    `\n  <dc:title>${xmlEscape(title)}</dc:title>` +
    `\n  <upnp:class>object.container.storageFolder</upnp:class>` +
    `\n</container>`
  );
}

export function didlMusicAlbum(id, parentID, title, artist, childCount) {
  return (
    `\n<container id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1" searchable="1" childCount="${childCount}">` +
    `\n  <dc:title>${xmlEscape(title)}</dc:title>` +
    `\n  <upnp:class>object.container.album.musicAlbum</upnp:class>` +
    `\n  <upnp:artist>${xmlEscape(artist)}</upnp:artist>` +
    `\n</container>`
  );
}

// Yandex Music track. The stream URL is resolved lazily by the proxy;
// protocolInfo is deliberately conservative (see docs/development/POC-AUDIT.md).
export function yandexTrackToDidl(t, parentID, baseUrl) {
  const id = `ytrack:${t.track_id || t.id}`;
  const title = t.title || `Track ${t.id}`;
  const artist = t.artist || 'Unknown Artist';
  const album = t.album || '';
  const dur = t.duration_sec ? formatDuration(t.duration_sec) : null;
  const resUrl = `${baseUrl}/yandex/stream/${encodeURIComponent(t.track_id || t.id)}`;
  const protocolInfo = 'http-get:*:audio/mpeg:*';
  const cover = t.cover ? `<upnp:albumArtURI>${xmlEscape(t.cover)}</upnp:albumArtURI>` : '';
  const durTag = dur ? ` duration="${dur}"` : '';
  return (
    `\n<item id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1">` +
    `\n  <dc:title>${xmlEscape(title)}</dc:title>` +
    `\n  <upnp:class>object.item.audioItem.musicTrack</upnp:class>` +
    `\n  <upnp:artist>${xmlEscape(artist)}</upnp:artist>` +
    (album ? `\n  <upnp:album>${xmlEscape(album)}</upnp:album>` : '') +
    cover +
    `\n  <res protocolInfo="${xmlEscape(protocolInfo)}"${durTag}>${xmlEscape(resUrl)}</res>` +
    `\n</item>`
  );
}
