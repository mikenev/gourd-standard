#!/usr/bin/env node
// Browser checks for Gourd Standard M4: art, audio, tutorial, result card, and the M3 QA fixes.
//   npm run build && node tools/e2e-m4.mjs
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, '../dist');
const PREVIEWS = process.env.PREVIEW_DIR ?? resolve(here, '../../gourd-standard-previews');
mkdirSync(PREVIEWS, { recursive: true });
const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const gen = await vite.ssrLoadModule('/src/logic/generate.ts');
const dayLogic = await vite.ssrLoadModule('/src/logic/day.ts');
await vite.close();

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.json': 'application/json' };
const served = [];
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/gourd-standard/')) p = p.slice('/gourd-standard'.length);
  if (p.endsWith('/')) p += 'index.html';
  const f = join(dist, p);
  if (!existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end('not found'); return; }
  served.push(p);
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
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

async function open(url, { touch = false, width = 1280, height = 800 } = {}) {
  const page = await browser.newPage();
  const errors = [];
  const loaded = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => errors.push('requestfailed ' + r.url()));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); else loaded.push(r.url()); });
  await page.setViewport({ width, height, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gourd && window.__gourd.snapshot().phase === 'ready');
  await page.waitForFunction(() => window.__gourd.snapshot().art.loaded >= window.__gourd.snapshot().art.total, { timeout: 10000 }).catch(() => {});
  return { page, errors, loaded };
}
const snap = (page) => page.evaluate(() => window.__gourd.snapshot());
const ready = (page) => page.waitForFunction(() => { const s = window.__gourd.snapshot(); return s.phase === 'ready' || s.phase === 'done'; }, { timeout: 15000 });
const guide = (page) => page.$eval('#guide', (el) => (el.classList.contains('on') ? el.innerText : ''));
const entryOf = (seed, s) => gen.generateDay(seed, s.day)[s.index];
const wantOf = (seed, s) => dayLogic.correctStamp(entryOf(seed, s), s.day === 5 ? gen.amendmentForSeed(seed) : null);

async function stampCorrect(page, seed) {
  const s = await snap(page);
  await page.keyboard.press(wantOf(seed, s) === 'approve' ? 'a' : 'r');
  await page.waitForFunction((n) => { const t = window.__gourd.snapshot(); return t.results.length > n || t.phase === 'done'; }, { timeout: 8000 }, s.results.length);
  await sleep(60);
}
async function finishDayCorrect(page, seed) {
  for (let g = 0; g < 20; g++) {
    await ready(page);
    const s = await snap(page);
    if (s.phase === 'done') { await sleep(150); return snap(page); }
    await stampCorrect(page, seed);
  }
  throw new Error('day did not end');
}
async function nextDay(page) {
  const s = await snap(page);
  if (s.runPhase === 'shop') await page.keyboard.press('Enter');
  else await page.keyboard.press('Enter');
  await page.waitForFunction((d) => { const t = window.__gourd.snapshot(); return t.day === d + 1 && t.phase !== 'done'; }, { timeout: 5000 }, s.day);
  await ready(page);
}

try {
  // ---- Art and audio load under /gourd-standard/. ----
  {
    const { page, errors, loaded } = await open(SUB + '?seed=123');
    await sleep(800);
    const s = await snap(page);
    check('subfolder: all canvas art loaded', s.art.loaded === s.art.total && s.art.failed === 0, JSON.stringify({ loaded: s.art.loaded, total: s.art.total, failed: s.art.failed }));
    const artReqs = loaded.filter((u) => u.includes('/art/'));
    check('subfolder: art requested from /gourd-standard/art/', artReqs.length >= 41 && artReqs.every((u) => u.startsWith(SUB + 'art/')), artReqs.length + ' requests');
    const bg = await page.$$eval('#knock,#scale,#magnify,#swab,#rules,#approve,#reject', (els) => els.map((e) => getComputedStyle(e).backgroundImage));
    check('subfolder: button art URLs point into /gourd-standard/art/', bg.every((b) => b.includes('/gourd-standard/art/GS_')), bg.join(' '));
    const bgLoaded = await page.evaluate(async (urls) => {
      const res = await Promise.all(urls.map((u) => fetch(u).then((r) => r.ok).catch(() => false)));
      return res.every(Boolean);
    }, bg.map((b) => b.replace(/^url\(["']?|["']?\)$/g, '')));
    check('subfolder: button art files load', bgLoaded);
    const a0 = s.audio;
    check('audio: nothing started before the first input', a0.unlocked === false && a0.played.length === 0, JSON.stringify({ unlocked: a0.unlocked, played: a0.played }));
    await page.keyboard.press('h');
    await page.keyboard.press('h');
    await page.waitForFunction(() => window.__gourd.snapshot().audio.decoded.length >= 16, { timeout: 10000 }).catch(() => {});
    const a1 = (await snap(page)).audio;
    check('audio: first input unlocks audio', a1.unlocked === true && a1.contextState === 'running', a1.contextState);
    check('audio: 16 sounds decoded (all except stamp_thud), none failed', a1.decoded.length === 16 && a1.failed.length === 0 && !a1.decoded.includes('stamp_thud'), JSON.stringify(a1.decoded));
    check('audio: OGG chosen where supported', a1.format === 'ogg', a1.format);
    check('audio: music loops decoded at 72 s and 64 s', a1.durations.music_game === 72 && a1.durations.music_title === 64, JSON.stringify(a1.durations));
    await sleep(300);
    const a2 = (await snap(page)).audio;
    check('audio: game music starts after unlock', a2.music === 'music_game' && a2.played.includes('music_game'), JSON.stringify(a2.played));
    const audioReqs = loaded.filter((u) => u.includes('/audio/'));
    check('subfolder: audio requested from /gourd-standard/audio/', audioReqs.length >= 16 && audioReqs.every((u) => u.startsWith(SUB + 'audio/')), audioReqs.length + ' requests');

    // Knock cue sound.
    await page.keyboard.press('1');
    await ready(page);
    await sleep(100);
    const a3 = (await snap(page)).audio;
    check('audio: knock result plays thunk or slosh', a3.played.includes('knock_thunk') || a3.played.includes('knock_slosh'), JSON.stringify(a3.played));

    // Mute actually silences: master gain goes to 0.
    await page.keyboard.press('m');
    await sleep(200);
    const m1 = (await snap(page)).audio;
    check('mute: M sets the master gain to 0', m1.muted === true && m1.masterGain < 0.01, 'gain ' + m1.masterGain);
    await page.keyboard.press('a');
    await sleep(700);
    const m2 = (await snap(page)).audio;
    check('mute: sounds triggered while muted still go through a silent master', m2.masterGain < 0.01 && (m2.played.includes('stamp_approve') || m2.played.includes('stamp_reject')), 'gain ' + m2.masterGain + ' ' + JSON.stringify(m2.played.slice(-3)));
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__gourd && window.__gourd.snapshot().phase === 'ready');
    await page.keyboard.press('h');
    await sleep(500);
    const m3 = (await snap(page)).audio;
    check('mute: saved mute is applied after reload', m3.muted === true && m3.masterGain !== null && m3.masterGain < 0.01, 'gain ' + m3.masterGain);
    await page.keyboard.press('m');
    await sleep(200);
    const m4 = (await snap(page)).audio;
    check('mute: unmuting restores the master gain', m4.muted === false && m4.masterGain > 0.9, 'gain ' + m4.masterGain);
    check('stamp_thud is never played (stamp_approve/stamp_reject used instead)', !m4.played.includes('stamp_thud'));
    check('assets: no console errors or failed requests (subfolder)', errors.length === 0, errors.join(' | '));
    await page.screenshot({ path: join(PREVIEWS, 'm4-gameplay-desktop.png') });
    await page.close();
  }

  // ---- Tutorial: day 1 guidance for every entry and the evening, keyboard only, following the prompts. ----
  {
    const { page, errors } = await open(ROOT + '?seed=123');
    const texts = [];
    let guidedLater = 0;
    for (let g = 0; g < 12; g++) {
      await ready(page);
      const s = await snap(page);
      if (s.phase === 'done') break;
      const t = await guide(page);
      texts.push(t);
      if (s.day === 1 && s.index >= 2 && /KNOCK/.test(t) && /APPROVE/.test(t) && /REJECT/.test(t)) guidedLater++;
      if (!s.used.knock) {
        await page.keyboard.press('1');
        await ready(page);
      }
      await stampCorrect(page, 123);
    }
    check('tutorial: every day 1 entry shows a prompt', texts.length === 6 && texts.every((t) => t.length > 0), JSON.stringify(texts.map((t) => t.slice(0, 30))));
    check('tutorial: entries 3-6 explain knock, approve and reject', guidedLater === 4, 'guided later entries ' + guidedLater);
    const end = await snap(page);
    check('tutorial: day 1 finished by following the prompts', end.phase === 'done' && end.day === 1, end.phase);
    const evening = await page.$eval('#shopNote', (el) => el.innerText);
    check('tutorial: day 1 evening explains the shop and Continue', end.runPhase === 'shop' && /Evening/.test(evening) && /Continue/.test(evening), evening);
    await page.screenshot({ path: join(PREVIEWS, 'm4-evening-shop-desktop.png') });
    check('tutorial: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  {
    const { page } = await open(ROOT + '?seed=123');
    await page.screenshot({ path: join(PREVIEWS, 'm4-tutorial-desktop.png') });
    await page.close();
    const ph = await open(ROOT + '?seed=123', { touch: true, width: 390, height: 844 });
    await ph.page.screenshot({ path: join(PREVIEWS, 'm4-gameplay-phone.png') });
    await ph.page.close();
  }

  // ---- M3 QA fixes ----
  for (const [w, h] of [[640, 360], [844, 390], [320, 568], [390, 844], [360, 640]]);
  for (const [w, h] of [[640, 360], [844, 390], [320, 568], [390, 844], [360, 640]]) {
    const { page } = await open(ROOT + '?seed=123', { touch: true, width: w, height: h });
    await finishDayCorrect(page, 123);
    const rects = await page.$$eval('#shopList button', (els) => els.map((e) => {
      const r = e.getBoundingClientRect();
      return { t: e.textContent.trim().slice(0, 14), w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    }));
    const small = rects.filter((q) => q.w < 47.5 || q.h < 47.5).map((q) => q.t);
    const offscreen = rects.filter((q) => q.top < -0.5 || q.bottom > h + 0.5 || q.left < -0.5 || q.right > w + 0.5).map((q) => q.t);
    check(`shop buttons >= 48x48 CSS px and on screen at ${w}x${h}`, rects.length === 5 && small.length === 0 && offscreen.length === 0, JSON.stringify({ small, offscreen, sizes: rects.map((q) => [Math.round(q.w), Math.round(q.h)]) }));
    if (w === 640) await page.screenshot({ path: join(PREVIEWS, 'm4-evening-shop-640x360.png') });
    await page.close();
  }

  // B while the lens is open.
  {
    const { page, errors } = await open(SUB + '?seed=123');
    await finishDayCorrect(page, 123);
    await nextDay(page);
    let tested = 0;
    for (let g = 0; g < 10; g++) {
      await ready(page);
      const s = await snap(page);
      if (s.phase === 'done') break;
      if (s.envelopeOffered && s.day >= 3) {
        // handled below on day 3
      }
      if (s.envelopeOffered) {
        await page.keyboard.press('3');
        await ready(page);
        const before = await snap(page);
        await page.keyboard.press('b');
        await sleep(150);
        const after = await snap(page);
        check('B does nothing while the lens is open', before.lensOpen && after.lensOpen && after.phase === 'ready' && after.envelopesTaken === before.envelopesTaken && after.results.length === before.results.length,
          JSON.stringify({ lens: after.lensOpen, phase: after.phase, env: after.envelopesTaken }));
        const hidden = await page.$eval('#envelope', (el) => getComputedStyle(el).visibility);
        check('envelope button hidden while the lens is open', hidden === 'hidden', hidden);
        await page.keyboard.press('3');
        await ready(page);
        const b2 = await snap(page);
        await page.keyboard.press('b');
        await page.waitForFunction((n) => { const t = window.__gourd.snapshot(); return t.results.length > n || t.phase === 'done'; }, { timeout: 8000 }, b2.results.length).catch(() => {});
        const a2 = await snap(page);
        check('B takes the envelope once the lens is closed', a2.envelopesTaken === b2.envelopesTaken + 1, b2.envelopesTaken + ' -> ' + a2.envelopesTaken);
        tested++;
        await sleep(100);
        continue;
      }
      await stampCorrect(page, 123);
    }
    check('lens/envelope: an envelope was offered and tested', tested >= 1, 'tested ' + tested);
    check('lens/envelope: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // Trust loss display clamped at 0.
  {
    const { page, errors } = await open(ROOT + '?seed=123');
    let guard = 0;
    while (guard++ < 60) {
      await ready(page);
      const s = await snap(page);
      if (s.runPhase === 'over') break;
      if (s.phase === 'done') { await nextDay(page); continue; }
      const w = wantOf(123, s);
      await page.keyboard.press(w === 'approve' ? 'r' : 'a');
      await page.waitForFunction((n) => { const t = window.__gourd.snapshot(); return t.results.length > n || t.phase === 'done'; }, { timeout: 8000 }, s.results.length);
      await sleep(60);
    }
    await sleep(200);
    const s = await snap(page);
    const text = await page.$eval('#results .panel', (el) => el.innerText);
    check('trust loss reached', s.outcome === 'lose' && s.loss === 'trust', s.outcome + ' ' + s.loss + ' trust ' + s.trust);
    check('trust loss screen never shows negative Trust', /Trust 0\b/.test(text) && !/Trust -/.test(text), text.replace(/\n/g, ' | ') + ' (actual trust ' + s.trust + ')');
    check('loss screen shows no ending', !/Blue Ribbon|Crooked|Still Employed/.test(text));
    const copyVisible = await page.$eval('#copyResult', (el) => el.getBoundingClientRect().height > 0);
    check('loss screen has the copy-as-text button', copyVisible);
    await page.screenshot({ path: join(PREVIEWS, 'm4-lose-trust.png') });
    check('trust loss: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // Clock bar stays left of BOOK at 640x360: compare HUD right edge with BOOK left edge.
  {
    const { page } = await open(ROOT + '?seed=123', { touch: true, width: 640, height: 360 });
    const book = await page.$eval('#rules', (el) => { const r = el.getBoundingClientRect(); return { left: r.left, bottom: r.bottom }; });
    const stage = await page.$eval('#stage', (el) => { const r = el.getBoundingClientRect(); return { left: r.left, width: r.width }; });
    const hudRight = await page.evaluate(() => window.__gourd.snapshot().hudRight);
    const scale = stage.width / 360;
    const bookLeftLogical = (book.left - stage.left) / scale;
    check('640x360: HUD stays left of BOOK', typeof hudRight === 'number' && hudRight <= bookLeftLogical + 0.5, 'hudRight ' + hudRight + ' bookLeft ' + bookLeftLogical.toFixed(1));
    await page.screenshot({ path: join(PREVIEWS, 'm4-landscape-640x360.png') });
    await page.close();
  }

  // ---- Result card on a win. ----
  {
    const ctx = browser.defaultBrowserContext();
    await ctx.overridePermissions(ROOT, ['clipboard-read', 'clipboard-write']).catch(() => {});
    const { page, errors } = await open(SUB + '?seed=123');
    for (let d = 1; d <= 5; d++) {
      await finishDayCorrect(page, 123);
      if (d < 5) await nextDay(page);
    }
    await sleep(200);
    const s = await snap(page);
    const text = await page.$eval('#results .panel', (el) => el.innerText);
    check('win: result card shows the ending, correct count and envelopes taken', s.outcome === 'win' && /Blue Ribbon Inspector/.test(text) && /Correct: 38 \/ 38/.test(text) && /Envelopes taken: 0/.test(text), text.replace(/\n/g, ' | '));
    const btn = await page.$eval('#copyResult', (el) => { const r = el.getBoundingClientRect(); return { h: r.height, w: r.width, t: el.textContent }; });
    check('win: copy-as-text button shown, at least 48 px tall', btn.h >= 47.5 && /Copy/.test(btn.t), JSON.stringify(btn));
    await page.screenshot({ path: join(PREVIEWS, 'm4-result-card.png') });
    const c = await page.$eval('#copyResult', (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.click(c.x, c.y);
    await sleep(300);
    const clip = await page.evaluate(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e));
    const status = await page.$eval('#copyStatus', (el) => el.innerText);
    check('copy button copies ending, correct count and envelopes taken', /Blue Ribbon Inspector/.test(clip) && /Correct: 38 \/ 38/.test(clip) && /Envelopes taken: 0/.test(clip), JSON.stringify(clip) + ' status ' + status);
    check('copy button confirms with Copied!', status === 'Copied!', status);
    const after = await snap(page);
    check('copy button does not restart the run', after.phase === 'done' && after.runPhase === 'over');
    check('result card: no console errors', errors.length === 0, errors.join(' | '));
    await page.close();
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
