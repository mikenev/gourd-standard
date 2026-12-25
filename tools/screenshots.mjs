import puppeteer from 'puppeteer-core';
const base = process.argv[2] ?? 'http://localhost:8821/';
const out = '/workspace/gourd-standard-previews/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const snap = (p) => p.evaluate(() => window.__gourd.snapshot());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(vp, touch = false) {
  const p = await b.newPage();
  await p.setViewport({ ...vp, hasTouch: touch, isMobile: touch });
  await p.goto(base + '?seed=123');
  await p.waitForFunction(() => window.__gourd && window.__gourd.snapshot().phase === 'ready');
  return p;
}
async function knockAndWait(p) {
  await p.keyboard.press('1');
  await p.waitForFunction(() => window.__gourd.snapshot().knocked);
  await sleep(400);
}
async function stampCorrect(p) {
  const s = await snap(p);
  await p.keyboard.press(s.queue[s.index].cheat === null ? 'a' : 'r');
  await sleep(150);
  await p.waitForFunction(() => { const s = window.__gourd.snapshot(); return s.phase === 'ready' || s.phase === 'done'; });
}

const d = await open({ width: 1280, height: 800 });
await d.screenshot({ path: out + 'm1-desktop-guided-prompt.png' });
let s = await snap(d);
const firstHonest = s.queue[0].cheat === null;
await knockAndWait(d);
await d.screenshot({ path: out + (firstHonest ? 'm1-knock-honest.png' : 'm1-knock-pumped.png') });
await stampCorrect(d);
await knockAndWait(d);
await d.screenshot({ path: out + (firstHonest ? 'm1-knock-pumped.png' : 'm1-knock-honest.png') });
await d.screenshot({ path: out + 'm1-desktop-guided-2.png' });
await stampCorrect(d);
await d.screenshot({ path: out + 'm1-desktop.png' });
for (let i = 2; i < 6; i++) { await knockAndWait(d); await stampCorrect(d); }
await sleep(300);
await d.screenshot({ path: out + 'm1-results-desktop.png' });
console.log('desktop end', JSON.stringify((await snap(d)).summary));
await d.close();

const ph = await open({ width: 390, height: 844 }, true);
await ph.screenshot({ path: out + 'm1-phone-portrait-guided.png' });
await knockAndWait(ph);
await ph.screenshot({ path: out + 'm1-phone-knock.png' });
for (let i = 0; i < 6; i++) { if (i > 0) await knockAndWait(ph); await stampCorrect(ph); }
await sleep(300);
await ph.screenshot({ path: out + 'm1-results-phone.png' });
console.log('phone end', JSON.stringify((await snap(ph)).summary));
await ph.close();
await b.close();
