#!/usr/bin/env node
/**
 * Long-run stability soak for the WiiM bridge (STATUS phase 7 / 1.0 gate).
 *
 * Plays an infinite lossless radio stream through the bridge to the WiiM
 * renderer, polls playback state + bridge health + backend RSS every
 * minute, and fails loudly if the transport drops. Lowers the volume for
 * the duration and restores it afterwards; always stops playback at the end.
 *
 * Usage:
 *   node scripts/stability-soak.mjs [--minutes=120] [--station=radio-paradise-main]
 *                                   [--base-url=http://127.0.0.1:8899]
 *                                   [--volume=20] [--out=.cache/soak]
 *
 * The bridge must be running (and reachable without TLS redirect, i.e. the
 * HTTP port). Progress is appended to <out>/progress.log; the final verdict
 * lands in <out>/result.json. Exit code 0 = soak passed.
 */
import { execFileSync } from 'node:child_process';
import { mkdir, appendFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
);
const BASE = (args['base-url'] ?? 'http://127.0.0.1:8899').replace(/\/$/, '');
const MINUTES = Math.max(1, Number(args.minutes ?? 120));
const STATION = args.station ?? 'radio-paradise-main';
const SOAK_VOLUME = Number(args.volume ?? 20);
const OUT = args.out ?? path.join('.cache', 'soak');
const POLL_MS = 60_000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let logLines = [];
async function log(msg) {
  const line = `${new Date().toISOString()} ${msg}`;
  logLines.push(line);
  console.log(line);
  await appendFile(path.join(OUT, 'progress.log'), `${line}\n`).catch(() => {});
}

let token = '';
async function api(pathname, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (method !== 'GET') headers['x-csrf-token'] = token;
  const res = await fetch(`${BASE}${pathname}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(`${method} ${pathname} -> ${res.status} ${text.slice(0, 160)}`);
  return data;
}

function backendRssKb() {
  try {
    const pid = execFileSync('pgrep', ['-f', 'src/main.mjs'], { encoding: 'utf8' }).trim().split('\n')[0];
    if (!pid) return null;
    const out = execFileSync('ps', ['-o', 'rss=', '-p', pid], { encoding: 'utf8' }).trim();
    return Number(out) || null;
  } catch {
    return null;
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const startedAt = new Date().toISOString();
  const result = {
    startedAt, station: STATION, minutes: MINUTES,
    polls: 0, failures: [], minPos: null, maxPos: null, rssStartKb: null, rssEndKb: null, passed: false,
  };

  token = (await api('/api/csrf-token')).token;
  const before = (await api('/api/playback/state')).state;
  const originalVolume = Number(before.volume ?? SOAK_VOLUME);
  result.originalVolume = originalVolume;
  result.device = before.device?.name ?? null;
  await log(`start: device=${result.device} volume=${originalVolume} -> soak ${SOAK_VOLUME}, station=${STATION}, ${MINUTES} min`);

  let stopped = false;
  const finish = async (passed, note) => {
    if (stopped) return;
    stopped = true;
    try { await api('/api/playback/stop', { method: 'POST', body: {} }); } catch {}
    try { await api('/api/playback/volume', { method: 'POST', body: { volume: originalVolume } }); } catch {}
    result.passed = passed;
    result.finishedAt = new Date().toISOString();
    result.rssEndKb = backendRssKb();
    result.rssGrowthKb = result.rssStartKb && result.rssEndKb ? result.rssEndKb - result.rssStartKb : null;
    result.note = note;
    await writeFile(path.join(OUT, 'result.json'), JSON.stringify(result, null, 2));
    await log(`FINISH passed=${passed} note=${note} polls=${result.polls} failures=${result.failures.length}`);
  };
  finishRefGlobal = finish;

  try {
    await api('/api/playback/volume', { method: 'POST', body: { volume: SOAK_VOLUME } });
    // Station title is only a label for the player UI; the server resolves the stream.
    await api('/api/playback/radio', { method: 'POST', body: { provider: 'lossless', id: STATION, title: STATION } });
    await log('playback started');
    await sleep(10_000);
    result.rssStartKb = backendRssKb();

    let consecutiveBad = 0;
    const deadline = Date.now() + MINUTES * 60_000;
    let lastPos = -1;
    while (Date.now() < deadline) {
      await sleep(POLL_MS);
      result.polls++;
      let problems = [];
      try {
        const health = await fetch(`${BASE}/healthz`);
        if (!health.ok) problems.push(`healthz ${health.status}`);
      } catch (e) {
        problems.push(`healthz unreachable: ${e.message}`);
      }
      let state = null;
      try {
        state = (await api('/api/playback/state')).state;
        const transport = state?.transport?.state ?? 'UNKNOWN';
        const pos = Number(state?.positionSec ?? -1);
        if (transport !== 'PLAYING') problems.push(`transport=${transport}`);
        if (pos >= 0) {
          if (pos < lastPos && lastPos >= 0) problems.push(`position went backwards ${lastPos} -> ${pos}`);
          lastPos = pos;
          result.minPos = result.minPos === null ? pos : Math.min(result.minPos, pos);
          result.maxPos = result.maxPos === null ? pos : Math.max(result.maxPos, pos);
        }
        if (!state?.device?.online) problems.push('device offline');
      } catch (e) {
        problems.push(`state fetch failed: ${e.message}`);
      }
      const rss = backendRssKb();
      if (problems.length) {
        consecutiveBad++;
        result.failures.push({ at: new Date().toISOString(), poll: result.polls, problems });
        await log(`poll ${result.polls}: PROBLEMS ${problems.join('; ')} (consecutive=${consecutiveBad}) rss=${rss}KB`);
        if (consecutiveBad >= 3) {
          await finish(false, `transport unhealthy for 3 consecutive polls at poll ${result.polls}`);
          process.exit(1);
        }
      } else {
        consecutiveBad = 0;
        await log(`poll ${result.polls}: PLAYING pos=${lastPos}s rss=${rss}KB elapsed=${Math.round((Date.now() - new Date(startedAt).getTime()) / 60000)}min`);
      }
    }
    await finish(true, `completed ${MINUTES} min soak, polls=${result.polls}`);
    process.exit(0);
  } catch (e) {
    await log(`ERROR ${e.stack || e.message}`);
    await finish(false, `exception: ${e.message}`);
    process.exit(1);
  }
}

/** @type {any} */
let finishRefGlobal = null;
process.on('SIGINT', async () => {
  await log('SIGINT received, stopping soak');
  try { await finishRefGlobal?.(false, 'interrupted by SIGINT'); } catch {}
  process.exit(130);
});

main().catch(async (e) => {
  await log(`FATAL ${e.stack || e?.message}`);
  process.exit(1);
});
