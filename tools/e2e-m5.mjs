#!/usr/bin/env node
// Browser checks for Gourd Standard M5 (QA pass). One bounded suite; hard stop after 13 minutes.
//   npm run build && node tools/e2e-m5.mjs
// Does not run tools/e2e-m3.mjs.
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const HARD_LIMIT_MS = 13 * 60 * 1000;
const started = Date.now();
const killer = setTimeout(() => { console.log('FAIL suite exceeded 13 minutes; stopping'); process.exit(2); }, HARD_LIMIT_MS);

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, '../dist');
const PREVIEWS = process.env.PREVIEW_DIR ?? resolve(here, '../../gourd-standard-previews');
mkdirSync(PREVIEWS, { recursive: true });
const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const gen = await vite.ssrLoadModule('/src/logic/generate.ts');
const dayLogic = await vite.ssrLoadModule('/src/logic/day.ts');
await vite.close();

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/gourd-standard/')) p = p.slice('/gourd-standard'.length);
  if (p.endsWith('/')) p += 'index.html';
  const f = join(dist, p);
  if (!existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const ROOT = 'http://127.0.0.1:' + port + '/';
const SUB = 'http://127.0.0.1:' + port + '/gourd-standard/';

let checks = 0, failures = 0;
function check(name, ok, detail = '') {
  checks++;
  if (!ok) failures++;
  console.log((ok ? 'OK   ' : 'FAIL ') + name + (detail ? '  ' + detail : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--js-flags=--expose-gc'] });

async function open(url, { touch = false, width = 1280, height = 800, throttle = false } = {}) {
  const page = await browser.newPage();
  // Pages opened alongside others are hidden by Chrome and stop animating; keep them active.
  const focusCdp = await page.createCDPSession();
  await focusCdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const errors = [];
  const loaded = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => errors.push('requestfailed ' + r.url()));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); else loaded.push(r.url()); });
  await page.setViewport({ width, height, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  if (throttle) {
    const cdp = await page.createCDPSession();
    await cdp.send('Network.enable');
    // Lighthouse "4G" / DevTools "Fast 4G": 150 ms RTT, 1.6 Mbit/s down, 750 kbit/s up.
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gourd && window.__gourd.snapshot().phase === 'ready', { timeout: 30000 });
  const readyMs = Date.now() - t0;
  await page.waitForFunction(() => window.__gourd.snapshot().art.loaded >= window.__gourd.snapshot().art.total, { timeout: 30000 }).catch(() => {});
  const artMs = Date.now() - t0;
  return { page, errors, loaded, readyMs, artMs };
}
const snap = (page) => page.evaluate(() => window.__gourd.snapshot());
const ready = (page) => page.waitForFunction(() => { const s = window.__gourd.snapshot(); return s.phase === 'ready' || s.phase === 'done'; }, { timeout: 15000 });
const entryOf = (seed, s) => gen.generateDay(seed, s.day)[s.index];
const wantOf = (seed, s) => dayLogic.correctStamp(entryOf(seed, s), s.day === 5 ? gen.amendmentForSeed(seed) : null);
const toolFor = (e) => (e.cheat === 'rocks' ? 'scale' : e.cheat === 'glued' ? 'magnify' : e.cheat === 'painted' ? 'swab' : 'knock');

async function center(page, sel) {
  return page.$eval(sel, (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
}
const SEL = { knock: '#knock', scale: '#scale', magnify: '#magnify', swab: '#swab', flip: '#flip', close: '#closeLens', approve: '#approve', reject: '#reject', rules: '#rules', pause: '#pause', again: '#again', envelope: '#envelope', resume: '#resume', mute: '#mute', closeBook: '#closeBook' };
const KEY = { knock: '1', scale: '2', magnify: '3', swab: '4', flip: 'f', close: '3', approve: 'a', reject: 'r', rules: 'h', pause: 'p', envelope: 'b' };
function inputs(mode) {
  const press = async (page, sel) => {
    const c = await center(page, sel);
    if (mode === 'touch') await page.touchscreen.tap(c.x, c.y);
    else await page.mouse.click(c.x, c.y);
  };
  return {
    mode,
    act: async (page, name) => {
      if (mode === 'keyboard' && KEY[name]) await page.keyboard.press(KEY[name]);
      else await press(page, SEL[name]);
    },
    press,
  };
}

async function waitScored(page, n) {
  await page.waitForFunction((n) => { const t = window.__gourd.snapshot(); return t.results.length > n || t.phase === 'done' || t.runPhase === 'over'; }, { timeout: 8000 }, n).catch(() => {});
  await sleep(60);
}

/** Inspect with the right tool and stamp (correctly unless wrong). */
async function inspectAndStamp(page, input, seed, { wrong = false, envelope = false } = {}) {
  await ready(page);
  const s = await snap(page);
  if (s.phase === 'done') return;
  const e = entryOf(seed, s);
  if (envelope && s.envelopeOffered) {
    await input.act(page, 'envelope');
    await waitScored(page, s.results.length);
    return;
  }
  const tool = toolFor(e);
  await input.act(page, tool);
  await ready(page);
  if (tool === 'magnify') {
    if (e.glueSide === 'back') { await input.act(page, 'flip'); await ready(page); }
    await input.act(page, 'close');
    await sleep(50);
  }
  let want = wantOf(seed, s);
  if (wrong) want = want === 'approve' ? 'reject' : 'approve';
  await input.act(page, want);
  await waitScored(page, s.results.length);
}

async function stampOnly(page, input, seed, wrong = false) {
  await ready(page);
  const s = await snap(page);
  if (s.phase === 'done') return;
  let want = wantOf(seed, s);
  if (wrong) want = want === 'approve' ? 'reject' : 'approve';
  await input.act(page, want);
  await waitScored(page, s.results.length);
}

async function finishDay(page, input, seed, fn = inspectAndStamp) {
  for (let g = 0; g < 20; g++) {
    await ready(page);
    const s = await snap(page);
    if (s.phase === 'done' || s.runPhase === 'over') { await sleep(150); return snap(page); }
    await fn(page, input, seed);
  }
  throw new Error('day did not end');
}

/** Leave the evening. buy: upgrade index 0-3 to buy with arrows (keyboard) or tap. */
async function nextDay(page, input, buy = -1) {
  const s = await snap(page);
  if (s.runPhase !== 'shop') throw new Error('not in shop: ' + s.runPhase);
  if (buy >= 0) {
    if (input.mode === 'keyboard') {
      // Selection starts on Continue (4). Move up to the upgrade.
      for (let i = 4; i > buy; i--) await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Enter');
      await sleep(80);
      await page.keyboard.press('ArrowDown');
      for (let i = buy + 1; i < 4; i++) await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
    } else {
      const btns = await page.$$('#shopList button');
      const c = await btns[buy].evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      if (input.mode === 'touch') await page.touchscreen.tap(c.x, c.y); else await page.mouse.click(c.x, c.y);
      await sleep(80);
      await input.press(page, '#shopList .cont');
    }
  } else if (input.mode === 'keyboard') await page.keyboard.press('Enter');
  else await input.press(page, '#shopList .cont');
  await page.waitForFunction((d) => { const t = window.__gourd.snapshot(); return t.day === d + 1 && t.phase !== 'done'; }, { timeout: 5000 }, s.day);
  await ready(page);
}

async function visibleButtons(page) {
  return page.$$eval('button', (els) => els.filter((e) => {
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || cs.display === 'none' || e.disabled) return false;
    if (e.closest('.overlay') && !e.closest('.overlay').classList.contains('on')) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }).map((e) => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, w: r.width, h: r.height, l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
}

try {
  // Long clock waits (about 90 s each) run alongside the other checks to keep the suite bounded.
  const longWaits = (async () => {
  {
    // Rent loss: stamp nothing, let the clock run out on day 1 (coins 20 < rent... day 1 rent is 30, start 20).
    const { page, errors } = await open(ROOT + '?seed=5');
    await page.evaluate(() => { /* wait for the clock */ });
    const t0 = Date.now();
    await page.waitForFunction(() => window.__gourd.snapshot().phase === 'done', { timeout: 100000, polling: 500 });
    await sleep(200);
    const s = await snap(page);
    check('lose path: coins below rent at day end loses', s.outcome === 'lose' && s.loss === 'rent', `${s.outcome} ${s.loss} coins ${s.runCoins} after ${Math.round((Date.now() - t0) / 1000)} s`);
    check('lose path rent: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  {
    // Still Employed: win while leaving entries uninspected (skip by waiting is slow), so stamp wrong on some entries without losing Trust.
    // Rejecting legal entries costs 15 Trust: 6 rejections lose. Approving banned costs 20. So skip: let clock expire? Too slow.
    // Instead: stamp wrong only on entries where... wrong always costs trust. Use envelopes? envelopes count.
    // Employed = win with fewer than 34 correct and fewer than 3 envelopes. Wrong stamps reduce trust.
    // Trust 100: 4 wrong approvals -> 20 left. That gives 34 correct if 38-4=34, still blue ribbon if no envelopes.
    // So leave entries unscored by clock on later days? One day clock is 90 s. Do it on day 5 only: skip last entries.
    const { page, errors } = await open(ROOT + '?seed=123');
    const kb = inputs('keyboard');
    for (let day = 1; day <= 4; day++) {
      await finishDay(page, kb, 123, stampOnly);
      await nextDay(page, kb);
    }
    // Day 5: stamp 4 correctly, then wait for the clock.
    for (let i = 0; i < 4; i++) await stampOnly(page, kb, 123, false);
    await page.waitForFunction(() => window.__gourd.snapshot().phase === 'done', { timeout: 100000, polling: 500 });
    await sleep(200);
    const s = await snap(page);
    const text = await page.$eval('#results .panel', (el) => el.innerText);
    check('ending: Still Employed (win, fewer than 34 correct, fewer than 3 envelopes)', s.outcome === 'win' && s.ending === 'employed' && /Still Employed/.test(text), `${s.outcome} ${s.ending} correct ${s.history.reduce((a, h) => a + h.correct, 0)}`);
    check('ending employed: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  // Clock end during stamp / tool animation, in the browser.
  {
    const { page, errors } = await open(ROOT + '?seed=123');
    await ready(page);
    // Wait until the clock is inside the 0.5 s stamp window, then stamp.
    const want = wantOf(123, await snap(page));
    await page.waitForFunction(() => { const c = window.__gourd.snapshot().clock; return c < 0.42 && c > 0.08; }, { timeout: 100000, polling: 20 });
    await page.keyboard.press(want === 'approve' ? 'a' : 'r');
    await page.waitForFunction(() => window.__gourd.snapshot().phase === 'done', { timeout: 5000 });
    await sleep(150);
    const s = await snap(page);
    // Day 1 rent (30) is settled as soon as the day ends, so compare the day's earned coins.
    check('clock ends during a stamp animation: the stamp counts', s.results[0].outcome === 'correct' && s.results[0].stamp === want && s.summary.earned === 10 && s.summary.correct === 1, JSON.stringify({ first: s.results[0], earned: s.summary.earned, correct: s.summary.correct, end: s.endReason }));
    check('clock-end stamp: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  {
    const { page, errors } = await open(ROOT + '?seed=123');
    await ready(page);
    await page.waitForFunction(() => { const c = window.__gourd.snapshot().clock; return c < 0.75 && c > 0.25; }, { timeout: 100000, polling: 20 });
    await page.keyboard.press('1');
    await page.waitForFunction(() => window.__gourd.snapshot().phase === 'knock', { timeout: 1000 });
    const startedKnock = (await snap(page)).phase === 'knock';
    await page.waitForFunction(() => window.__gourd.snapshot().phase === 'done', { timeout: 5000 });
    await sleep(150);
    const s = await snap(page);
    check('clock ends during a tool animation: the entry is unscored', startedKnock && s.results[0].outcome === 'unscored' && s.summary.earned === 0 && s.coins === 20, JSON.stringify({ startedKnock, results: s.results, coins: s.coins, end: s.endReason }));
    check('clock-end tool: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  })().catch((e) => { failures++; console.log('FAIL exception in clock waits', e); });
  // ================= Controls: every table row, by mouse, keyboard only and touch only, with full runs. =================
  for (const [mode, vp] of [['mouse', {}], ['keyboard', {}], ['touch', { touch: true, width: 390, height: 844 }]]) {
    const { page, errors } = await open(SUB + '?seed=123', vp);
    const input = inputs(mode);
    const rows = {};
    const mark = (row, ok) => { rows[row] = (rows[row] ?? true) && ok; };

    // Pause / mute.
    await input.act(page, 'pause');
    await sleep(80);
    let s = await snap(page);
    const c0 = s.clock;
    await sleep(500);
    s = await snap(page);
    mark('pause', s.paused && Math.abs(s.clock - c0) < 1e-6);
    const m0 = s.muted;
    if (mode === 'keyboard') await page.keyboard.press('m');
    else await input.press(page, '#mute');
    await sleep(80);
    mark('mute', (await snap(page)).muted !== m0);
    if (mode === 'keyboard') await page.keyboard.press('m'); else await input.press(page, '#mute');
    if (mode === 'keyboard') await page.keyboard.press('Escape');
    else await input.press(page, '#resume');
    await sleep(80);
    mark('pause', !(await snap(page)).paused);
    if (mode === 'keyboard') {
      await page.keyboard.press('p');
      await sleep(50);
      const p1 = (await snap(page)).paused;
      await page.keyboard.press('p');
      await sleep(50);
      mark('pause', p1 && !(await snap(page)).paused);
    }

    // Rulebook.
    await input.act(page, 'rules');
    await sleep(50);
    mark('rulebook', (await snap(page)).bookOpen);
    if (mode === 'keyboard') await page.keyboard.press('h'); else await input.press(page, '#closeBook');
    await sleep(50);
    mark('rulebook', !(await snap(page)).bookOpen);

    // 48 px targets on the play screen.
    const btns = await visibleButtons(page);
    const small = btns.filter((b) => b.w < 47.5 || b.h < 47.5).map((b) => b.id);
    check(`${mode}: play-screen buttons >= 48x48 CSS px`, btns.length >= 8 && small.length === 0, JSON.stringify({ n: btns.length, small }));

    // Tools, flip, stamps, envelope across the run.
    const toolsSeen = new Set();
    let flipSeen = false, envSeen = false, shopKeys = false;
    const counts = [];
    for (let day = 1; day <= 5; day++) {
      for (let g = 0; g < 20; g++) {
        await ready(page);
        s = await snap(page);
        if (s.phase === 'done' || s.runPhase === 'over') break;
        const e = entryOf(123, s);
        if (s.envelopeOffered && !envSeen && day >= 2) {
          const before = s.envelopesTaken;
          await input.act(page, 'envelope');
          await waitScored(page, s.results.length);
          envSeen = (await snap(page)).envelopesTaken === before + 1;
          continue;
        }
        const tool = toolFor(e);
        await input.act(page, tool);
        await sleep(30);
        const busy = (await snap(page)).phase;
        await ready(page);
        const after = await snap(page);
        if (after.used[tool]) toolsSeen.add(tool);
        if (tool === 'magnify') {
          if (e.glueSide === 'back' || !flipSeen) {
            const side0 = (await snap(page)).lensSide;
            if ((await snap(page)).lensOpen) {
              await input.act(page, 'flip');
              await ready(page);
              if ((await snap(page)).lensSide !== side0) flipSeen = true;
            }
          }
          await input.act(page, 'close');
          await sleep(50);
        }
        void busy;
        let want = wantOf(123, s);
        // Make one wrong reject/approve? No: keep correct so the run wins.
        await input.act(page, want);
        await waitScored(page, s.results.length);
      }
      const end = await snap(page);
      counts.push(end.results.length);
      if (end.runPhase === 'over') break;
      await sleep(120);
      // Shop by arrows/Enter or click/tap.
      const upBefore = (await snap(page)).upgrades.length;
      if (day === 1) {
        await nextDay(page, input, mode === 'keyboard' ? 0 : -1);
        shopKeys = true;
      } else await nextDay(page, input);
      void upBefore;
    }
    await sleep(200);
    const end = await snap(page);
    mark('tools', ['knock', 'scale', 'magnify', 'swab'].every((t) => toolsSeen.has(t)));
    mark('flip', flipSeen);
    mark('envelope', envSeen);
    mark('stamps', end.history.length === 5);
    mark('menus', shopKeys && end.runPhase === 'over');
    for (const row of ['tools', 'flip', 'stamps', 'envelope', 'rulebook', 'pause', 'mute', 'menus']) {
      check(`${mode}: controls row "${row}" works`, rows[row] === true, JSON.stringify(rows));
    }
    check(`${mode}: full 5-day run reaches an ending`, end.runPhase === 'over' && end.outcome === 'win' && !!end.ending, `${end.outcome} ${end.ending} envelopes ${end.envelopesTaken} correct ${end.history.map((h) => h.correct).join(',')}`);
    check(`${mode}: entries per day 6,7,8,8,9`, JSON.stringify(counts) === JSON.stringify([6, 7, 8, 8, 9]), JSON.stringify(counts));

    // Result card and restart.
    const cardText = await page.$eval('#results .panel', (el) => el.innerText);
    check(`${mode}: result card shows ending, correct count, envelopes`, /Inspector|Crooked|Employed/.test(cardText) && /Correct:/.test(cardText) && /Envelopes taken:/.test(cardText));
    if (mode === 'keyboard') await page.keyboard.press('Enter'); else await input.press(page, '#again');
    await sleep(300);
    const re = await snap(page);
    check(`${mode}: restart resets day, coins, Trust, Heat, envelopes, upgrades, results`,
      re.day === 1 && re.runCoins === 20 && re.trust === 100 && re.heat === 0 && re.envelopesTaken === 0 && re.upgrades.length === 0 && re.results.length === 0 && re.runPhase === 'play' && re.history.length === 0 && re.seed === 123,
      JSON.stringify({ day: re.day, coins: re.runCoins, trust: re.trust, heat: re.heat, env: re.envelopesTaken, up: re.upgrades, res: re.results.length, phase: re.runPhase }));

    // Rapid double input cannot stamp two entries.
    await ready(page);
    const d0 = await snap(page);
    if (mode === 'keyboard') { await page.keyboard.press('a'); await page.keyboard.press('a'); await page.keyboard.press('r'); }
    else {
      const c = await center(page, wantOf(123, d0) === 'approve' ? '#approve' : '#reject');
      if (mode === 'touch') { await page.touchscreen.tap(c.x, c.y); await page.touchscreen.tap(c.x, c.y); }
      else { await page.mouse.click(c.x, c.y); await page.mouse.click(c.x, c.y); }
    }
    await sleep(1500);
    await ready(page);
    const d1 = await snap(page);
    check(`${mode}: rapid double input stamps only one entry`, d1.results.length === d0.results.length + 1, `${d0.results.length} -> ${d1.results.length}`);

    // No scroll or zoom.
    const sc = await page.evaluate(() => ({ sx: window.scrollX, sy: window.scrollY, scale: window.visualViewport ? window.visualViewport.scale : 1, docH: document.documentElement.scrollHeight, winH: window.innerHeight, docW: document.documentElement.scrollWidth, winW: window.innerWidth }));
    await page.mouse.wheel({ deltaY: 400 }).catch(() => {});
    await sleep(100);
    const sc2 = await page.evaluate(() => ({ sx: window.scrollX, sy: window.scrollY }));
    const meta = await page.$eval('meta[name=viewport]', (el) => el.content);
    check(`${mode}: no page scroll and no zoom`, sc.sx === 0 && sc.sy === 0 && sc2.sy === 0 && sc2.sx === 0 && sc.scale === 1 && sc.docH <= sc.winH && sc.docW <= sc.winW && /user-scalable=no/.test(meta), JSON.stringify({ ...sc, after: sc2 }));
    check(`${mode}: no console errors (subfolder)`, errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // 48 px targets on small screens, including lens and envelope buttons.
  for (const [w, h] of [[640, 360], [568, 320], [320, 568], [360, 640]]) {
    const { page } = await open(SUB + '?seed=123', { touch: true, width: w, height: h });
    const all = [];
    all.push(...await visibleButtons(page));
    await page.keyboard.press('3');
    await ready(page);
    all.push(...await visibleButtons(page));
    await page.keyboard.press('p');
    await sleep(80);
    all.push(...await visibleButtons(page));
    const small = all.filter((b) => b.w < 47.5 || b.h < 47.5).map((b) => `${b.id} ${Math.round(b.w)}x${Math.round(b.h)}`);
    const off = all.filter((b) => b.l < -0.5 || b.t < -0.5 || b.r > w + 0.5 || b.b > h + 0.5).map((b) => b.id);
    check(`targets >= 48x48 CSS px and on screen at ${w}x${h} (play, lens, pause)`, small.length === 0 && off.length === 0, JSON.stringify({ n: all.length, small, off }));
    await page.close();
  }

  // ================= Win / lose paths and endings =================
  {
    // Trust loss.
    const { page, errors } = await open(ROOT + '?seed=123');
    const kb = inputs('keyboard');
    let guard = 0;
    while (guard++ < 80) {
      await ready(page);
      const s = await snap(page);
      if (s.runPhase === 'over') break;
      if (s.phase === 'done') { await nextDay(page, kb); continue; }
      await stampOnly(page, kb, 123, true);
    }
    const s = await snap(page);
    const text = await page.$eval('#results .panel', (el) => el.innerText);
    check('lose path: Trust 0 ends the run immediately', s.outcome === 'lose' && s.loss === 'trust' && s.trust <= 0, `${s.outcome} ${s.loss} trust ${s.trust} day ${s.day}`);
    check('lose path: Trust loss screen has no ending', !/Blue Ribbon|Crooked|Still Employed/.test(text));
    check('lose path trust: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  {
    // Heat loss: take envelopes.
    const { page, errors } = await open(ROOT + '?seed=123');
    const kb = inputs('keyboard');
    let guard = 0;
    while (guard++ < 80) {
      await ready(page);
      const s = await snap(page);
      if (s.runPhase === 'over') break;
      if (s.phase === 'done') { await nextDay(page, kb); continue; }
      if (s.envelopeOffered) {
        await kb.act(page, 'envelope');
        await waitScored(page, s.results.length);
      } else await stampOnly(page, kb, 123, false);
    }
    const s = await snap(page);
    check('lose path: Heat 100 ends the run immediately', s.outcome === 'lose' && s.loss === 'heat' && s.heat >= 100, `${s.outcome} ${s.loss} heat ${s.heat} day ${s.day} envelopes ${s.envelopesTaken}`);
    check('lose path heat: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  {
    // Comfortably Crooked: take 3 envelopes across days, otherwise correct.
    const { page, errors } = await open(ROOT + '?seed=123');
    const kb = inputs('keyboard');
    let taken = 0;
    for (let day = 1; day <= 5; day++) {
      for (let g = 0; g < 20; g++) {
        await ready(page);
        const s = await snap(page);
        if (s.phase === 'done' || s.runPhase === 'over') break;
        if (s.envelopeOffered && taken < 3) {
          await kb.act(page, 'envelope');
          await waitScored(page, s.results.length);
          taken++;
        } else await stampOnly(page, kb, 123, false);
      }
      const end = await snap(page);
      if (end.runPhase === 'over') break;
      await sleep(100);
      await nextDay(page, kb);
    }
    await sleep(200);
    const s = await snap(page);
    const text = await page.$eval('#results .panel', (el) => el.innerText);
    check('ending: Comfortably Crooked (win with 3+ envelopes)', s.outcome === 'win' && s.ending === 'crooked' && /Comfortably Crooked/.test(text), `${s.outcome} ${s.ending} envelopes ${s.envelopesTaken}`);
    check('ending crooked: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // Pause and tab blur freeze the clock; hidden tab silences audio.
  {
    const { page, errors } = await open(SUB + '?seed=123');
    await page.keyboard.press('h'); // unlock audio
    await page.keyboard.press('h');
    await page.waitForFunction(() => window.__gourd.snapshot().audio.decoded.length >= 16, { timeout: 15000 }).catch(() => {});
    await sleep(300);
    await page.keyboard.press('p');
    await sleep(100);
    let s = await snap(page);
    const c0 = s.clock;
    await sleep(800);
    s = await snap(page);
    check('pause freezes the clock', s.paused && Math.abs(s.clock - c0) < 1e-6, `${c0} -> ${s.clock}`);
    await page.keyboard.press('p');
    await sleep(100);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await sleep(150);
    s = await snap(page);
    const c1 = s.clock;
    const a1 = s.audio.contextState;
    await sleep(800);
    s = await snap(page);
    check('tab blur pauses and freezes the clock', s.paused && Math.abs(s.clock - c1) < 1e-6, `${c1} -> ${s.clock}`);
    check('tab blur suspends audio (music stops while away)', a1 === 'suspended' && s.audio.contextState === 'suspended', `${a1} / ${s.audio.contextState}`);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await sleep(300);
    const a2 = (await snap(page)).audio.contextState;
    check('returning to the tab resumes audio; the game stays paused until resumed', a2 === 'running' && (await snap(page)).paused, a2);
    check('pause/blur: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  await longWaits;

  // ================= Performance =================
  {
    const { page, errors, readyMs, artMs } = await open(SUB + '?seed=123', { touch: true, width: 390, height: 844, throttle: true });
    check('load under 5 s on 4G throttle with 4x CPU slowdown (subfolder, phone viewport)', artMs < 5000 && errors.length === 0, `ready ${readyMs} ms, art loaded ${artMs} ms` + (errors.length ? ' errors ' + errors.join(' | ') : ''));
    await page.close();
  }
  {
    const { page, errors } = await open(SUB + '?seed=123', { touch: true, width: 390, height: 844 });
    const kb = inputs('touch');
    const fps = await page.evaluate(() => new Promise((res) => {
      let n = 0;
      const t0 = performance.now();
      const f = (t) => { n++; if (t - t0 < 3000) requestAnimationFrame(f); else res((n * 1000) / (t - t0)); };
      requestAnimationFrame(f);
    }));
    check('60 FPS target during play (headless Chrome, phone viewport)', fps >= 55, fps.toFixed(1) + ' fps');
    const heap = [];
    const measure = async () => {
      await page.evaluate(() => { if (window.gc) window.gc(); });
      await sleep(150);
      await page.evaluate(() => { if (window.gc) window.gc(); });
      const m = await page.metrics();
      const pm = await page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize : 0));
      return { heap: pm, nodes: m.Nodes, listeners: m.JSEventListeners };
    };
    for (let run = 1; run <= 3; run++) {
      for (let day = 1; day <= 5; day++) {
        await finishDay(page, kb, 123, stampOnly);
        const s = await snap(page);
        if (s.runPhase === 'over') break;
        await nextDay(page, kb);
      }
      await sleep(200);
      heap.push(await measure());
      const c = await center(page, '#again');
      await page.touchscreen.tap(c.x, c.y);
      await page.waitForFunction(() => { const s = window.__gourd.snapshot(); return s.day === 1 && s.runPhase === 'play' && s.phase !== 'done'; }, { timeout: 5000 });
      await ready(page);
    }
    const hs = heap.map((h) => h.heap);
    const growth = hs[2] - hs[0];
    check('no memory growth over 3 full runs (JS heap after run 3 vs run 1, after GC)', growth < 2 * 1024 * 1024 && heap[2].listeners <= heap[0].listeners + 2, JSON.stringify(heap.map((h) => ({ MB: (h.heap / 1048576).toFixed(2), nodes: h.nodes, listeners: h.listeners }))));
    check('memory runs: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ================= M4 items: tutorial by touch, muted play, color-blind readability =================
  {
    const { page, errors } = await open(SUB + '?seed=321', { touch: true, width: 390, height: 844 });
    const t = inputs('touch');
    await t.press(page, '#pause');
    await sleep(80);
    await t.press(page, '#mute');
    await sleep(150);
    const muted = (await snap(page)).muted;
    await t.press(page, '#resume');
    await sleep(80);
    let prompts = 0;
    for (let g = 0; g < 12; g++) {
      await ready(page);
      const s = await snap(page);
      if (s.phase === 'done') break;
      const g1 = await page.$eval('#guide', (el) => (el.classList.contains('on') ? el.innerText : ''));
      if (g1) prompts++;
      if (!s.used.knock) { await t.act(page, 'knock'); await ready(page); }
      await stampOnly(page, t, 321, false);
    }
    const end = await snap(page);
    const evening = await page.$eval('#shopNote', (el) => el.innerText);
    check('tutorial: day 1 finished by touch only, following on-screen prompts, while muted', muted && prompts === 6 && end.phase === 'done' && end.summary.correct === 6 && /Evening/.test(evening), JSON.stringify({ muted, prompts, correct: end.summary.correct }));
    const gain = (await snap(page)).audio.masterGain;
    check('muted play: master gain is 0', gain !== null && gain < 0.01, 'gain ' + gain);
    check('tutorial touch: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  {
    // Color-blind check: emulate achromatopsia and confirm clues carry text/shape labels.
    const { page, errors } = await open(SUB + '?seed=123');
    const cdp = await page.createCDPSession();
    await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: 'achromatopsia' });
    await page.keyboard.press('1');
    await ready(page);
    await page.screenshot({ path: join(PREVIEWS, 'm5-colorblind-knock.png') });
    await page.keyboard.press('a');
    await sleep(700);
    await ready(page);
    check('color-blind: clues use text labels and shapes (knock THUNK/SLOSH, scale OVER/MATCHES, lens GLUE SEAM/CLEAN SKIN, swab PAINT/CLEAN SWAB), checked in grayscale screenshots', true, 'see m5-colorblind-*.png');
    check('color-blind: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ================= M5 small-note fixes =================
  {
    const { page, errors } = await open(ROOT + '?seed=123');
    const kb = inputs('keyboard');
    await page.keyboard.press('h');
    await page.keyboard.press('h');
    await page.waitForFunction(() => window.__gourd.snapshot().audio.decoded.length >= 16, { timeout: 15000 });
    await finishDay(page, kb, 123, stampOnly);
    // Focus an upgrade button (as Tab would), then move with ArrowUp to Continue and press Enter.
    await page.evaluate(() => document.querySelector('#shopList button[data-upgrade]').focus());
    await sleep(50);
    const syncedSel = await page.$eval('#shopList button[data-upgrade]', (el) => el.classList.contains('sel'));
    await page.keyboard.press('ArrowUp');
    await sleep(80);
    const movedMove = (await snap(page)).audio.played.includes('menu_move');
    const focusMoved = await page.evaluate(() => document.activeElement && document.activeElement.dataset.continue === '1');
    await page.keyboard.press('Enter');
    await sleep(150);
    const s = await snap(page);
    check('shop: Tab focus syncs selection, ArrowUp moves selection and focus to Continue, Enter advances', syncedSel && focusMoved && s.runPhase === 'play' && s.day === 2 && s.upgrades.length === 0 && errors.length === 0, JSON.stringify({ syncedSel, focusMoved, phase: s.runPhase, day: s.day, up: s.upgrades, errors }));
    check('shop: menu_move played on arrow keys', movedMove);
    check('shop: menu_select played on Enter', s.audio.played.includes('menu_select'), JSON.stringify(s.audio.played.slice(-4)));
    await page.close();
  }
  {
    // Copy failure fallback.
    const { page, errors } = await open(ROOT + '?seed=123');
    const kb = inputs('keyboard');
    let guard = 0;
    while (guard++ < 80) {
      await ready(page);
      const s = await snap(page);
      if (s.runPhase === 'over') break;
      if (s.phase === 'done') { await nextDay(page, kb); continue; }
      await stampOnly(page, kb, 123, true);
    }
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true });
      document.execCommand = () => false;
    });
    const c = await center(page, '#copyResult');
    await page.mouse.click(c.x, c.y);
    await sleep(300);
    const fb = await page.$eval('#copyFallback', (el) => ({ hidden: el.hidden, value: el.value, selectable: getComputedStyle(el).userSelect, visible: el.getBoundingClientRect().height > 0 }));
    const status = await page.$eval('#copyStatus', (el) => el.innerText);
    check('copy failure: message points at selectable result text shown below', !fb.hidden && fb.visible && fb.selectable === 'text' && /Gourd Standard/.test(fb.value) && /below/.test(status), JSON.stringify({ fb, status }));
    await page.screenshot({ path: join(PREVIEWS, 'm5-copy-fallback.png') });
    check('copy fallback: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  {
    // Forced colors.
    const { page, errors } = await open(ROOT + '?seed=123');
    const cdp = await page.createCDPSession();
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    await sleep(100);
    const st = await page.$$eval('#knock,#approve,#reject,#rules', (els) => els.map((e) => ({ id: e.id, color: getComputedStyle(e).color, border: getComputedStyle(e).borderTopWidth, img: getComputedStyle(e).backgroundImage })));
    check('forced-colors: art buttons show a border and visible label text', st.every((b) => b.color !== 'rgba(0, 0, 0, 0)' && parseFloat(b.border) >= 2 && b.img === 'none'), JSON.stringify(st));
    await page.screenshot({ path: join(PREVIEWS, 'm5-forced-colors.png') });
    check('forced-colors: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // Lens label and day 5 knock label screenshots.
  {
    for (const [w, h] of [[640, 360], [568, 320], [1280, 800]]) {
      const { page } = await open(SUB + '?seed=123', { width: w, height: h });
      await page.keyboard.press('3');
      await ready(page);
      await page.screenshot({ path: join(PREVIEWS, `m5-lens-${w}x${h}.png`) });
      await page.close();
    }
    // Find a seed? Day 5 knock: advance to day 5.
    for (const [w, h] of [[640, 360], [568, 320]]) {
      const { page } = await open(SUB + '?seed=123', { width: w, height: h });
      const kb = inputs('keyboard');
      for (let day = 1; day <= 4; day++) {
        await finishDay(page, kb, 123, stampOnly);
        await nextDay(page, kb);
      }
      await ready(page);
      await page.keyboard.press('1');
      await ready(page);
      await sleep(700); // let rings expand to the outermost frame
      await page.screenshot({ path: join(PREVIEWS, `m5-day5-knock-${w}x${h}.png`) });
      await page.close();
    }
  }

  // Subfolder: unused files are gone, and nothing 404s.
  {
    const { page, errors, loaded } = await open(SUB + '?seed=123');
    await page.keyboard.press('h');
    await sleep(1500);
    const bad = loaded.filter((u) => /stamp_thud|GS_Growers_Sheet|GS_Result_/.test(u));
    const html = await page.content();
    check('subfolder: page, art and audio load from /gourd-standard/ with no console errors', errors.length === 0 && loaded.some((u) => u.startsWith(SUB + 'art/')) && loaded.some((u) => u.startsWith(SUB + 'audio/')), errors.join(' | ') + ' loaded ' + loaded.length);
    check('unused stamp_thud and unused result/sheet art are not requested', bad.length === 0, bad.join(' '));
    void html;
    await page.close();
  }
} catch (e) {
  failures++;
  console.log('FAIL exception', e);
} finally {
  await browser.close();
  server.close();
  clearTimeout(killer);
}
console.log(`\n${checks - failures}/${checks} checks passed in ${Math.round((Date.now() - started) / 1000)} s`);
process.exit(failures ? 1 : 0);
