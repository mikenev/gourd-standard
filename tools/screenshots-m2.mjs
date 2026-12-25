// M2 screenshots -> /workspace/gourd-standard-previews/m2-*.png
//   npm run build && node tools/screenshots-m2.mjs [baseUrl]
import puppeteer from 'puppeteer-core';
import { createServer as createViteServer } from 'vite';
const base = process.argv[2] ?? 'http://localhost:8821/';
const out = process.env.PREVIEW_DIR ?? '/workspace/gourd-standard-previews/';
const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const gen = await vite.ssrLoadModule('/src/logic/generate.ts');
const dl = await vite.ssrLoadModule('/src/logic/day.ts');
await vite.close();
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const snap = (p) => p.evaluate(() => window.__gourd.snapshot());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const seed = 123;
async function open(vp, touch = false) {
  const p = await b.newPage();
  await p.setViewport({ ...vp, hasTouch: touch, isMobile: touch });
  await p.goto(base + '?seed=' + seed);
  await p.waitForFunction(() => window.__gourd && window.__gourd.snapshot().phase === 'ready');
  return p;
}
const ready = (p) => p.waitForFunction(() => { const s = window.__gourd.snapshot(); return s.phase === 'ready' || s.phase === 'done'; });
const entry = async (p) => { const s = await snap(p); return gen.generateDay(seed, s.day)[s.index]; };
async function stampCorrect(p) {
  const s = await snap(p);
  const e = gen.generateDay(seed, s.day)[s.index];
  await p.keyboard.press(dl.correctStamp(e, s.day === 5 ? gen.amendmentForSeed(seed) : null) === 'approve' ? 'a' : 'r');
  await sleep(150);
  await ready(p);
}
async function nextDay(p) {
  const d = (await snap(p)).day;
  await p.keyboard.press('Enter');
  await p.waitForFunction((d) => { const s = window.__gourd.snapshot(); return s.day === d + 1 && s.phase === 'ready'; }, {}, d);
}
async function findEntry(p, pred) {
  for (let i = 0; i < 12; i++) {
    await ready(p);
    if ((await snap(p)).phase === 'done') return false;
    if (pred(await entry(p))) return true;
    await stampCorrect(p);
  }
  return false;
}
const D = { width: 1280, height: 800 };

// Day 1: knock clues.
const d = await open(D);
await findEntry(d, (e) => e.cheat === null);
await d.keyboard.press('1'); await ready(d); await sleep(500);
await d.screenshot({ path: out + 'm2-knock-honest.png' });
await stampCorrect(d);
await findEntry(d, (e) => e.cheat === 'pumped');
await d.keyboard.press('1'); await ready(d); await sleep(500);
await d.screenshot({ path: out + 'm2-knock-pumped.png' });
await d.keyboard.press('h'); await sleep(200);
await d.screenshot({ path: out + 'm2-rulebook-day1.png' });
await d.keyboard.press('h'); await sleep(100);

// Day 2: scale.
while ((await snap(d)).phase !== 'done') await stampCorrect(d);
await nextDay(d);
await findEntry(d, (e) => e.cheat === 'rocks');
await d.keyboard.press('2'); await ready(d); await sleep(300);
await d.screenshot({ path: out + 'm2-scale-rocks.png' });
await stampCorrect(d);
await findEntry(d, (e) => e.cheat !== 'rocks');
await d.keyboard.press('2'); await ready(d); await sleep(300);
await d.screenshot({ path: out + 'm2-scale-honest.png' });

// Day 3: magnify.
while ((await snap(d)).phase !== 'done') await stampCorrect(d);
await nextDay(d);
await findEntry(d, (e) => e.cheat === 'glued');
let g = await entry(d);
await d.keyboard.press('3'); await ready(d); await sleep(300);
if (g.glueSide === 'back') {
  await d.screenshot({ path: out + 'm2-magnify-glued-front-clean.png' });
  await d.keyboard.press('f'); await ready(d); await sleep(300);
  await d.screenshot({ path: out + 'm2-magnify-glued-back-seam.png' });
} else {
  await d.screenshot({ path: out + 'm2-magnify-glued-front-seam.png' });
  await d.keyboard.press('f'); await ready(d); await sleep(300);
  await d.screenshot({ path: out + 'm2-magnify-glued-back-clean.png' });
}
console.log('glued side', g.glueSide);
await d.click('#closeLens'); await sleep(200);
await d.screenshot({ path: out + 'm2-card-icons.png' });

// Day 4: swab.
while ((await snap(d)).phase !== 'done') await stampCorrect(d);
await nextDay(d);
await findEntry(d, (e) => e.cheat === 'painted');
await d.keyboard.press('4'); await ready(d); await sleep(300);
await d.screenshot({ path: out + 'm2-swab-painted.png' });
await stampCorrect(d);
await findEntry(d, (e) => e.cheat !== 'painted');
await d.keyboard.press('4'); await ready(d); await sleep(300);
await d.screenshot({ path: out + 'm2-swab-clean.png' });

// Day 5: amendment banner and rulebook strike-through.
while ((await snap(d)).phase !== 'done') await stampCorrect(d);
await nextDay(d);
await sleep(200);
await d.screenshot({ path: out + 'm2-day5-amendment-banner.png' });
await d.keyboard.press('h'); await sleep(200);
await d.screenshot({ path: out + 'm2-day5-rulebook-strikethrough.png' });
await d.keyboard.press('h');
console.log('amendment', gen.amendmentForSeed(seed));
while ((await snap(d)).phase !== 'done') await stampCorrect(d);
await sleep(300);
await d.screenshot({ path: out + 'm2-results-desktop.png' });
console.log('desktop end', JSON.stringify((await snap(d)).summary), JSON.stringify((await snap(d)).history));
await d.close();

// Phone.
const ph = await open({ width: 390, height: 844 }, true);
await ph.screenshot({ path: out + 'm2-phone-day1.png' });
for (let day = 1; day <= 2; day++) {
  while ((await snap(ph)).phase !== 'done') await stampCorrect(ph);
  await nextDay(ph);
}
await findEntry(ph, (e) => e.cheat === 'glued' || true);
await ph.keyboard.press('2'); await ready(ph); await sleep(300);
await ph.screenshot({ path: out + 'm2-phone-scale.png' });
await ph.close();

const land = await open({ width: 640, height: 360 });
await land.screenshot({ path: out + 'm2-landscape-640x360.png' });
await land.close();
await b.close();
