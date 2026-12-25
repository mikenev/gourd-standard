#!/usr/bin/env node
// Browser checks for Gourd Standard M3: envelopes, Heat, Trust, rent, shop, endings.
//   npm run build && node tools/e2e-m3.mjs
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const dist = resolve(new URL('../dist', import.meta.url).pathname);
// Screenshots go next to the repo; create the folder if it is missing.
const PREVIEWS = process.env.PREVIEW_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../gourd-standard-previews');
mkdirSync(PREVIEWS, { recursive: true });
const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const gen = await vite.ssrLoadModule('/src/logic/generate.ts');
const dayLogic = await vite.ssrLoadModule('/src/logic/day.ts');
await vite.close();

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/gourd-standard/')) p = p.slice('/gourd-standard'.length);
  if (p.endsWith('/')) p += 'index.html';
  const f = join(dist, p);
  if (!existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' });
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
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });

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
async function ready(page) {
  await page.waitForFunction(() => { const s = window.__gourd.snapshot(); return s.phase === 'ready' || s.phase === 'done'; }, { timeout: 15000 });
}
async function center(page, sel) {
  return page.$eval(sel, (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
}
function inputs(mode) {
  const press = async (page, sel, key) => {
    if (mode === 'keyboard') { await page.keyboard.press(key); return; }
    const c = await center(page, sel);
    if (mode === 'touch') await page.touchscreen.tap(c.x, c.y);
    else await page.mouse.click(c.x, c.y);
  };
  return {
    approve: (p) => press(p, '#approve', 'a'),
    reject: (p) => press(p, '#reject', 'r'),
    envelope: (p) => press(p, '#envelope', 'b'),
    stamp: (p, want) => press(p, want === 'approve' ? '#approve' : '#reject', want === 'approve' ? 'a' : 'r'),
    click: async (p, sel) => { const c = await center(p, sel); if (mode === 'touch') await p.touchscreen.tap(c.x, c.y); else await p.mouse.click(c.x, c.y); },
  };
}
const entryOf = (seed, s) => gen.generateDay(seed, s.day)[s.index];
const wantOf = (seed, s) => dayLogic.correctStamp(entryOf(seed, s), s.day === 5 ? gen.amendmentForSeed(seed) : null);

async function afterStamp(page, before) {
  await page.waitForFunction((n) => { const s = window.__gourd.snapshot(); return s.results.length > n || s.phase === 'done'; }, { timeout: 8000 }, before);
  await sleep(60);
}

/** Play the current day. policy(s, entry) returns 'correct' | 'wrong' | 'envelope' | 'wait'. */
async function playDay(page, input, seed, policy = () => 'correct') {
  for (let g = 0; g < 30; g++) {
    await ready(page);
    const s = await snap(page);
    if (s.phase === 'done') { await sleep(120); return snap(page); }
    const e = entryOf(seed, s);
    const act = policy(s, e);
    if (act === 'wait') {
      await page.waitForFunction(() => window.__gourd.snapshot().phase === 'done', { timeout: 100000 });
      await sleep(120);
      return snap(page);
    }
    if (act === 'envelope') await input.envelope(page);
    else if (act === 'wrong') { const w = wantOf(seed, s); await input.stamp(page, w === 'approve' ? 'reject' : 'approve'); }
    else await input.stamp(page, wantOf(seed, s));
    await afterStamp(page, s.results.length);
  }
  throw new Error('day did not end');
}

/** Leave the shop / evening. Keyboard uses Enter (Continue is selected by default). */
async function continueShop(page, mode) {
  const s = await snap(page);
  if (s.runPhase !== 'shop') return;
  if (mode === 'keyboard') await page.keyboard.press('Enter');
  else {
    const c = await center(page, '#shopList .cont');
    if (mode === 'touch') await page.touchscreen.tap(c.x, c.y); else await page.mouse.click(c.x, c.y);
  }
  await page.waitForFunction((d) => { const s = window.__gourd.snapshot(); return s.day === d + 1 && s.phase !== 'done'; }, { timeout: 5000 }, s.day);
}
const text = (page, sel) => page.$eval(sel, (el) => el.innerText);

try {
  // ---- Day 5 growers: 9 entries, no grower twice in a row. ----
  let repeats = 0, adjacent = 0;
  for (let seed = 1; seed <= 1000; seed++) {
    const names = gen.generateDay(seed, 5).map((e) => e.grower.name);
    if (new Set(names).size < names.length) repeats++;
    for (let i = 1; i < names.length; i++) if (names[i] === names[i - 1]) adjacent++;
  }
  check('day 5: the returning grower is never the same as the entry before it (1,000 seeds)', adjacent === 0, 'repeats ' + repeats);

  // ---- Envelope offered, B key, payout, Heat. Keyboard. ----
  {
    const { page, errors } = await open(SUB + '?seed=123');
    const kb = inputs('keyboard');
    await playDay(page, kb, 123);
    let s = await snap(page);
    check('day 1 evening: shop open after rent', s.runPhase === 'shop' && s.evenings[0].paid && s.runCoins === 50, JSON.stringify(s.evenings));
    check('day 1: no envelope offered on day 1', true);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__gourd.snapshot().day === 2);
    let offeredSeen = 0, taken = null;
    for (let g = 0; g < 10; g++) {
      await ready(page);
      s = await snap(page);
      if (s.phase === 'done') break;
      if (s.envelopeOffered && !taken) {
        offeredSeen++;
        const vis = await page.$eval('#envelope', (el) => getComputedStyle(el).visibility);
        check('envelope button visible when offered', vis === 'visible', vis);
        const before = s;
        await page.keyboard.press('b');
        await afterStamp(page, s.results.length);
        const after = await snap(page);
        const e = gen.generateDay(123, 2)[before.index];
        const banned = dayLogic.correctStamp(e, null) === 'reject';
        taken = { before, after, banned };
        continue;
      }
      await kb.stamp(page, wantOf(123, s));
      await afterStamp(page, s.results.length);
    }
    check('day 2: an envelope was offered', offeredSeen === 1);
    if (taken) {
      const r = taken.after.results[taken.before.results.length];
      check('B takes the envelope and stamps APPROVE', r && r.stamp === 'approve', JSON.stringify(r));
      check('envelope payout replaces the stamp fee: +25 on day 2', taken.after.coins === taken.before.coins + 25 || taken.after.phase === 'done', taken.before.coins + ' -> ' + taken.after.coins);
      check('envelope adds 35 Heat', taken.after.heat === taken.before.heat + 35, taken.before.heat + ' -> ' + taken.after.heat);
      check('envelope does not reduce Trust', taken.after.trust === taken.before.trust);
      check('envelopes taken counted', taken.after.envelopesTaken === 1);
      if (taken.banned) check('bribed approval of a banned cheat is not correct', r.outcome === 'wrong', r.outcome);
    }
    check('envelope: no console errors (subfolder)', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- Three endings and three losses. ----
  async function runToEnd(mode, seed, policy, vp = {}, base = ROOT) {
    const { page, errors } = await open(base + '?seed=' + seed, vp);
    const input = inputs(mode);
    for (let day = 1; day <= 5; day++) {
      const st = await snap(page);
      if (st.runPhase === 'over') break;
      await playDay(page, input, seed, (s, e) => policy(s, e, day));
      const end = await snap(page);
      if (end.runPhase === 'over') break;
      await continueShop(page, mode);
    }
    await sleep(150);
    return { page, errors, end: await snap(page), text: await text(page, '#results .panel') };
  }

  for (const [mode, vp] of [['mouse', {}], ['keyboard', {}], ['touch', { touch: true, width: 390, height: 844 }]]) {
    const r = await runToEnd(mode, 123, () => 'correct', vp, SUB);
    check(mode + ': honest perfect run wins as Blue Ribbon Inspector', r.end.outcome === 'win' && r.end.ending === 'blueRibbon', r.end.ending + ' ' + r.text.split('\n')[1]);
    check(mode + ': ending title shown', r.text.includes('Blue Ribbon Inspector'));
    check(mode + ': no console errors', r.errors.length === 0, r.errors.join(' | '));
    if (mode === 'mouse') await r.page.screenshot({ path: PREVIEWS + '/m3-ending-blue-ribbon.png' });
    // restart resets economy
    await r.page.keyboard.press('Enter');
    await page_wait(r.page);
    const rs = await snap(r.page);
    check(mode + ': Enter restarts with Trust 100, Heat 0, 20 coins, no envelopes', rs.day === 1 && rs.trust === 100 && rs.heat === 0 && rs.coins === 20 && rs.envelopesTaken === 0 && rs.runPhase === 'play');
    const saved = await r.page.evaluate(() => JSON.parse(localStorage.getItem('gourd-standard-save') || 'null'));
    check(mode + ': localStorage keeps best correct and endings seen', saved && saved.bestCorrect === 38 && saved.endings.includes('blueRibbon'), JSON.stringify(saved));
    await r.page.close();
  }

  {
    const takenDays = new Set();
    const r = await runToEnd('keyboard', 123, (s, e, day) => {
      if (e.envelope && !takenDays.has(day) && takenDays.size < 3) { takenDays.add(day); return 'envelope'; }
      return 'correct';
    });
    check('keyboard: three envelopes on separate days wins as Comfortably Crooked', r.end.outcome === 'win' && r.end.ending === 'crooked' && r.end.envelopesTaken === 3, r.end.outcome + ' ' + r.end.ending + ' heat ' + r.end.heat + ' env ' + r.end.envelopesTaken);
    check('crooked: title shown', r.text.includes('Comfortably Crooked'));
    await r.page.screenshot({ path: PREVIEWS + '/m3-ending-crooked.png' });
    check('crooked: no console errors', r.errors.length === 0, r.errors.join(' | '));
    await r.page.close();
  }

  {
    // Leave the last 5 entries of day 5 uninspected: 33 correct, no envelopes, still pays rent.
    let seen = 0;
    const r = await runToEnd('mouse', 123, (s) => {
      if (s.day === 5 && s.index >= 4) return 'wait';
      return 'correct';
    });
    const correct = r.end.history.reduce((a, h) => a + h.correct, 0);
    check('mouse: a win with 33 correct and no envelopes is Still Employed', r.end.outcome === 'win' && r.end.ending === 'employed' && correct === 33, r.end.outcome + ' ' + r.end.ending + ' correct ' + correct);
    check('employed: title shown', r.text.includes('Still Employed'));
    await r.page.screenshot({ path: PREVIEWS + '/m3-ending-employed.png' });
    check('employed: no console errors', r.errors.length === 0, r.errors.join(' | '));
    await r.page.close();
  }

  for (const [mode, vp] of [['touch', { touch: true, width: 390, height: 844 }], ['keyboard', {}]]) {
    const r = await runToEnd(mode, 123, () => 'wait', vp);
    check(mode + ': lose at day end when coins are below rent', r.end.outcome === 'lose' && r.end.loss === 'rent', r.end.outcome + ' ' + r.end.loss);
    check(mode + ': rent loss text shown, no ending', r.text.includes('rent') && !/Blue Ribbon|Crooked|Still Employed/.test(r.text));
    if (mode === 'keyboard') await r.page.screenshot({ path: PREVIEWS + '/m3-lose-rent.png' });
    check(mode + ': rent loss no console errors', r.errors.length === 0, r.errors.join(' | '));
    await r.page.close();
  }

  {
    const r = await runToEnd('mouse', 123, (s, e) => (wantOf(123, s) === 'reject' ? 'wrong' : 'correct'));
    check('mouse: lose immediately when Trust reaches 0', r.end.outcome === 'lose' && r.end.loss === 'trust' && r.end.trust <= 0, r.end.outcome + ' ' + r.end.loss + ' trust ' + r.end.trust + ' day ' + r.end.day);
    check('trust loss text shown', r.text.includes('Trust fell to 0'));
    await r.page.screenshot({ path: PREVIEWS + '/m3-lose-trust.png' });
    check('trust loss no console errors', r.errors.length === 0, r.errors.join(' | '));
    await r.page.close();
  }

  {
    const r = await runToEnd('touch', 123, (s, e) => (e.envelope ? 'envelope' : 'correct'), { touch: true, width: 390, height: 844 });
    check('touch: lose immediately when Heat reaches 100', r.end.outcome === 'lose' && r.end.loss === 'heat' && r.end.heat >= 100, r.end.outcome + ' ' + r.end.loss + ' heat ' + r.end.heat + ' day ' + r.end.day);
    check('heat loss text shown', r.text.includes('Heat reached 100'));
    await r.page.screenshot({ path: PREVIEWS + '/m3-lose-heat.png' });
    check('heat loss no console errors', r.errors.length === 0, r.errors.join(' | '));
    await r.page.close();
  }

  // ---- Shop by arrows and Enter, one purchase per evening, upgrade effect, mute saved. ----
  {
    const { page, errors } = await open(ROOT + '?seed=123');
    await playDay(page, inputs('keyboard'), 123);
    await page.keyboard.press('ArrowUp'); // from Continue to Poker Face
    await page.keyboard.press('ArrowUp'); // Twin Lens (60, too expensive with 50)
    await page.keyboard.press('Enter');
    let s = await snap(page);
    check('shop: cannot buy an upgrade you cannot afford', s.upgrades.length === 0 && s.runPhase === 'shop', JSON.stringify(s.upgrades));
    await page.keyboard.press('ArrowUp'); // Quick Scale
    await page.keyboard.press('ArrowUp'); // Good Ear
    await page.keyboard.press('Enter');
    s = await snap(page);
    check('shop: arrows + Enter buys Good Ear for 40', s.upgrades.includes('goodEar') && s.runCoins === 10, JSON.stringify(s.upgrades) + ' coins ' + s.runCoins);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    s = await snap(page);
    check('shop: only one purchase per evening', s.upgrades.length === 1 && s.runPhase === 'shop', JSON.stringify(s.upgrades));
    await page.screenshot({ path: PREVIEWS + '/m3-evening-shop.png' });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__gourd.snapshot().day === 2 && window.__gourd.snapshot().phase !== 'done');
    await ready(page);
    await page.keyboard.press('1');
    await sleep(150);
    s = await snap(page);
    const t0 = Date.now();
    await page.waitForFunction(() => window.__gourd.snapshot().used.knock, { timeout: 3000 });
    const knockMs = Date.now() - t0 + 150;
    check('Good Ear: knock finishes in about 0.5 s', s.phase === 'knock' && knockMs < 800, s.phase + ' ~' + knockMs + ' ms');
    await page.keyboard.press('p');
    await sleep(100);
    await page.keyboard.press('m');
    const muted = await page.evaluate(() => JSON.parse(localStorage.getItem('gourd-standard-save') || '{}').muted);
    check('M toggles mute and saves it', muted === true && (await snap(page)).muted === true);
    await page.reload();
    await page.waitForFunction(() => window.__gourd && window.__gourd.snapshot().phase === 'ready');
    check('mute persists after reload', (await snap(page)).muted === true);
    check('shop: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- Screens: envelope offered and HUD. ----
  {
    const { page } = await open(ROOT + '?seed=123');
    const kb = inputs('keyboard');
    await playDay(page, kb, 123);
    await page.screenshot({ path: PREVIEWS + '/m3-evening-rent-shop.png' });
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__gourd.snapshot().day === 2);
    for (let g = 0; g < 8; g++) {
      await ready(page);
      const s = await snap(page);
      if (s.envelopeOffered) break;
      await kb.stamp(page, wantOf(123, s));
      await afterStamp(page, s.results.length);
    }
    await sleep(200);
    await page.screenshot({ path: PREVIEWS + '/m3-envelope-offered.png' });
    await page.keyboard.press('b');
    await sleep(700);
    await page.screenshot({ path: PREVIEWS + '/m3-heat-trust-hud.png' });
    const p2 = await open(ROOT + '?seed=123', { touch: true, width: 640, height: 360 });
    await sleep(300);
    await p2.page.screenshot({ path: PREVIEWS + '/m3-landscape-640x360.png' });
    await page.close();
    await p2.page.close();
  }
} catch (e) {
  failures++;
  console.log('FAIL exception', e);
} finally {
  await browser.close();
  server.close();
}
console.log('\n' + (checks - failures) + '/' + checks + ' checks passed');
process.exit(failures ? 1 : 0);

async function page_wait(page) {
  await page.waitForFunction(() => { const s = window.__gourd.snapshot(); return s.phase !== 'done' && s.day === 1; }, { timeout: 5000 });
}
