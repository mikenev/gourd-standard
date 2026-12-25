#!/usr/bin/env node
// Browser checks for Gourd Standard (M1 + M2).
//   npm run build && node tools/e2e.mjs
// Serves dist/ at / and under /gourd-standard/, then plays with ?seed=123
// by mouse, keyboard only and touch emulation.
// The shipped snapshot no longer reveals cheat status, so expected queues come from
// the game's own generator, loaded from source through Vite's SSR loader.
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { createServer as createViteServer } from 'vite';

const dist = resolve(new URL('../dist', import.meta.url).pathname);
const chrome = process.env.CHROME ?? '/usr/bin/google-chrome';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const gen = await vite.ssrLoadModule('/src/logic/generate.ts');
const dayLogic = await vite.ssrLoadModule('/src/logic/day.ts');
await vite.close();
const queueOf = (seed, day) => gen.generateDay(seed, day);
const wantStamp = (seed, day, index) => {
  const e = queueOf(seed, day)[index];
  return dayLogic.correctStamp(e, day === 5 ? gen.amendmentForSeed(seed) : null);
};

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/gourd-standard/')) p = p.slice('/gourd-standard'.length);
  if (p.endsWith('/')) p += 'index.html';
  const f = join(dist, p);
  if (!existsSync(f) || !statSync(f).isFile()) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const ROOT = `http://127.0.0.1:${port}/`;
const SUB = `http://127.0.0.1:${port}/gourd-standard/`;

let checks = 0;
let failures = 0;
function check(name, ok, detail = '') {
  checks++;
  if (!ok) failures++;
  console.log((ok ? 'OK   ' : 'FAIL ') + name + (detail ? '  ' + detail : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });

async function open(url, { touch = false, width = 1280, height = 800 } = {}) {
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => errors.push('requestfailed ' + r.url()));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
  await page.setViewport({ width, height, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gourd && window.__gourd.snapshot().phase === 'ready');
  return { page, errors };
}

const snap = (page) => page.evaluate(() => window.__gourd.snapshot());

async function waitReady(page) {
  await page.waitForFunction(() => {
    const s = window.__gourd.snapshot();
    return s.phase === 'ready' || s.phase === 'done';
  }, { timeout: 10000 });
}

async function center(page, sel) {
  return page.$eval(sel, (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
}

const SEL = { knock: '#knock', scale: '#scale', magnify: '#magnify', swab: '#swab', flip: '#flip', close: '#closeLens', approve: '#approve', reject: '#reject', rules: '#rules', pause: '#pause', again: '#again', cont: '#shopList .cont' };
const KEY = { knock: '1', scale: '2', magnify: '3', swab: '4', flip: 'f', close: '3', approve: 'a', reject: 'r', rules: 'h', pause: 'p' };

function inputs(mode) {
  const click = async (page, sel) => {
    const c = await center(page, sel);
    if (mode === 'touch') await page.touchscreen.tap(c.x, c.y);
    else await page.mouse.click(c.x, c.y);
  };
  return {
    act: async (page, name) => {
      if (mode === 'keyboard' && KEY[name]) await page.keyboard.press(KEY[name]);
      else await click(page, SEL[name]);
    },
  };
}

/** Use the tool that reveals this entry's cheat (or knock for honest), then stamp correctly. */
async function inspectAndStamp(page, input, seed, wrong = false) {
  const s = await snap(page);
  const e = queueOf(seed, s.day)[s.index];
  const tool = e.cheat === 'rocks' ? 'scale' : e.cheat === 'glued' ? 'magnify' : e.cheat === 'painted' ? 'swab' : 'knock';
  await input.act(page, tool);
  await waitReady(page);
  if (tool === 'magnify') {
    if (e.glueSide === 'back') {
      await input.act(page, 'flip');
      await waitReady(page);
    }
    await input.act(page, 'close');
    await sleep(50);
  }
  let want = wantStamp(seed, s.day, s.index);
  if (wrong) want = want === 'approve' ? 'reject' : 'approve';
  const before = (await snap(page)).results.length;
  await input.act(page, want);
  await input.act(page, want === 'approve' ? 'reject' : 'approve'); // rapid double input
  await page.waitForFunction((n) => {
    const s = window.__gourd.snapshot();
    return s.results.length > n || s.phase === 'done';
  }, { timeout: 5000 }, before);
  return { tool, want };
}

async function playDay(page, input, seed, opts = {}) {
  for (let guard = 0; guard < 20; guard++) {
    await waitReady(page);
    const s = await snap(page);
    if (s.phase === 'done') return s;
    await inspectAndStamp(page, input, seed, opts.wrong);
  }
  throw new Error('day did not end');
}

async function playRun(mode, base, viewport, seed = 123) {
  const { page, errors } = await open(base + '?seed=' + seed, viewport);
  const input = inputs(mode);
  const days = [];
  const growers = [];
  for (let day = 1; day <= 5; day++) {
    const st = await snap(page);
    if (st.day !== day) break;
    growers.push(st.current.grower + ':' + st.current.vegetable + ':' + st.current.declaredWeight);
    const end = await playDay(page, input, seed);
    days.push({ day, summary: end.summary, results: end.results.length, coins: end.coins, amendment: end.amendment });
    await sleep(100);
    if (day < 5) {
      if (mode === 'keyboard') await page.keyboard.press('Enter');
      else await input.act(page, 'cont');
      await page.waitForFunction((d) => window.__gourd.snapshot().day === d && window.__gourd.snapshot().phase !== 'done', { timeout: 5000 }, day + 1);
    }
  }
  await sleep(100);
  const end = await snap(page);
  return { page, errors, days, end, growers };
}

try {
  // ---- Full 5-day runs by mouse, keyboard and touch. ----
  const runs = {};
  for (const [mode, vp] of [['mouse', {}], ['keyboard', {}], ['touch', { touch: true, width: 390, height: 844 }]]) {
    const r = await playRun(mode, ROOT, vp);
    runs[mode] = r;
    const counts = r.days.map((d) => d.results);
    const allCorrect = r.days.every((d) => d.summary.correct === d.results && d.summary.wrong === 0);
    check(`${mode}: 5 days played, entries per day 6,7,8,8,9`, JSON.stringify(counts) === JSON.stringify([6, 7, 8, 8, 9]), JSON.stringify(counts));
    check(`${mode}: every entry scored correctly using its own tool (incl. day 5 amendment)`, r.days.length === 5 && allCorrect, JSON.stringify(r.days.map((d) => d.summary.correct)));
    check(`${mode}: coins 20 + 38 x 10 - rent 250 = 150`, r.end.runCoins === 150, 'coins ' + r.end.coins);
    check(`${mode}: final results shown after day 5`, r.end.phase === 'done' && r.end.day === 5 && await r.page.$eval('#results', (el) => el.classList.contains('on')));
    check(`${mode}: final button says Inspect again`, (await r.page.$eval('#again', (el) => el.textContent)).includes('Inspect again'));
    check(`${mode}: day 5 amendment matches the seed`, r.days[4]?.amendment === gen.amendmentForSeed(123), String(r.days[4]?.amendment));
    check(`${mode}: no console errors`, r.errors.length === 0, r.errors.join(' | '));
  }
  const firstSig = JSON.stringify(runs.mouse.growers);
  check('keyboard: same seed gives the same run as mouse', JSON.stringify(runs.keyboard.growers) === firstSig);
  check('touch: same seed gives the same run as mouse', JSON.stringify(runs.touch.growers) === firstSig);
  check('first entries match the generator', runs.mouse.growers.every((g, i) => {
    const e = queueOf(123, i + 1)[0];
    return g === e.grower.name + ':' + e.vegetable + ':' + e.declaredWeight;
  }), JSON.stringify(runs.mouse.growers));

  // Restart with Enter after day 5 gives the same run again.
  const m = runs.mouse;
  await m.page.keyboard.press('r');
  await sleep(300);
  check('R on the final results does not restart', (await snap(m.page)).phase === 'done' && (await snap(m.page)).day === 5);
  await m.page.keyboard.press('Enter');
  await page_wait_restart(m.page);
  const again = await snap(m.page);
  check('Enter on final results restarts at day 1 with 20 coins', again.day === 1 && again.coins === 20 && again.results.length === 0 && !again.finished);
  check('restart keeps the same first entry for the same seed', again.current.grower + ':' + again.current.vegetable + ':' + again.current.declaredWeight === runs.mouse.growers[0]);
  await m.page.close();
  await runs.keyboard.page.close();
  await runs.touch.page.close();

  // ---- Snapshot does not reveal cheat status. ----
  const pv = await open(ROOT + '?seed=123');
  const pvSnap = await snap(pv.page);
  const keys = JSON.stringify(pvSnap);
  check('snapshot ships no queue or cheat status', !('queue' in pvSnap) && !/cheat"?\s*:\s*"(pumped|rocks|glued|painted)/.test(keys) && !keys.includes('glueSide'), Object.keys(pvSnap).join(','));

  // ---- Rulebook: H and button; clock keeps running; pause stops it. ----
  await pv.page.keyboard.press('h');
  await sleep(100);
  let s = await snap(pv.page);
  const c0 = s.clock;
  check('H opens the rulebook', s.bookOpen && await pv.page.$eval('#rulebook', (el) => el.classList.contains('on')));
  await sleep(700);
  s = await snap(pv.page);
  check('rulebook open: the clock keeps running', s.bookOpen && s.clock < c0 - 0.4, `${c0.toFixed(2)} -> ${s.clock.toFixed(2)}`);
  await pv.page.keyboard.press('a');
  await sleep(100);
  check('stamps are ignored while the rulebook is open', (await snap(pv.page)).phase === 'ready');
  await pv.page.keyboard.press('h');
  await sleep(100);
  check('H closes the rulebook', !(await snap(pv.page)).bookOpen);
  await pv.page.click('#rules');
  await sleep(100);
  check('BOOK button opens the rulebook', (await snap(pv.page)).bookOpen);
  await pv.page.click('#closeBook');
  await sleep(100);
  check('Close button closes the rulebook', !(await snap(pv.page)).bookOpen);
  await pv.page.keyboard.press('p');
  const c1 = (await snap(pv.page)).clock;
  await sleep(600);
  s = await snap(pv.page);
  check('P pauses and freezes the clock', s.paused && Math.abs(s.clock - c1) < 1e-6);
  await pv.page.keyboard.press('Escape');
  await sleep(200);
  check('Esc resumes', !(await snap(pv.page)).paused);
  await pv.page.evaluate(() => window.dispatchEvent(new Event('blur')));
  check('tab blur pauses', (await snap(pv.page)).paused);
  await pv.page.close();

  // ---- Each tool by key, and lens flip/close. ----
  const tl = await open(ROOT + '?seed=123');
  const kb = inputs('keyboard');
  for (const [key, tool, field] of [['1', 'knock', 'knock'], ['2', 'scale', 'scale'], ['4', 'swab', 'swab']]) {
    await tl.page.keyboard.press(key);
    await sleep(80);
    const busy = (await snap(tl.page)).phase;
    await tl.page.keyboard.press('a'); // ignored during tool animation
    await waitReady(tl.page);
    const st = await snap(tl.page);
    check(`key ${key} uses ${tool}; approve during the animation is ignored`, busy === tool && st.used[field] && st.results.length === 0, busy);
  }
  await tl.page.keyboard.press('3');
  await sleep(80);
  const magPhase = (await snap(tl.page)).phase;
  await waitReady(tl.page);
  s = await snap(tl.page);
  check('key 3 opens the magnifier on the front', magPhase === 'magnify' && s.lensOpen && s.lensSide === 'front');
  check('lens shows FLIP and CLOSE buttons', await tl.page.$eval('#flip', (el) => getComputedStyle(el).visibility === 'visible'));
  await tl.page.keyboard.press('f');
  await sleep(80);
  const flipPhase = (await snap(tl.page)).phase;
  await waitReady(tl.page);
  s = await snap(tl.page);
  check('F flips to the back while the lens is open', flipPhase === 'flip' && s.lensSide === 'back' && s.lensOpen);
  await tl.page.click('#closeLens');
  await sleep(80);
  s = await snap(tl.page);
  check('CLOSE closes the lens instantly', !s.lensOpen && s.phase === 'ready');
  await tl.page.keyboard.press('f');
  await sleep(80);
  check('F does nothing while the lens is closed', (await snap(tl.page)).phase === 'ready');
  check('tools: no console errors', tl.errors.length === 0, tl.errors.join(' | '));
  void kb;
  await tl.page.close();

  // ---- Reload reproducibility and different seed. ----
  const r1 = await open(ROOT + '?seed=123');
  const s1 = JSON.stringify((await snap(r1.page)).current);
  await r1.page.reload();
  await r1.page.waitForFunction(() => window.__gourd && window.__gourd.snapshot().phase === 'ready');
  const s2 = JSON.stringify((await snap(r1.page)).current);
  check('same seed gives the same first entry across reloads', s1 === s2);
  await r1.page.close();

  const n = await open(ROOT);
  const ns = await snap(n.page);
  check('no seed starts a run with a random seed', ns.seedFromUrl === false && ns.entryCount === 6, 'seed ' + ns.seed);
  check('no seed: no console errors', n.errors.length === 0, n.errors.join(' | '));
  await n.page.close();

  // ---- Subfolder path, as on GitHub Pages under /gourd-standard/. ----
  const sub = await playRun('mouse', SUB, {});
  check('subfolder: full 5-day run plays and scores correctly', sub.days.length === 5 && sub.days.every((d) => d.summary.wrong === 0) && sub.end.runCoins === 150);
  check('subfolder: same seed gives the same run', JSON.stringify(sub.growers) === firstSig);
  const assets = await sub.page.evaluate(() => [...document.querySelectorAll('script[src],link[href]')].map((e) => e.getAttribute('src') || e.getAttribute('href')));
  check('subfolder: asset URLs are relative', assets.every((a) => a.startsWith('./') || a.startsWith('data:')), assets.join(' '));
  check('subfolder: no console errors', sub.errors.length === 0, sub.errors.join(' | '));
  await sub.page.close();

  // ---- Day 5 amendment: wrong answers on amended entries are scored wrong. ----
  const am = await open(ROOT + '?seed=123');
  const ai = inputs('mouse');
  for (let day = 1; day < 5; day++) {
    await playDay(am.page, ai, 123);
    await ai.act(am.page, 'cont');
    await am.page.waitForFunction((d) => window.__gourd.snapshot().day === d && window.__gourd.snapshot().phase !== 'done', { timeout: 5000 }, day + 1);
  }
  const amendment = gen.amendmentForSeed(123);
  const banner = await am.page.evaluate(() => window.__gourd.snapshot().amendment);
  check('day 5 exposes the amendment shown on the banner', banner === amendment, String(banner));
  await am.page.keyboard.press('h');
  await sleep(150);
  const struck = await am.page.$$eval('#bookList li.legal .nm', (els) => els.map((e) => getComputedStyle(e).textDecorationLine + ':' + e.textContent));
  check('day 5 rulebook strikes through the legal cheat', struck.length === 1 && struck[0].startsWith('line-through'), JSON.stringify(struck));
  await am.page.keyboard.press('h');
  let amendedChecked = 0;
  for (let guard = 0; guard < 12; guard++) {
    await waitReady(am.page);
    const st = await snap(am.page);
    if (st.phase === 'done') break;
    const e = queueOf(123, 5)[st.index];
    if (e.cheat === amendment && amendedChecked === 0) {
      amendedChecked++;
      const before = st.results.length;
      await ai.act(am.page, 'reject'); // wrong: amended cheat must be approved
      await am.page.waitForFunction((n) => window.__gourd.snapshot().results.length > n, { timeout: 5000 }, before);
      const after = await snap(am.page);
      check('day 5: rejecting an amended (legal) cheat is scored wrong', after.results[before].outcome === 'wrong', JSON.stringify(after.results[before]));
    } else {
      await inspectAndStamp(am.page, ai, 123);
    }
  }
  check('day 5: an amended entry was present and tested', amendedChecked === 1);
  check('amendment: no console errors', am.errors.length === 0, am.errors.join(' | '));
  await am.page.close();

  // ---- Buttons are at least 48x48 CSS px and do not overlap on phones and short landscape. ----
  for (const [w, h] of [[320, 568], [390, 844], [640, 360], [844, 390], [1280, 800]]) {
    const ph = await open(ROOT + '?seed=123', { touch: true, width: w, height: h });
    const rects = await ph.page.$$eval('#knock,#scale,#magnify,#swab,#approve,#reject,#pause,#rules', (els) => els.map((e) => {
      const r = e.getBoundingClientRect();
      return { id: e.id, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
    }));
    const small = rects.filter((q) => q.w < 47.5 || q.h < 47.5).map((q) => q.id);
    const overlaps = [];
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) overlaps.push(a.id + '/' + b.id);
    }
    const stage = await ph.page.$eval('#stage', (el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; });
    const clipped = rects.filter((q) => q.l < stage.l - 0.5 || q.r > stage.r + 0.5 || q.t < stage.t - 0.5 || q.b > stage.b + 0.5).map((q) => q.id);
    check(`buttons >= 48x48 CSS px, no overlap, not clipped at ${w}x${h}`, small.length === 0 && overlaps.length === 0 && clipped.length === 0,
      JSON.stringify({ small, overlaps, clipped, sizes: rects.map((q) => [q.id, Math.round(q.w), Math.round(q.h)]) }));
    await ph.page.close();
  }
} catch (e) {
  failures++;
  console.log('FAIL exception', e);
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);

async function page_wait_restart(page) {
  await page.waitForFunction(() => { const s = window.__gourd.snapshot(); return s.phase !== 'done' && s.day === 1; });
}
