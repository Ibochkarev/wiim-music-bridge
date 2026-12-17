#!/usr/bin/env node
/**
 * UI audit driver over the Chrome DevTools MCP server (chrome-devtools-mcp).
 *
 * Visits every route at desktop viewports (1440x990 and FullHD 1920x1080 by
 * default), takes screenshots, and checks each screen for:
 *   - horizontal document overflow and elements sticking out of the viewport;
 *   - clipped/truncated content (scrollWidth > clientWidth on hidden overflow);
 *   - interactive targets smaller than 24px;
 *   - broken images and unlabeled form inputs;
 *   - console errors.
 *
 * Usage:
 *   node scripts/ui-audit.mjs [--base-url=http://127.0.0.1:5173]
 *                             [--viewports=1440x990,1920x1080,390x844]
 *                             [--theme=dark|light] [--lang=en|ru]
 *                             [--routes=/,/music] [--out=.cache/ui-audit]
 *
 * Mobile widths (<600px) are emulated as touch devices; `--theme`/`--lang`
 * are applied via an init script (localStorage `wmb.theme` / `wmb.locale`)
 * plus color-scheme emulation, so light-theme and EN passes are one flag away.
 *
 * Requires the backend + Vite dev server (or any static build) to be running.
 * Screenshots and report.json land in --out (gitignored `.cache/`).
 */
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
);
const BASE = (args['base-url'] ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const VIEWPORTS = (args.viewports ?? '1440x990,1920x1080,390x844')
  .split(',')
  .map((s) => s.split('x').map(Number));
const THEME = args.theme ?? 'dark';
const LANG = args.lang ?? null;
const INIT_SCRIPT = [
  `localStorage.setItem('wmb.theme', ${JSON.stringify(THEME)});`,
  ...(LANG ? [`localStorage.setItem('wmb.locale', ${JSON.stringify(LANG)});`] : []),
].join(' ');
const ALL_ROUTES = [
  '/', '/music', '/zvuk', '/search', '/queue', '/devices', '/monitoring', '/settings',
  '/now-playing', '/promodj', '/radiorecord', '/lossless', '/podcasts',
];
const ROUTES = args.routes ? args.routes.split(',') : ALL_ROUTES;
const OUT = args.out ?? path.join('.cache', 'ui-audit');

const AUDIT_FN = `() => {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const label = (el) => (el.className && typeof el.className === 'string'
    ? el.tagName.toLowerCase() + '.' + el.className.trim().split(/\\s+/).join('.')
    : el.tagName.toLowerCase());
  const text = (el) => (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 60);

  const outRight = [];
  const clipped = [];
  const smallTargets = [];
  let smallTargets44 = 0;
  const brokenImgs = [];
  const unlabeled = [];
  const inHScroller = (el) => {
    let a = el.parentElement;
    while (a) {
      const cs = getComputedStyle(a);
      if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && a.scrollWidth > a.clientWidth + 2) return true;
      a = a.parentElement;
    }
    return false;
  };
  const deliberateEllipsis = (el) => {
    const cs = getComputedStyle(el);
    return cs.textOverflow === 'ellipsis' && cs.whiteSpace === 'nowrap';
  };
  for (const el of document.querySelectorAll('*')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const pos0 = getComputedStyle(el).position;
    // Cards inside a horizontal scroller legitimately extend past the viewport;
    // absolutely-positioned decor (player ambient bleed) does too, by design.
    if (r.right > vw + 1 && r.width < vw * 2 && !inHScroller(el) && pos0 !== 'absolute' && pos0 !== 'fixed') {
      outRight.push({ el: label(el), text: text(el), right: Math.round(r.right), overflow: Math.round(r.right - vw) });
    }
    const cs = getComputedStyle(el);
    const srOnly = el.classList && (el.classList.contains('visually-hidden') || el.classList.contains('sr-only'));
    // Absolutely-positioned decor (e.g. the player's ambient bleed layer)
    // inflates scrollWidth on purpose; only in-flow text overflow counts.
    const inFlowOverflow = [...el.querySelectorAll('*')].some((d) => {
      const pos = getComputedStyle(d).position;
      if (pos === 'absolute' || pos === 'fixed') return false;
      if (inHScroller(d)) return false; // scrollable row content extends on purpose
      if (deliberateEllipsis(d)) return false; // single-line row subtitles truncate on purpose
      const dr = d.getBoundingClientRect();
      return dr.right > r.right + 2 && (d.innerText || '').trim() && d.children.length === 0;
    });
    const selfTextClipped = el.children.length === 0 && el.scrollWidth > el.clientWidth + 2 && (el.innerText || '').trim() && !deliberateEllipsis(el);
    if (!srOnly && !deliberateEllipsis(el) && (inFlowOverflow || selfTextClipped) && el.clientWidth > 0
        && (cs.overflowX === 'hidden' || cs.overflowX === 'clip')
        && (el.innerText || '').trim()) {
      clipped.push({ el: label(el), text: text(el), scrollW: el.scrollWidth, clientW: el.clientWidth });
    }
    const nativeCtl = el.tagName === 'INPUT' && ['checkbox', 'radio'].includes(el.getAttribute('type') || '');
    const isSkipLink = el.classList && el.classList.contains('skip'); // keyboard-only, offscreen by design
    if (!isSkipLink && ((/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && !nativeCtl) || el.getAttribute('role') === 'button')) {
      if (r.width > 0 && (r.width < 44 || r.height < 44)) smallTargets44++;
      if (r.width > 0 && (r.width < 24 || r.height < 24)) {
        smallTargets.push({ el: label(el), text: text(el), w: Math.round(r.width), h: Math.round(r.height) });
      }
    }
    if (el.tagName === 'IMG' && el.complete && el.naturalWidth === 0 && el.getAttribute('src')) {
      brokenImgs.push({ src: (el.getAttribute('src') || '').slice(0, 100), el: label(el) });
    }
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
      const id = el.id;
      const labeled = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')
        || (id && document.querySelector('label[for="' + id + '"]'))
        || el.closest('label');
      if (!labeled) unlabeled.push({ el: label(el), type: el.getAttribute('type') || el.tagName.toLowerCase(), placeholder: (el.getAttribute('placeholder') || '').slice(0, 40) });
    }
  }
  const dedupe = (arr) => [...new Map(arr.map((x) => [JSON.stringify(x), x])).values()];
  return {
    viewport: { w: vw, h: vh },
    docScrollW: document.documentElement.scrollWidth,
    docOverflowX: document.documentElement.scrollWidth > vw + 1,
    viewportOverflowX: document.body ? document.body.scrollWidth > vw + 1 : false,
    outRight: dedupe(outRight).slice(0, 12),
    clipped: dedupe(clipped).slice(0, 12),
    smallTargets: dedupe(smallTargets).slice(0, 12),
    smallTargets44,
    brokenImgs: dedupe(brokenImgs).slice(0, 8),
    unlabeled: dedupe(unlabeled).slice(0, 8),
  };
}`;

// --- MCP stdio client -------------------------------------------------------
const proc = spawn('npx', ['-y', 'chrome-devtools-mcp@latest', '--headless', '--isolated', '--no-performance-crux'], {
  stdio: ['pipe', 'pipe', 'inherit'],
});
let buf = '';
const pending = new Map();
proc.stdout.on('data', (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    try {
      const msg = JSON.parse(line);
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    } catch { /* ignore non-JSON lines */ }
  }
});
let nextId = 1;
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, (msg) => (msg.error ? reject(new Error(`${method}: ${JSON.stringify(msg.error)}`)) : resolve(msg.result)));
  proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
});
const tool = async (name, args2 = {}) => {
  const res = await call('tools/call', { name, arguments: args2 });
  if (res?.isError) throw new Error(`${name} failed: ${JSON.stringify(res.content)}`);
  return res;
};
const toolText = async (name, args2) => {
  const res = await tool(name, args2);
  return (res.content ?? []).map((c) => c.text ?? '').join('\n');
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Parse evaluate_script text result "<result>...</result>" style output.
function parseEval(textOut) {
  const fenced = textOut.match(/```json\n([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : textOut;
  try { return JSON.parse(raw); } catch { return { raw: raw.slice(0, 500) }; }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await call('initialize', {
    protocolVersion: '2024-11-05', capabilities: {},
    clientInfo: { name: 'wiim-ui-audit', version: '0.1.0' },
  });
  proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }) + '\n');

  await tool('new_page', { url: `${BASE}/` });
  const pagesText = await toolText('list_pages', {});
  // Format is e.g. "2: WiiM Music Bridge (http://…) [selected]".
  const pageId = Number((pagesText.match(/(\d+)\s*:.*\[selected\]/) ?? [])[1] ?? 0) || 0;
  if (process.env.UI_AUDIT_DEBUG) console.log('PAGES:\n', pagesText, '\npageId=', pageId);

  const report = { base: BASE, theme: THEME, lang: LANG, generatedAt: new Date().toISOString(), screens: [] };

  for (const [w, h] of VIEWPORTS) {
    // Emulate (not resize) so narrow widths actually apply in headless Chrome,
    // and so the color scheme matches the requested theme pass.
    const vp = w < 600 ? `${w}x${h}x2,mobile,touch` : `${w}x${h}x1`;
    await tool('emulate', { pageId, viewport: vp, colorScheme: THEME === 'light' ? 'light' : 'dark' });
    for (const route of ROUTES) {
      const tag = `${w}x${h}-${THEME}${route === '/' ? '-home' : route.replaceAll('/', '-')}`;
      await tool('navigate_page', { pageId, type: 'url', url: `${BASE}${route}`, initScript: INIT_SCRIPT });
      // Poll until the route actually renders: lazy chunks + data fetches in
      // headless Chrome can lag a fixed sleep, and module requests stranded
      // by connection limits leave an empty page (a reload recovers it).
      let rendered = false;
      for (let attempt = 0; attempt < 6 && !rendered; attempt++) {
        await sleep(2000);
        try {
          const len = await toolText('evaluate_script', {
            pageId,
            function: "() => document.querySelector('.page')?.innerText?.trim().length || 0",
          });
          rendered = Number(len.match(/\d+/)?.[0] ?? 0) > 40;
        } catch { /* context destroyed by a redirect; keep polling */ }
        if (!rendered && attempt === 2) {
          await tool('navigate_page', { pageId, type: 'reload' }).catch(() => {});
        }
      }
      await sleep(800); // let the page transition finish before screenshot
      let audit;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          audit = parseEval(await toolText('evaluate_script', { pageId, function: AUDIT_FN }));
          break;
        } catch (e) {
          if (attempt === 2) throw e;
          await sleep(1500); // SPA redirect/reload destroyed the context; retry.
        }
      }
      const shot = await tool('take_screenshot', { pageId, format: 'png' });
      const img = (shot.content ?? []).find((c) => c.type === 'image');
      if (img?.data) await writeFile(path.join(OUT, `${tag}.png`), Buffer.from(img.data, 'base64'));
      const consoleText = await toolText('list_console_messages', { pageId, types: ['error'] });
      const errors = consoleText.split('\n').filter((l) => /level=error|error/i.test(l) && !/no console|0 messages|none/i.test(l)).slice(0, 5);
      const issues = [
        ...(audit.docOverflowX ? [`doc overflowX scrollW=${audit.docScrollW} > ${w}`] : []),
        ...(audit.outRight?.length ? [`outRight:${audit.outRight.length}`] : []),
        ...(audit.clipped?.length ? [`clipped:${audit.clipped.length}`] : []),
        ...(audit.smallTargets?.length ? [`smallTargets:${audit.smallTargets.length}`] : []),
        ...(w < 600 && audit.smallTargets44 ? [`targets<44px:${audit.smallTargets44}`] : []),
        ...(audit.brokenImgs?.length ? [`brokenImgs:${audit.brokenImgs.length}`] : []),
        ...(audit.unlabeled?.length ? [`unlabeled:${audit.unlabeled.length}`] : []),
        ...(errors.length ? [`consoleErrors:${errors.length}`] : []),
      ];
      console.log(`${tag.padEnd(28)} ${issues.length ? 'ISSUES ' + issues.join(' ') : 'clean'}`);
      report.screens.push({ viewport: `${w}x${h}`, route, audit, consoleErrors: errors });
    }
  }
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\nReport: ${path.join(OUT, 'report.json')}`);
  proc.kill();
  const bad = report.screens.filter((s) => s.audit.docOverflowX || s.audit.outRight?.length);
  process.exit(bad.length ? 1 : 0);
}

main().catch((e) => { console.error(e); proc.kill(); process.exit(2); });
