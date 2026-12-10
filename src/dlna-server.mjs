#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import dgram from 'node:dgram';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const getArg = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const HOST = getArg('--host', process.env.WMB_HOST || '192.168.1.108');
const PORT = Number(getArg('--port', process.env.WMB_PORT || '8899'));
const FRIENDLY_NAME = getArg('--name', process.env.WMB_NAME || 'WiiM Music Bridge');
const MEDIA_DIR = path.resolve(getArg('--media-dir', process.env.WMB_MEDIA_DIR || './assets'));
const CACHE_DIR = path.resolve('.cache');
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const YANDEX_ADAPTER = path.join(PROJECT_ROOT, 'scripts', 'yandex_adapter.py');
const YANDEX_PY = path.join(PROJECT_ROOT, '.venv', 'bin', 'python');

function loadDotEnv() {
  const envPath = path.join(PROJECT_ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line || line.trim().startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1,-1);
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadDotEnv();
const YANDEX_ENABLED = Boolean(process.env.YANDEX_MUSIC_TOKEN);
const yandexCache = { search: new Map(), liked: null, likedAt: 0, track: new Map() };
let lastYandexQuery = process.env.YANDEX_DEFAULT_QUERY || 'Miyagi';
fs.mkdirSync(CACHE_DIR, { recursive: true });
const UUID_FILE = path.join(CACHE_DIR, 'device-uuid.txt');
const DEVICE_UUID = fs.existsSync(UUID_FILE) ? fs.readFileSync(UUID_FILE, 'utf8').trim() : (() => { const u = randomUUID(); fs.writeFileSync(UUID_FILE, u); return u; })();
const SERVER_NAME = 'WiiM-Music-Bridge/0.1 UPnP/1.0 DLNADOC/1.50';
const UDN = `uuid:${DEVICE_UUID}`;

const mimeByExt = { '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg' };

function now() { return new Date().toISOString(); }
function log(...a) { console.log(now(), ...a); }
function warn(...a) { console.warn(now(), 'WARN', ...a); }

function xmlEscape(s='') {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
}

function getLanIp() { return HOST; }
function baseUrl() { return `http://${getLanIp()}:${PORT}`; }

function listAudioFiles() {
  if (!fs.existsSync(MEDIA_DIR)) return [];
  return fs.readdirSync(MEDIA_DIR).filter(f => mimeByExt[path.extname(f).toLowerCase()]).sort().map((f, idx) => {
    const full = path.join(MEDIA_DIR, f);
    const st = fs.statSync(full);
    const ext = path.extname(f).toLowerCase();
    return {
      id: `track:${idx+1}`,
      parentID: 'album:1',
      title: path.basename(f, ext),
      artist: 'Test Artist',
      album: 'Test Album',
      genre: 'Test',
      trackNumber: idx+1,
      ext,
      mime: mimeByExt[ext],
      size: st.size,
      file: full,
      urlPath: `/media/${idx+1}/${encodeURIComponent(f)}`,
      artPath: null,
    };
  });
}

function trackById(id) { return listAudioFiles().find(t => t.id === id || t.urlPath.endsWith(id)); }
function trackByMediaPath(urlPath) { const files = listAudioFiles(); return files.find(t => urlPath === t.urlPath) || files.find(t => urlPath.startsWith(`/media/${t.id.split(':')[1]}/`)); }

function runYandexOnce(args, timeoutMs, shouldRun) {
  return new Promise((resolve, reject) => {
    const child = spawn(YANDEX_PY, [YANDEX_ADAPTER, ...args], {
      cwd: PROJECT_ROOT,
      env: { ...process.env },
      stdio: ['ignore','pipe','pipe']
    });
    let out=''; let err=''; let poll = null;
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error(`yandex adapter timeout (${args[0]})`)); }, timeoutMs);
    if (shouldRun) {
      // Kill a resolve nobody is waiting for anymore (user skipped the track).
      poll = setInterval(() => {
        if (!shouldRun()) { clearInterval(poll); child.kill('SIGKILL'); reject(new Error('cancelled')); }
      }, 500);
    }
    const cleanup = () => { clearTimeout(timer); if (poll) clearInterval(poll); };
    child.stdout.on('data', d => out += d.toString('utf8'));
    child.stderr.on('data', d => err += d.toString('utf8'));
    child.on('error', e => { cleanup(); reject(e); });
    child.on('close', code => {
      cleanup();
      if (code !== 0) return reject(new Error((err || out || `exit ${code}`).slice(0,500)));
      try { resolve(JSON.parse(out)); } catch(e) { reject(new Error(`bad json from yandex adapter: ${out.slice(0,200)}`)); }
    });
  });
}

// One adapter call at a time: parallel resolves during rapid track switching
// made Yandex throttle us (12-15s responses, timeouts).
let yandexQueue = Promise.resolve();
function enqueueYandex(task) {
  const run = yandexQueue.then(task, task);
  yandexQueue = run.then(() => {}, () => {});
  return run;
}

async function runYandex(args, { timeoutMs = 30000, retries = 1, shouldRun } = {}) {
  if (!YANDEX_ENABLED) throw new Error('Yandex token not configured');
  return enqueueYandex(async () => {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (shouldRun && !shouldRun()) throw new Error('cancelled');
      try { return await runYandexOnce(args, timeoutMs, shouldRun); }
      catch (e) {
        lastErr = e;
        if (e.message === 'cancelled') throw e;
        if (attempt < retries) {
          warn(`yandex adapter retry ${attempt + 1}/${retries} for ${args[0]}: ${e.message}`);
          await new Promise(r => setTimeout(r, 700));
        }
      }
    }
    throw lastErr;
  });
}

async function yandexSearch(query, limit=25) {
  const key = `${query}::${limit}`;
  const cached = yandexCache.search.get(key);
  if (cached && (Date.now() - cached.at) < 60_000) return cached.data;
  const data = await runYandex(['search', query, '--limit', String(limit)]);
  yandexCache.search.set(key, { at: Date.now(), data });
  return data;
}

async function yandexLiked(limit=50) {
  if (yandexCache.liked && (Date.now() - yandexCache.likedAt) < 60_000) return yandexCache.liked;
  const data = await runYandex(['liked', '--limit', String(limit)]);
  yandexCache.liked = data; yandexCache.likedAt = Date.now();
  return data;
}

const yandexInflight = new Map(); // trackId -> { promise, holders }
function yandexResolve(trackId) {
  const cached = yandexCache.track.get(trackId);
  if (cached && (Date.now() - cached.at) < 5*60_000) {
    return { promise: Promise.resolve(cached.data), release: () => {} }; // URLs may expire; 5 min cache
  }
  let entry = yandexInflight.get(trackId);
  if (!entry) {
    const e = { holders: 0 };
    // WiiM opens several connections per track; resolve once and share the result.
    e.promise = (async () => {
      try {
        const data = await runYandex(['resolve', trackId], { shouldRun: () => e.holders > 0 });
        yandexCache.track.set(trackId, { at: Date.now(), data });
        return data;
      } finally {
        yandexInflight.delete(trackId);
      }
    })();
    yandexInflight.set(trackId, e);
    entry = e;
  }
  entry.holders++;
  let released = false;
  const release = () => { if (!released) { released = true; entry.holders--; } };
  return { promise: entry.promise, release };
}

function yandexTrackToDidl(t, parentID='yandex:search') {
  const id = `ytrack:${t.track_id || t.id}`;
  const title = t.title || `Track ${t.id}`;
  const artist = t.artist || 'Unknown Artist';
  const album = t.album || '';
  const dur = t.duration_sec ? formatDuration(t.duration_sec) : null;
  const resUrl = `${baseUrl()}/yandex/stream/${encodeURIComponent(t.track_id || t.id)}`;
  const protocolInfo = 'http-get:*:audio/mpeg:*';
  const cover = t.cover ? `<upnp:albumArtURI>${xmlEscape(t.cover)}</upnp:albumArtURI>` : '';
  const durTag = dur ? ` duration="${dur}"` : '';
  return `\n<item id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1">`+
    `\n  <dc:title>${xmlEscape(title)}</dc:title>`+
    `\n  <upnp:class>object.item.audioItem.musicTrack</upnp:class>`+
    `\n  <upnp:artist>${xmlEscape(artist)}</upnp:artist>`+
    (album ? `\n  <upnp:album>${xmlEscape(album)}</upnp:album>` : '')+
    cover+
    `\n  <res protocolInfo="${xmlEscape(protocolInfo)}"${durTag}>${xmlEscape(resUrl)}</res>`+
    `\n</item>`;
}

function formatDuration(sec) {
  const s = Math.max(0, Number(sec)||0);
  const h = Math.floor(s/3600);
  const m = Math.floor((s%3600)/60);
  const ss = Math.floor(s%60);
  return `${h}:${String(m).padStart(2,'0')}:${String(ss).padStart(2,'0')}`;
}


function didlItem(track) {
  const resUrl = `${baseUrl()}${track.urlPath}`;
  const protocolInfo = `http-get:*:${track.mime}:*`;
  return `\n<item id="${xmlEscape(track.id)}" parentID="${xmlEscape(track.parentID)}" restricted="1">`+
    `\n  <dc:title>${xmlEscape(track.title)}</dc:title>`+
    `\n  <upnp:class>object.item.audioItem.musicTrack</upnp:class>`+
    `\n  <upnp:artist>${xmlEscape(track.artist)}</upnp:artist>`+
    `\n  <upnp:album>${xmlEscape(track.album)}</upnp:album>`+
    `\n  <upnp:genre>${xmlEscape(track.genre)}</upnp:genre>`+
    `\n  <upnp:originalTrackNumber>${track.trackNumber}</upnp:originalTrackNumber>`+
    `\n  <res protocolInfo="${xmlEscape(protocolInfo)}" size="${track.size}">${xmlEscape(resUrl)}</res>`+
    `\n</item>`;
}

function didlContainer(id, parentID, title, childCount) {
  return `\n<container id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1" searchable="1" childCount="${childCount}">`+
    `\n  <dc:title>${xmlEscape(title)}</dc:title>`+
    `\n  <upnp:class>object.container.storageFolder</upnp:class>`+
    `\n</container>`;
}

function didlMusicAlbum(id, parentID, title, artist, childCount) {
  return `\n<container id="${xmlEscape(id)}" parentID="${xmlEscape(parentID)}" restricted="1" searchable="1" childCount="${childCount}">`+
    `\n  <dc:title>${xmlEscape(title)}</dc:title>`+
    `\n  <upnp:class>object.container.album.musicAlbum</upnp:class>`+
    `\n  <upnp:artist>${xmlEscape(artist)}</upnp:artist>`+
    `\n</container>`;
}

async function browseResultAsync(objectId, browseFlag) {
  const tracks = listAudioFiles();
  const flag = browseFlag || 'BrowseDirectChildren';

  const rootChildren = [
    didlContainer('music:1', '0', 'Test Music', 1),
  ];
  if (YANDEX_ENABLED) {
    rootChildren.push(didlContainer('yandex:root', '0', 'Yandex Music', 2));
  }

  if (flag === 'BrowseMetadata') {
    const meta = [];
    if (objectId === '0') meta.push(didlContainer('0', '-1', FRIENDLY_NAME, rootChildren.length));
    else if (objectId === 'music:1') meta.push(didlContainer('music:1', '0', 'Test Music', 1));
    else if (objectId === 'album:1') meta.push(didlMusicAlbum('album:1', 'music:1', 'Test Album', tracks.length));
    else if (objectId === 'yandex:root') meta.push(didlContainer('yandex:root', '0', 'Yandex Music', 2));
    else if (objectId === 'yandex:liked') meta.push(didlContainer('yandex:liked', 'yandex:root', 'Liked Tracks', 0));
    else if (objectId === 'yandex:search') meta.push(didlContainer('yandex:search', 'yandex:root', `Search: ${lastYandexQuery}`, 0));
    else {
      const t = tracks.find(x => x.id === objectId);
      if (t) meta.push(didlItem(t));
    }
    return { result: meta.join(''), numberReturned: meta.length, totalMatches: meta.length, updateID: '1' };
  }

  if (objectId === '0') {
    return { result: rootChildren.join(''), numberReturned: rootChildren.length, totalMatches: rootChildren.length, updateID: '1' };
  }
  if (objectId === 'music:1') {
    const musicChildren = [didlMusicAlbum('album:1', 'music:1', 'Test Album', tracks.length)];
    return { result: musicChildren.join(''), numberReturned: musicChildren.length, totalMatches: musicChildren.length, updateID: '1' };
  }
  if (objectId === 'album:1') {
    const items = tracks.map(didlItem).join('');
    return { result: items, numberReturned: tracks.length, totalMatches: tracks.length, updateID: '1' };
  }

  if (objectId === 'yandex:root') {
    const kids = [
      didlContainer('yandex:liked', 'yandex:root', 'Liked Tracks', 100),
      didlContainer('yandex:search', 'yandex:root', `Search: ${lastYandexQuery}`, 25),
    ];
    return { result: kids.join(''), numberReturned: kids.length, totalMatches: kids.length, updateID: '1' };
  }
  if (objectId === 'yandex:liked') {
    const data = await yandexLiked(50);
    const items = (data.tracks || []).map(t => yandexTrackToDidl(t, 'yandex:liked')).join('');
    const n = (data.tracks || []).length;
    return { result: items, numberReturned: n, totalMatches: n, updateID: '1' };
  }
  if (objectId === 'yandex:search') {
    const data = await yandexSearch(lastYandexQuery, 25);
    const items = (data.tracks || []).map(t => yandexTrackToDidl(t, 'yandex:search')).join('');
    const n = (data.tracks || []).length;
    return { result: items, numberReturned: n, totalMatches: n, updateID: '1' };
  }
  return { result: '', numberReturned: 0, totalMatches: 0, updateID: '1' };
}

function didlEnvelope(innerXml) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n`+
`<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" `+
`xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" `+
`xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" `+
`xmlns:dlna="urn:schemas-dlna-org:metadata-1-0/">`+
innerXml+
`\n</DIDL-Lite>`;
}

function soapEnvelope(body) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n`+
`<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">`+
`<s:Body>${body}</s:Body></s:Envelope>`;
}

async function browseResponse(argsMap) {
  const objectId = argsMap.ObjectID ?? '0';
  const browseFlag = argsMap.BrowseFlag ?? 'BrowseDirectChildren';
  const startingIndex = Number(argsMap.StartingIndex || 0);
  const requestedCount = Number(argsMap.RequestedCount || 0);
  log(`[SOAP] Browse ObjectID=${JSON.stringify(objectId)} BrowseFlag=${JSON.stringify(browseFlag)} StartingIndex=${startingIndex} RequestedCount=${requestedCount} Filter=${JSON.stringify(argsMap.Filter||'')} Sort=${JSON.stringify(argsMap.SortCriteria||'')}`);
  const full = await browseResultAsync(objectId, browseFlag);
  let itemsXml = full.result;
  let returned = full.numberReturned;
  let total = full.totalMatches;
  if (browseFlag !== 'BrowseMetadata' && (startingIndex > 0 || requestedCount > 0)) {
    const parts = full.result.split(/\n(?=<item |<container )/g).filter(Boolean);
    total = parts.length;
    const slice = requestedCount > 0 ? parts.slice(startingIndex, startingIndex + requestedCount) : parts.slice(startingIndex);
    itemsXml = slice.join('');
    returned = slice.length;
  }
  const didl = didlEnvelope(itemsXml);
  const body = `<u:BrowseResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1">`+
    `<Result>${xmlEscape(didl)}</Result>`+
    `<NumberReturned>${returned}</NumberReturned>`+
    `<TotalMatches>${total}</TotalMatches>`+
    `<UpdateID>${full.updateID}</UpdateID>`+
  `</u:BrowseResponse>`;
  return soapEnvelope(body);
}

async function searchResponse(argsMap) {
  const criteria = argsMap.SearchCriteria || '';
  const containerId = argsMap.ContainerID || '0';
  log(`[SOAP] Search ContainerID=${JSON.stringify(containerId)} Criteria=${JSON.stringify(criteria)} StartingIndex=${argsMap.StartingIndex||0} RequestedCount=${argsMap.RequestedCount||0}`);
  const m = /\"(.*?)\"/.exec(criteria);
  const query = m ? m[1] : '';
  if (query && YANDEX_ENABLED) {
    try {
      lastYandexQuery = query;
      const data = await yandexSearch(query, 25);
      const items = (data.tracks || []).map(t => yandexTrackToDidl(t, containerId || 'yandex:search')).join('');
      const n = (data.tracks || []).length;
      const didl = didlEnvelope(items);
      const body = `<u:SearchResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1">`+
        `<Result>${xmlEscape(didl)}</Result><NumberReturned>${n}</NumberReturned><TotalMatches>${n}</TotalMatches><UpdateID>1</UpdateID>`+
      `</u:SearchResponse>`;
      return soapEnvelope(body);
    } catch (e) {
      warn('Yandex search failed', e.message);
    }
  }
  const didl = didlEnvelope('');
  const body = `<u:SearchResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1">`+
    `<Result>${xmlEscape(didl)}</Result><NumberReturned>0</NumberReturned><TotalMatches>0</TotalMatches><UpdateID>1</UpdateID>`+
  `</u:SearchResponse>`;
  return soapEnvelope(body);
}

function systemUpdateIdResponse() {
  return soapEnvelope(`<u:GetSystemUpdateIDResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><Id>1</Id></u:GetSystemUpdateIDResponse>`);
}
function searchCapsResponse() {
  return soapEnvelope(`<u:GetSearchCapabilitiesResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><SearchCaps></SearchCaps></u:GetSearchCapabilitiesResponse>`);
}
function sortCapsResponse() {
  return soapEnvelope(`<u:GetSortCapabilitiesResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><SortCaps></SortCaps></u:GetSortCapabilitiesResponse>`);
}
function cmProtocolInfoResponse() {
  const src = 'http-get:*:audio/mpeg:*,http-get:*:audio/flac:*,http-get:*:audio/wav:*,http-get:*:audio/mp4:*,http-get:*:audio/aac:*';
  return soapEnvelope(`<u:GetProtocolInfoResponse xmlns:u="urn:schemas-upnp-org:service:ConnectionManager:1"><Source>${xmlEscape(src)}</Source><Sink></Sink></u:GetProtocolInfoResponse>`);
}
function cmCurrentIdsResponse() {
  return soapEnvelope(`<u:GetCurrentConnectionIDsResponse xmlns:u="urn:schemas-upnp-org:service:ConnectionManager:1"><ConnectionIDs>0</ConnectionIDs></u:GetCurrentConnectionIDsResponse>`);
}
function cmCurrentConnResponse() {
  return soapEnvelope(`<u:GetCurrentConnectionInfoResponse xmlns:u="urn:schemas-upnp-org:service:ConnectionManager:1">`+
    `<RcsID>-1</RcsID><AVTransportID>-1</AVTransportID><ProtocolInfo></ProtocolInfo>`+
    `<PeerConnectionManager></PeerConnectionManager><PeerConnectionID>-1</PeerConnectionID>`+
    `<Direction>Output</Direction><Status>OK</Status>`+
  `</u:GetCurrentConnectionInfoResponse>`);
}

function parseSoapArgs(xml) {
  // very small parser for simple Browse/Search args; enough for PoC
  const args = {};
  const tagRe = /<([A-Za-z0-9_]+)>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = tagRe.exec(xml))) {
    const k = m[1];
    const v = m[2].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
    if (!['Envelope','Body','Browse','Search','GetSearchCapabilities','GetSortCapabilities','GetSystemUpdateID','GetProtocolInfo','GetCurrentConnectionIDs','GetCurrentConnectionInfo'].includes(k)) {
      if (!(k in args)) args[k] = v;
    }
  }
  return args;
}

function deviceDescriptionXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>\n`+
`<root xmlns="urn:schemas-upnp-org:device-1-0" xmlns:dlna="urn:schemas-dlna-org:device-1-0">`+
`<specVersion><major>1</major><minor>0</minor></specVersion>`+
`<device>`+
  `<deviceType>urn:schemas-upnp-org:device:MediaServer:1</deviceType>`+
  `<friendlyName>${xmlEscape(FRIENDLY_NAME)}</friendlyName>`+
  `<manufacturer>WiiM Music Bridge</manufacturer>`+
  `<manufacturerURL>https://local.invalid/</manufacturerURL>`+
  `<modelDescription>Virtual DLNA MediaServer PoC</modelDescription>`+
  `<modelName>WiiM Music Bridge</modelName>`+
  `<modelNumber>0.1</modelNumber>`+
  `<UDN>${UDN}</UDN>`+
  `<dlna:X_DLNADOC xmlns:dlna="urn:schemas-dlna-org:device-1-0">DMS-1.50</dlna:X_DLNADOC>`+
  `<serviceList>`+
    `<service>`+
      `<serviceType>urn:schemas-upnp-org:service:ContentDirectory:1</serviceType>`+
      `<serviceId>urn:upnp-org:serviceId:ContentDirectory</serviceId>`+
      `<SCPDURL>/contentdirectory.xml</SCPDURL>`+
      `<controlURL>/contentdirectory/control</controlURL>`+
      `<eventSubURL>/contentdirectory/event</eventSubURL>`+
    `</service>`+
    `<service>`+
      `<serviceType>urn:schemas-upnp-org:service:ConnectionManager:1</serviceType>`+
      `<serviceId>urn:upnp-org:serviceId:ConnectionManager</serviceId>`+
      `<SCPDURL>/connectionmanager.xml</SCPDURL>`+
      `<controlURL>/connectionmanager/control</controlURL>`+
      `<eventSubURL>/connectionmanager/event</eventSubURL>`+
    `</service>`+
  `</serviceList>`+
`</device></root>`;
}

function contentDirectoryScpd() {
  return `<?xml version="1.0" encoding="UTF-8"?>\n`+
`<scpd xmlns="urn:schemas-upnp-org:service-1-0">`+
`<specVersion><major>1</major><minor>0</minor></specVersion>`+
`<actionList>`+
  actionDef('Browse', [['ObjectID','in','A_ARG_TYPE_ObjectID'],['BrowseFlag','in','A_ARG_TYPE_BrowseFlag'],['Filter','in','A_ARG_TYPE_Filter'],['StartingIndex','in','A_ARG_TYPE_Index'],['RequestedCount','in','A_ARG_TYPE_Count'],['SortCriteria','in','A_ARG_TYPE_SortCriteria'],['Result','out','A_ARG_TYPE_Result'],['NumberReturned','out','A_ARG_TYPE_Count'],['TotalMatches','out','A_ARG_TYPE_Count'],['UpdateID','out','A_ARG_TYPE_UpdateID']])+
  actionDef('Search', [['ContainerID','in','A_ARG_TYPE_ObjectID'],['SearchCriteria','in','A_ARG_TYPE_SearchCriteria'],['Filter','in','A_ARG_TYPE_Filter'],['StartingIndex','in','A_ARG_TYPE_Index'],['RequestedCount','in','A_ARG_TYPE_Count'],['SortCriteria','in','A_ARG_TYPE_SortCriteria'],['Result','out','A_ARG_TYPE_Result'],['NumberReturned','out','A_ARG_TYPE_Count'],['TotalMatches','out','A_ARG_TYPE_Count'],['UpdateID','out','A_ARG_TYPE_UpdateID']])+
  actionDef('GetSearchCapabilities', [['SearchCaps','out','A_ARG_TYPE_SearchCaps']])+
  actionDef('GetSortCapabilities', [['SortCaps','out','A_ARG_TYPE_SortCaps']])+
  actionDef('GetSystemUpdateID', [['Id','out','A_ARG_TYPE_UpdateID']])+
`</actionList>`+
`<serviceStateTable>`+
  stateVar('A_ARG_TYPE_ObjectID','string')+
  stateVar('A_ARG_TYPE_Result','string')+
  stateVar('A_ARG_TYPE_BrowseFlag','string', ['BrowseMetadata','BrowseDirectChildren'])+
  stateVar('A_ARG_TYPE_Filter','string')+
  stateVar('A_ARG_TYPE_SortCriteria','string')+
  stateVar('A_ARG_TYPE_SearchCriteria','string')+
  stateVar('A_ARG_TYPE_Index','ui4')+
  stateVar('A_ARG_TYPE_Count','ui4')+
  stateVar('A_ARG_TYPE_UpdateID','ui4')+
  stateVar('A_ARG_TYPE_SearchCaps','string')+
  stateVar('A_ARG_TYPE_SortCaps','string')+
  stateVar('SystemUpdateID','ui4', null, true)+
`</serviceStateTable></scpd>`;
}

function connectionManagerScpd() {
  return `<?xml version="1.0" encoding="UTF-8"?>\n`+
`<scpd xmlns="urn:schemas-upnp-org:service-1-0">`+
`<specVersion><major>1</major><minor>0</minor></specVersion>`+
`<actionList>`+
  actionDef('GetProtocolInfo', [['Source','out','SourceProtocolInfo'],['Sink','out','SinkProtocolInfo']])+
  actionDef('GetCurrentConnectionIDs', [['ConnectionIDs','out','CurrentConnectionIDs']])+
  actionDef('GetCurrentConnectionInfo', [['ConnectionID','in','A_ARG_TYPE_ConnectionID'],['RcsID','out','A_ARG_TYPE_RcsID'],['AVTransportID','out','A_ARG_TYPE_AVTransportID'],['ProtocolInfo','out','A_ARG_TYPE_ProtocolInfo'],['PeerConnectionManager','out','A_ARG_TYPE_ConnectionManager'],['PeerConnectionID','out','A_ARG_TYPE_ConnectionID'],['Direction','out','A_ARG_TYPE_Direction'],['Status','out','A_ARG_TYPE_ConnectionStatus']])+
`</actionList>`+
`<serviceStateTable>`+
  stateVar('SourceProtocolInfo','string', null, true)+
  stateVar('SinkProtocolInfo','string', null, true)+
  stateVar('CurrentConnectionIDs','string', null, true)+
  stateVar('A_ARG_TYPE_ConnectionStatus','string', ['OK','ContentFormatMismatch','InsufficientBandwidth','UnreliableChannel','Unknown'])+
  stateVar('A_ARG_TYPE_ConnectionManager','string')+
  stateVar('A_ARG_TYPE_Direction','string', ['Input','Output'])+
  stateVar('A_ARG_TYPE_ProtocolInfo','string')+
  stateVar('A_ARG_TYPE_ConnectionID','i4')+
  stateVar('A_ARG_TYPE_AVTransportID','i4')+
  stateVar('A_ARG_TYPE_RcsID','i4')+
`</serviceStateTable></scpd>`;
}

function actionDef(name, args) {
  return `<action><name>${name}</name><argumentList>` + args.map(([n,dir,related]) => `<argument><name>${n}</name><direction>${dir}</direction><relatedStateVariable>${related}</relatedStateVariable></argument>`).join('') + `</argumentList></action>`;
}
function stateVar(name, type, allowed, sendEvents=false) {
  const allowedXml = allowed ? `<allowedValueList>${allowed.map(v=>`<allowedValue>${v}</allowedValue>`).join('')}</allowedValueList>` : '';
  return `<stateVariable sendEvents="${sendEvents?'yes':'no'}"><name>${name}</name><dataType>${type}</dataType>${allowedXml}</stateVariable>`;
}

function sendXml(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'text/xml; charset="utf-8"',
    'Content-Length': Buffer.byteLength(body),
    'Ext': '',
    'Server': SERVER_NAME,
    'Cache-Control': 'no-cache',
  });
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Server': SERVER_NAME });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { data += c; if (data.length > 2_000_000) { reject(new Error('body too large')); req.destroy(); } });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function handleSoapControl(kind, body) {
  const args = parseSoapArgs(body);
  if (kind === 'cd') {
    if (body.includes('Browse')) return await browseResponse(args);
    if (body.includes('Search')) return await searchResponse(args);
    if (body.includes('GetSearchCapabilities')) return searchCapsResponse();
    if (body.includes('GetSortCapabilities')) return sortCapsResponse();
    if (body.includes('GetSystemUpdateID')) return systemUpdateIdResponse();
  }
  if (kind === 'cm') {
    if (body.includes('GetProtocolInfo')) return cmProtocolInfoResponse();
    if (body.includes('GetCurrentConnectionIDs')) return cmCurrentIdsResponse();
    if (body.includes('GetCurrentConnectionInfo')) return cmCurrentConnResponse();
  }
  warn('Unknown SOAP action, returning empty fault-safe response');
  return soapEnvelope(`<u:Error xmlns:u="urn:schemas-upnp-org:control-1-0"><errorCode>401</errorCode><errorDescription>Invalid Action</errorDescription></u:Error>`);
}

async function serveYandexStream(req, res, urlPath) {
  const m = /^\/yandex\/stream\/([^/?#]+?)(?:\.(?:mp3|flac|m4a|aac))?$/i.exec(urlPath);
  if (!m) return sendText(res, 404, 'not found');
  const trackId = decodeURIComponent(m[1]);
  log(`[YAX] ${req.method} track=${trackId} range=${JSON.stringify(req.headers.range||'')} ua=${JSON.stringify(req.headers['user-agent']||'')}`);
  const { promise: resolvePromise, release } = yandexResolve(trackId);
  res.on('close', release);
  try {
    const info = await resolvePromise;
    release();
    const directUrl = info.direct_url;
    if (!directUrl) return sendText(res, 502, 'no direct url');
    const u = new URL(directUrl);
    log(`[YAX] resolved track=${trackId} codec=${info.codec||'?'} bitrate=${info.bitrate_in_kbps||'?'} host=${u.host}`);

    const headers = {};
    if (req.headers.range) headers['Range'] = req.headers.range;
    if (req.headers['user-agent']) headers['User-Agent'] = req.headers['user-agent'];
    // Forward request to Yandex CDN/origin
    const upstream = await fetch(directUrl, { method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers, redirect: 'follow' });

    // Copy relevant headers
    const hop = ['content-type','content-length','content-range','accept-ranges','last-modified','etag'];
    for (const h of hop) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    if (!res.getHeader('Accept-Ranges')) res.setHeader('Accept-Ranges', 'bytes');
    {
      const ct = String(res.getHeader('Content-Type') || '').toLowerCase();
      const codec = (info.codec||'').toLowerCase();
      const mapped = codec.startsWith('flac')
        ? (codec.includes('mp4') ? 'audio/mp4' : 'audio/flac')
        : codec === 'mp3' ? 'audio/mpeg' : codec.startsWith('aac') ? 'audio/aac' : '';
      if (mapped && (!ct || ct.includes('octet-stream'))) res.setHeader('Content-Type', mapped);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('ContentFeatures.DLNA.ORG', '*');
    res.setHeader('transferMode.dlna.org', 'Streaming');
    res.setHeader('Server', SERVER_NAME);
    res.writeHead(upstream.status);

    if (req.method === 'HEAD' || !upstream.body) { res.end(); return; }
    // Pipe WebStream -> Node response; stop pulling when the renderer disconnects (skip/stop).
    const reader = upstream.body.getReader();
    let aborted = false;
    res.on('close', () => {
      aborted = true;
      try { reader.cancel(); } catch {}
    });
    const pump = async () => {
      while (!aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.write(Buffer.from(value))) {
          await new Promise(r => res.once('drain', r));
        }
      }
    };
    try {
      await pump();
    } finally {
      if (!aborted) res.end();
    }
  } catch (e) {
    warn('Yandex stream error', e.message);
    if (!res.headersSent) sendText(res, 502, 'stream resolve/proxy error');
    else try { res.destroy(); } catch {}
  }
}

function serveMedia(req, res, urlPath) {
  const track = trackByMediaPath(urlPath);
  if (!track) return sendText(res, 404, 'not found');
  const st = fs.statSync(track.file);
  const size = st.size;
  const range = req.headers.range;
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', track.mime);
  res.setHeader('ContentFeatures.DLNA.ORG', '*');
  res.setHeader('transferMode.dlna.org', 'Streaming');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Server', SERVER_NAME);

  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }

  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!m) return sendText(res, 400, 'bad range');
    let start = m[1] === '' ? NaN : Number(m[1]);
    let end = m[2] === '' ? NaN : Number(m[2]);
    if (Number.isNaN(start)) { const suffix = end; start = Math.max(0, size - suffix); end = size - 1; }
    else { if (Number.isNaN(end) || end >= size) end = size - 1; }
    if (start < 0 || end < start || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return; }
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    res.setHeader('Content-Length', end - start + 1);
    res.writeHead(206);
    log(`[MEDIA] 206 ${urlPath} bytes=${start}-${end}/${size} ua=${JSON.stringify(req.headers['user-agent']||'')}`);
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(track.file, { start, end }).pipe(res);
    return;
  }
  res.setHeader('Content-Length', size);
  res.writeHead(200);
  if (req.method === 'HEAD') { res.end(); return; }
  log(`[MEDIA] 200 ${urlPath} size=${size} ua=${JSON.stringify(req.headers['user-agent']||'')}`);
  fs.createReadStream(track.file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', baseUrl());
  log(`[HTTP] ${req.method} ${url.pathname} from=${req.socket.remoteAddress} ua=${JSON.stringify(req.headers['user-agent']||'')}`);
  try {
    if (req.method === 'GET' && url.pathname === '/device.xml') return sendXml(res, 200, deviceDescriptionXml());
    if (req.method === 'GET' && url.pathname === '/contentdirectory.xml') return sendXml(res, 200, contentDirectoryScpd());
    if (req.method === 'GET' && url.pathname === '/connectionmanager.xml') return sendXml(res, 200, connectionManagerScpd());
    if (req.method === 'POST' && url.pathname === '/contentdirectory/control') {
      const body = await readBody(req);
      const soapAction = req.headers['soapaction'] || '';
      log(`[SOAP] action=${soapAction}`);
      const xml = await handleSoapControl('cd', body);
      return sendXml(res, 200, xml);
    }
    if (req.method === 'POST' && url.pathname === '/connectionmanager/control') {
      const body = await readBody(req);
      const soapAction = req.headers['soapaction'] || '';
      log(`[SOAP] action=${soapAction}`);
      const xml = await handleSoapControl('cm', body);
      return sendXml(res, 200, xml);
    }
    if ((req.method === 'SUBSCRIBE' || req.method === 'UNSUBSCRIBE') && (url.pathname.endsWith('/event'))) {
      res.writeHead(200, { SID: `uuid:${randomUUID()}`, TIMEOUT: 'Second-1800', Server: SERVER_NAME });
      res.end();
      return;
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/media/')) {
      return serveMedia(req, res, url.pathname);
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/yandex/stream/')) {
      return await serveYandexStream(req, res, url.pathname);
    }
    if (req.method === 'GET' && url.pathname === '/admin/yandex/resolve') {
      const id = (url.searchParams.get('id') || '').trim();
      if (!id) return sendText(res, 400, 'missing id');
      try {
        const info = await yandexResolve(id).promise;
        res.writeHead(200, {'Content-Type':'application/json; charset=utf-8'});
        res.end(JSON.stringify({ ok:true, id, codec: info.codec, lossless: info.lossless, bitrate_in_kbps: info.bitrate_in_kbps, track: info.track, stream: `${baseUrl()}/yandex/stream/${encodeURIComponent(id)}` }, null, 2));
      } catch(e) {
        res.writeHead(502, {'Content-Type':'application/json; charset=utf-8'});
        res.end(JSON.stringify({ ok:false, id, error:e.message }));
      }
      return;
    }
    if (req.method === 'GET' && url.pathname === '/admin/yandex/search') {
      const q = (url.searchParams.get('q') || '').trim();
      if (!q) return sendText(res, 400, 'missing q');
      lastYandexQuery = q;
      try {
        const data = await yandexSearch(q, 25);
        res.writeHead(200, {'Content-Type':'application/json; charset=utf-8'});
        res.end(JSON.stringify({ ok:true, query:q, count:(data.tracks||[]).length, tracks:data.tracks||[] }, null, 2));
      } catch(e) {
        res.writeHead(500, {'Content-Type':'application/json; charset=utf-8'});
        res.end(JSON.stringify({ ok:false, error:e.message }));
      }
      return;
    }
    if (req.method === 'GET' && url.pathname === '/') {
      const tracks = listAudioFiles();
      const html = `<!doctype html><meta charset=utf-8><title>${xmlEscape(FRIENDLY_NAME)}</title>`+
        `<body style="font-family:system-ui;padding:24px;max-width:900px">`+
        `<h1>${xmlEscape(FRIENDLY_NAME)}</h1>`+
        `<p>DLNA MediaServer PoC. Device UUID: <code>${xmlEscape(UDN)}</code></p>`+
        `<p>Device description: <a href="/device.xml">/device.xml</a></p>`+
        `<h2>Tracks (${tracks.length})</h2><ul>`+
        tracks.map(t=>`<li><a href="${t.urlPath}">${xmlEscape(t.title)}</a> <small>${xmlEscape(t.mime)} ${t.size} bytes</small></li>`).join('')+
        `</ul></body>`;
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
      res.end(html);
      return;
    }
    sendText(res, 404, 'not found');
  } catch (e) {
    warn('HTTP error', e);
    if (!res.headersSent) sendText(res, 500, 'internal error');
  }
});

function ssdpHeaders(type, nts) {
  const lines = [
    'NOTIFY * HTTP/1.1',
    'HOST: 239.255.255.250:1900',
    'CACHE-CONTROL: max-age=1800',
    `LOCATION: ${baseUrl()}/device.xml`,
    nts ? `NT: ${type}` : `ST: ${type}`,
    `NTS: ${nts || 'ssdp:alive'}`,
    `SERVER: ${SERVER_NAME}`,
    `USN: ${usnFor(type)}`,
    'BOOTID.UPNP.ORG: 1',
    'CONFIGID.UPNP.ORG: 1',
    '',
    '',
  ];
  return lines.join('\r\n');
}

function usnFor(type) {
  if (type === UDN) return UDN;
  return `${UDN}::${type}`;
}

const ssdpTypes = [
  'upnp:rootdevice',
  UDN,
  'urn:schemas-upnp-org:device:MediaServer:1',
  'urn:schemas-upnp-org:service:ContentDirectory:1',
  'urn:schemas-upnp-org:service:ConnectionManager:1',
];

function msearchResponse(st, mx=1) {
  return [
    'HTTP/1.1 200 OK',
    'CACHE-CONTROL: max-age=1800',
    'EXT:',
    `LOCATION: ${baseUrl()}/device.xml`,
    `SERVER: ${SERVER_NAME}`,
    `ST: ${st}`,
    `USN: ${usnFor(st)}`,
    'BOOTID.UPNP.ORG: 1',
    'CONFIGID.UPNP.ORG: 1',
    `DATE: ${new Date().toUTCString()}`,
    '',
    '',
  ].join('\r\n');
}

let ssdpSocket;
let ssdpSocket2;

function sendSsdpMessage(msg, addr, port) {
  const buf = Buffer.from(msg, 'utf8');
  const socket = ssdpSocket || ssdpSocket2;
  if (!socket) return;
  socket.send(buf, 0, buf.length, port, addr, (err) => {
    if (err) warn('SSDP send error', err.message);
  });
}

function notifyAlive() {
  for (const type of ssdpTypes) {
    const msg = ssdpHeaders(type, 'ssdp:alive');
    sendSsdpMessage(msg, '239.255.255.250', 1900);
  }
  log('[SSDP] NOTIFY alive sent');
}

function notifyByebye() {
  for (const type of ssdpTypes) {
    const msg = ssdpHeaders(type, 'ssdp:byebye');
    sendSsdpMessage(msg, '239.255.255.250', 1900);
  }
  log('[SSDP] NOTIFY byebye sent');
}

function startSsdp() {
  ssdpSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  ssdpSocket.on('error', (err) => {
    warn('SSDP socket error', err.message);
  });
  ssdpSocket.on('message', (msg, rinfo) => {
    const text = msg.toString('utf8');
    if (!text.startsWith('M-SEARCH')) return;
    const m = /ST:\s*([^\r\n]+)/i.exec(text);
    const man = /MAN:\s*"([^"]+)"/i.exec(text);
    if (!man || man[1].toLowerCase() !== 'ssdp:discover') return;
    const st = (m ? m[1].trim() : 'ssdp:all');
    log(`[SSDP] M-SEARCH from ${rinfo.address}:${rinfo.port} ST=${st}`);
    const targets = st === 'ssdp:all' ? ssdpTypes : ssdpTypes.filter(t => t.toLowerCase() === st.toLowerCase());
    if (st !== 'ssdp:all' && targets.length === 0) return;
    for (const target of (st === 'ssdp:all' ? ssdpTypes : targets)) {
      const resp = msearchResponse(target);
      const buf = Buffer.from(resp, 'utf8');
      ssdpSocket.send(buf, 0, buf.length, rinfo.port, rinfo.address, (err) => {
        if (err) warn('SSDP response error', err.message);
      });
    }
  });
  ssdpSocket.bind(1900, () => {
    try {
      ssdpSocket.addMembership('239.255.255.250', HOST);
      // Also try default membership for some setups
      try { ssdpSocket.addMembership('239.255.255.250'); } catch {}
      ssdpSocket.setMulticastTTL(4);
      ssdpSocket.setMulticastLoopback(true);
      log(`[SSDP] listening on 0.0.0.0:1900 multicast on ${HOST}`);
    } catch (e) {
      warn('SSDP membership error', e.message);
    }
  });

  // sender socket for NOTIFY (some systems behave better with separate socket)
  ssdpSocket2 = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  ssdpSocket2.bind(0, HOST, () => {
    try { ssdpSocket2.setMulticastTTL(4); } catch {}
    log(`[SSDP] sender bound to ${HOST}`);
    notifyAlive();
    setInterval(notifyAlive, 30000);
  });
}

server.listen(PORT, HOST, () => {
  log(`${FRIENDLY_NAME} listening on ${baseUrl()}`);
  log(`Device UUID: ${UDN}`);
  log(`Media dir: ${MEDIA_DIR}`);
  log(`Tracks: ${listAudioFiles().map(t=>t.title).join(', ') || '(none)'}`);
  log(`Open: ${baseUrl()}/`);
  startSsdp();
});

process.on('SIGINT', () => { try { notifyByebye(); } catch {} setTimeout(() => process.exit(0), 300); });
process.on('SIGTERM', () => { try { notifyByebye(); } catch {} setTimeout(() => process.exit(0), 300); });
