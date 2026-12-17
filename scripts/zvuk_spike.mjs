#!/usr/bin/env node
// Zvuk M0 diagnostics: token, GraphQL, stream, Range/seek.
// Reads .env from the project root. Never prints the token or signed URLs.
//
//   node scripts/zvuk_spike.mjs
//
import { loadDotEnv } from '../src/config/config.mjs';

loadDotEnv();

const token = process.env.ZVUK_TOKEN || '';
if (!token) {
  console.log('TOKEN: missing (set ZVUK_TOKEN in .env)');
  process.exit(1);
}
console.log(`TOKEN: present (len=${token.length})`);
console.log(`QUALITY: ${process.env.ZVUK_QUALITY || '(unset, default high)'}`);

const BASE = 'https://zvuk.com';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const headers = {
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.7',
  'X-Auth-Token': token,
  Origin: BASE,
  Referer: BASE + '/',
  'User-Agent': UA,
};

/**
 * One GraphQL request; maps anti-bot/auth errors to short messages.
 * @param {string} query
 * @param {Record<string, any>} variables
 * @returns {Promise<any>}
 */
async function gql(query, variables) {
  const r = await fetch(BASE + '/api/v1/graphql', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20000),
  });
  const text = await r.text();
  if (r.status !== 200) return { status: r.status, error: r.status === 418 ? 'anti-bot (418)' : `HTTP ${r.status}` };
  try {
    const j = JSON.parse(text);
    if (j.errors?.length) return { status: 200, error: j.errors.map((e) => e.message).join('; ').slice(0, 200) };
    return { status: 200, data: j.data };
  } catch {
    return { status: 200, error: `invalid JSON (${text.length} bytes)` };
  }
}

/**
 * Hostname of a URL, or "-" when it cannot be parsed. Never returns the full
 * signed URL.
 * @param {string} raw
 * @returns {string}
 */
function hostOf(raw) {
  try {
    return raw ? new URL(raw).host : '-';
  } catch {
    return '-';
  }
}

// 1. Collection (also verifies the token without the redirected profile endpoint).
const coll = await gql(`query{collection{playlists{id} tracks{id}}}`, {});
if (coll.error) console.log(`COLLECTION: ${coll.error}`);
else {
  const c = coll.data?.collection;
  console.log(`COLLECTION: playlists=${c?.playlists?.length ?? 0} likedTracks=${c?.tracks?.length ?? 0}`);
}

// 2. Search
const trackFields = `id title duration artists { id title } release { id title }`;
const search = await gql(
  `query($q:String,$limit:Int){search(query:$q){tracks(limit:$limit){page{next cursor} items{${trackFields}}}}}`,
  { q: 'nirvana', limit: 5 }
);
const tracks = search.data?.search?.tracks?.items ?? [];
if (search.error) console.log(`SEARCH: ${search.error}`);
else console.log(`SEARCH: tracks=${tracks.length} more=${Boolean(search.data?.search?.tracks?.page?.next)}`);
const track = tracks[0];
if (!track) process.exit(0);
console.log(`SEARCH: first=${track.id} "${track.title}" duration=${track.duration}s`);

// 3. Stream URLs
const streamRes = await gql(
  `query($ids:[ID!]!){mediaContents(ids:$ids){... on Track{stream{high mid flac}}}}`,
  { ids: [String(track.id)] }
);
const stream = streamRes.data?.mediaContents?.[0]?.stream;
if (streamRes.error) console.log(`STREAM: ${streamRes.error}`);
for (const k of ['flac', 'high', 'mid']) console.log(`STREAM: ${k} present=${Boolean(stream?.[k])} host=${hostOf(stream?.[k])}`);

// 4. Range + HEAD on the best URL
/**
 * Checks Range/HEAD/seek on a stream URL and prints only safe metadata.
 * @param {string} label
 * @param {string} url
 */
async function probe(label, url) {
  if (!url) return;
  const r = await fetch(url, { headers: { Range: 'bytes=0-65535', 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  const buf = Buffer.from(await r.arrayBuffer());
  const h = r.headers;
  const markers = ['ftyp', 'moov', 'stsd', 'fLaC', 'dfLa', 'mp4a', 'alac', 'mdat'].filter((m) => buf.includes(m));
  console.log(
    `RANGE ${label}: HTTP ${r.status} bytes=${buf.length} type=${h.get('content-type')} ` +
      `len=${h.get('content-length')} cr=${h.get('content-range')}`
  );
  if (markers.length) console.log(`RANGE ${label}: mp4 markers=${markers.join(',')}`);
  const head = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  console.log(`HEAD ${label}: HTTP ${head.status} type=${head.headers.get('content-type')} accept=${head.headers.get('accept-ranges')}`);
  const seek = await fetch(url, { headers: { Range: 'bytes=1000000-1000031', 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  console.log(`SEEK ${label}: HTTP ${seek.status} cr=${seek.headers.get('content-range')}`);
  await seek.body?.cancel();
}
await probe('flac', stream?.flac);
await probe('high', stream?.high);

// 5. Legacy Tiny endpoint (known to be protected, kept for diagnostics).
const tiny = await fetch(`${BASE}/api/tiny/track/stream?id=${encodeURIComponent(track.id)}&quality=high`, {
  headers,
  redirect: 'manual',
  signal: AbortSignal.timeout(15000),
});
console.log(`TINY STREAM: HTTP ${tiny.status}${tiny.status === 418 ? ' (anti-bot)' : ''}`);
