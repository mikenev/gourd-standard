#!/usr/bin/env node
// M1 browser checks for Gourd Standard.
//   npm run build && node tools/e2e.mjs
// Serves dist/ at / and under /gourd-standard/, then plays day 1 with ?seed=123
// by mouse, keyboard only and touch emulation.
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';

const dist = resolve(new URL('../dist', import.meta.url).pathname);
const chrome = process.env.CHROME ?? '/usr/bin/google-chrome';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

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
  const b = await page.$eval(sel, (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  return b;
}

const inputs = {
  mouse: {
    knock: async (page) => { const c = await center(page, '#knock'); await page.mouse.click(c.x, c.y); },
    stamp: async (page, s) => { const c = await center(page, s === 'approve' ? '#approve' : '#reject'); await page.mouse.click(c.x, c.y); },
  },
  keyboard: {
    knock: (page) => page.keyboard.press('1'),
    stamp: (page, s) => page.keyboard.press(s === 'approve' ? 'a' : 'r'),
  },
  touch: {
    knock: async (page) => { const c = await center(page, '#knock'); await page.touchscreen.tap(c.x, c.y); },
    stamp: async (page, s) => { const c = await center(page, s === 'approve' ? '#approve' : '#reject'); await page.touchscreen.tap(c.x, c.y); },
  },
};

async function playAll(mode, base, viewport) {
  const { page, errors } = await open(base + '?seed=123', viewport);
  const input = inputs[mode];
  const start = await snap(page);
  for (let i = 0; i < 6; i++) {
    await waitReady(page);
    const s = await snap(page);
    if (s.phase === 'done') break;
    await input.knock(page);
    await page.waitForFunction(() => window.__gourd.snapshot().knocked, { timeout: 5000 });
    await waitReady(page);
    const cur = await snap(page);
    const want = cur.queue[cur.index].cheat === null ? 'approve' : 'reject';
    await input.stamp(page, want);
    // Rapid double input right after the stamp: must not stamp the next entry.
    await input.stamp(page, want === 'approve' ? 'reject' : 'approve');
    await page.waitForFunction((n) => {
      const s = window.__gourd.snapshot();
      return s.results.length > n || s.phase === 'done';
    }, { timeout: 5000 }, i);
  }
  await page.waitForFunction(() => window.__gourd.snapshot().phase === 'done', { timeout: 5000 });
  const end = await snap(page);
  const sum = end.summary;
  check(`${mode}: 6 entries scored correctly with ?seed=123`, sum.correct === 6 && sum.wrong === 0 && end.results.length === 6,
    JSON.stringify(sum));
  check(`${mode}: coins 20 + 60 = 80`, end.coins === 80, 'coins ' + end.coins);
  check(`${mode}: results screen shown`, await page.$eval('#results', (el) => el.classList.contains('on')));
  check(`${mode}: no console errors`, errors.length === 0, errors.join(' | '));
  return { page, errors, start, end };
}

try {
  // Same seed, same queue across reloads and input modes.
  const m = await playAll('mouse', ROOT, {});
  const sig = (s) => s.queue.map((q) => (q.cheat ?? 'honest') + ':' + q.grower + ':' + q.vegetable).join(',');
  const baseSig = sig(m.start);

  // Restart with Enter gives the same queue again.
  await m.page.keyboard.press('Enter');
  await m.page.waitForFunction(() => window.__gourd.snapshot().phase !== 'done');
  const again = await snap(m.page);
  check('Enter on results restarts the day', again.results.length === 0 && again.coins === 20 && again.index === 0);
  check('restart keeps the same queue for the same seed', sig(again) === baseSig);
  await m.page.close();

  const k = await playAll('keyboard', ROOT, {});
  check('keyboard: same seed gives the same queue as mouse', sig(k.start) === baseSig, sig(k.start));
  await k.page.close();

  const t = await playAll('touch', ROOT, { touch: true, width: 360, height: 640 });
  check('touch: same seed gives the same queue as mouse', sig(t.start) === baseSig);
  await t.page.close();

  // Reload reproducibility.
  const r1 = await open(ROOT + '?seed=123');
  const s1 = sig(await snap(r1.page));
  await r1.page.reload();
  await r1.page.waitForFunction(() => window.__gourd && window.__gourd.snapshot().phase === 'ready');
  const s2 = sig(await snap(r1.page));
  check('same seed gives the same queue across reloads', s1 === s2 && s1 === baseSig);
  await r1.page.goto(ROOT + '?seed=124');
  await r1.page.waitForFunction(() => window.__gourd && window.__gourd.snapshot().phase === 'ready');
  const s3 = sig(await snap(r1.page));
  check('a different seed gives a different queue', s3 !== s1, s3);
  await r1.page.close();

  // No seed: random seed, game still starts.
  const n = await open(ROOT);
  const ns = await snap(n.page);
  check('no seed starts a run with a random seed', ns.seedFromUrl === false && ns.queue.length === 6, 'seed ' + ns.seed);
  check('no seed: no console errors', n.errors.length === 0, n.errors.join(' | '));
  await n.page.close();

  // Subfolder path, as on GitHub Pages under /gourd-standard/.
  const sub = await playAll('mouse', SUB, {});
  check('subfolder: same seed gives the same queue', sig(sub.start) === baseSig);
  const assets = await sub.page.evaluate(() => [...document.querySelectorAll('script[src],link[href]')].map((e) => e.getAttribute('src') || e.getAttribute('href')));
  check('subfolder: asset URLs are relative', assets.every((a) => a.startsWith('./') || a.startsWith('data:')), assets.join(' '));
  await sub.page.close();

  // R on the results screen must not restart (R is Reject).
  const rr = await playAll('keyboard', ROOT, {});
  await rr.page.keyboard.press('r');
  await new Promise((r) => setTimeout(r, 300));
  check('R on the results screen does not restart', (await snap(rr.page)).phase === 'done');
  await rr.page.close();

  // Pause: P pauses and freezes the clock; tab blur pauses.
  const pz = await open(ROOT + '?seed=123');
  await pz.page.keyboard.press('p');
  const c1 = (await snap(pz.page)).clock;
  await new Promise((r) => setTimeout(r, 600));
  const ps = await snap(pz.page);
  check('P pauses and freezes the clock', ps.paused && Math.abs(ps.clock - c1) < 1e-6);
  await pz.page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 300));
  check('Esc resumes', !(await snap(pz.page)).paused);
  await pz.page.evaluate(() => window.dispatchEvent(new Event('blur')));
  check('tab blur pauses', (await snap(pz.page)).paused);
  await pz.page.close();

  // Buttons are at least 48x48 CSS px on a small phone.
  const ph = await open(ROOT + '?seed=123', { touch: true, width: 320, height: 568 });
  const sizes = await ph.page.$$eval('#knock,#approve,#reject,#pause', (els) => els.map((e) => {
    const r = e.getBoundingClientRect();
    return [e.id, Math.round(r.width), Math.round(r.height)];
  }));
  check('buttons at least 48x48 CSS px at 320x568', sizes.every(([, w, h]) => w >= 48 && h >= 48), JSON.stringify(sizes));
  await ph.page.close();
} catch (e) {
  failures++;
  console.log('FAIL exception', e);
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
