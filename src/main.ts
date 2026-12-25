import './style.css';
import {
  closeLens,
  currentEntry,
  envelopeOffered,
  hasTwinLens,
  takeEnvelope,
  flip,
  setPaused,
  stamp,
  tick,
  useTool,
  summarize,
  type DayState,
  type Stamp,
} from './logic/day';
import { buyUpgrade, createRun, leaveShop, runTotals, settleDay, ENDING_NAMES, type RunState } from './logic/run';
import { UPGRADES, type UpgradeId } from './logic/constants';
import { loadSave, storeSave } from './logic/storage';
import { seedFromSearch } from './logic/rng';
import { CHEATS, type Cheat } from './logic/generate';
import type { Tool } from './logic/clues';
import { CHEAT_NAMES, CHEAT_TOOL, draw, H, W } from './render/draw';

const app = document.getElementById('app')!;
app.innerHTML = `
  <div id="stage">
    <canvas id="scene" aria-label="Inspection table"></canvas>
    <button id="rules" type="button" aria-label="Rulebook">BOOK<span class="key">H</span></button>
    <button id="pause" type="button" aria-label="Pause">II</button>
    <button id="knock" type="button" data-tool="knock">KNOCK<span class="key">1</span></button>
    <button id="scale" type="button" data-tool="scale">SCALE<span class="key">2</span></button>
    <button id="magnify" type="button" data-tool="magnify">LENS<span class="key">3</span></button>
    <button id="swab" type="button" data-tool="swab">SWAB<span class="key">4</span></button>
    <button id="flip" type="button">FLIP<span class="key">F</span></button>
    <button id="closeLens" type="button" aria-label="Close lens">CLOSE<span class="key">3</span></button>
    <button id="approve" type="button">APPROVE<span class="key">A</span></button>
    <button id="reject" type="button">REJECT<span class="key">R</span></button>
    <button id="envelope" type="button" aria-label="Take envelope">ENVELOPE<span class="key">B</span><span class="pay" id="envPay"></span></button>
    <div id="legend">1-4 tools &middot; A approve &middot; R reject &middot; B envelope &middot; H book &middot; P pause</div>
    <div id="guide" role="status" aria-live="polite"></div>
    <div id="rulebook" class="overlay sheet" role="dialog" aria-label="Rulebook"><div class="panel book">
      <h2>Rulebook <span id="bookDay"></span></h2>
      <p class="small">Reject a banned cheat. Approve honest entries.</p>
      <ul id="bookList"></ul>
      <p class="small" id="bookAmend"></p>
      <p class="small">The clock keeps running while the rulebook is open.</p>
      <button id="closeBook" type="button">Close (H)</button>
    </div></div>
    <div id="pauseOverlay" class="overlay" role="dialog" aria-label="Paused"><div class="panel"><h2>Paused</h2><p>The clock is stopped.</p><button id="resume" type="button">Resume (P)</button><button id="mute" type="button" aria-label="Mute">Sound: on (M)</button></div></div>
    <div id="results" class="overlay" role="dialog" aria-label="Results"><div class="panel">
      <h1>Gourd Standard</h1>
      <h2 id="resTitle">Day 1 results</h2>
      <p class="big" id="resCorrect"></p>
      <p id="resDetail"></p>
      <p id="resTotal"></p>
      <p id="resCoins"></p>
      <p id="resEcon"></p>
      <p id="resRent"></p>
      <p id="resSeed"></p>
      <div id="shop" aria-label="Shop">
        <p class="small" id="shopNote">Shop: one upgrade per evening. Arrows and Enter, or tap.</p>
        <div id="shopList"></div>
      </div>
      <p class="small" id="resSaved"></p>
      <button id="again" type="button">Next day (Enter)</button>
    </div></div>
  </div>`;

const stage = document.getElementById('stage')!;
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const btn = (id: string) => document.getElementById(id) as HTMLButtonElement;
const toolBtns: Record<Tool, HTMLButtonElement> = {
  knock: btn('knock'),
  scale: btn('scale'),
  magnify: btn('magnify'),
  swab: btn('swab'),
};
const approveBtn = btn('approve');
const rejectBtn = btn('reject');
const pauseBtn = btn('pause');
const rulesBtn = btn('rules');
const resumeBtn = btn('resume');
const againBtn = btn('again');
const flipBtn = btn('flip');
const closeLensBtn = btn('closeLens');
const closeBookBtn = btn('closeBook');
const envelopeBtn = btn('envelope');
const muteBtn = btn('mute');
const shopList = document.getElementById('shopList')!;
const guide = document.getElementById('guide')!;
const legend = document.getElementById('legend')!;
const pauseOverlay = document.getElementById('pauseOverlay')!;
const results = document.getElementById('results')!;
const rulebook = document.getElementById('rulebook')!;
const bookList = document.getElementById('bookList')!;

function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] >>> 0;
}

const seedInfo = seedFromSearch(location.search, randomSeed);
let run: RunState = createRun(seedInfo.seed);
let state: DayState = run.current;
let clueTime = 0;
let scale = 1;
let bookOpen = false;
const save = loadSave();
let muted = save.muted;
/** Shop selection index: 0-3 upgrades, 4 = continue. */
let shopSel = 4;
let shopHtml = '';
let savedThisRun = false;
/** Downward shift for the card when the top buttons grow tall (set by layout). */
let topShift = 0;

function setMuted(m: boolean) {
  muted = m;
  save.muted = m;
  storeSave(save);
}

function restart() {
  run = createRun(seedInfo.seed);
  state = run.current;
  clueTime = 0;
  bookOpen = false;
  shopSel = 4;
  savedThisRun = false;
}

/** Continue from the evening shop to the next day. */
function advance() {
  if (run.phase !== 'shop') return;
  leaveShop(run);
  state = run.current;
  clueTime = 0;
  bookOpen = false;
  shopSel = 4;
}

function buy(id: UpgradeId) {
  if (run.phase !== 'shop') return;
  buyUpgrade(run, id);
}

/** Called when a day has ended: settle rent once, and save records once the run is over. */
function settleIfDone() {
  if (state.phase !== 'done') return;
  if (run.phase === 'play') settleDay(run);
  if (run.phase === 'over' && !savedThisRun) {
    savedThisRun = true;
    const t = runTotals(run);
    if (t.correct > save.bestCorrect) save.bestCorrect = t.correct;
    if (run.ending && !save.endings.includes(run.ending)) save.endings.push(run.ending);
    storeSave(save);
  }
}

// ---- Layout: 360x640 logical stage, scaled to fit and centered. ----
let laidOutDpr = 0;
let laidOutW = 0;
let laidOutH = 0;
function layout() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  laidOutDpr = window.devicePixelRatio || 1;
  laidOutW = vw;
  laidOutH = vh;
  scale = Math.min(vw / W, vh / H);
  if (!(scale > 0)) scale = 1;
  const dpr = Math.min(laidOutDpr, 3);
  canvas.width = Math.round(W * scale * dpr);
  canvas.height = Math.round(H * scale * dpr);
  stage.style.transform = `translate(${(vw - W * scale) / 2}px, ${(vh - H * scale) / 2}px) scale(${scale})`;
  // Keep every button at least 48x48 CSS px even when the stage is scaled down.
  const minLogical = Math.ceil(48 / scale);
  const all = [...Object.values(toolBtns), approveBtn, rejectBtn, pauseBtn, rulesBtn, resumeBtn, againBtn, flipBtn, closeLensBtn, closeBookBtn, envelopeBtn, muteBtn];
  for (const b of all) {
    b.style.minWidth = minLogical + 'px';
    b.style.minHeight = minLogical + 'px';
  }
  // Rows are stacked from the bottom with gaps that survive the 48 px minimum growth
  // on short landscape screens.
  const legendH = 22;
  const legendTop = H - 4 - legendH;
  const stampH = Math.max(56, minLogical);
  const toolH = Math.max(50, minLogical);
  const stampTop = legendTop - 4 - stampH;
  const toolTop = stampTop - 6 - toolH;
  approveBtn.style.top = rejectBtn.style.top = stampTop + 'px';
  approveBtn.style.height = rejectBtn.style.height = stampH + 'px';
  for (const b of [...Object.values(toolBtns), flipBtn, closeLensBtn]) {
    b.style.top = toolTop + 'px';
    b.style.height = toolH + 'px';
  }
  legend.style.top = legendTop + 'px';
  // BOOK sits left of pause, far enough that both can grow to the 48 px minimum.
  rulesBtn.style.right = 6 + Math.max(52, minLogical) + 6 + 'px';
  // SOUND sits under BOOK, top-left area is used by the meters, so it goes under pause.
  // When the top buttons grow past the card top, push the card and banner down.
  const topBtnBottom = 6 + Math.max(48, minLogical);
  topShift = Math.max(0, topBtnBottom + 4 - 76);
  // Envelope sits above the tool row, right side.
  envelopeBtn.style.top = toolTop - 6 - Math.max(50, minLogical) + 'px';
  envelopeBtn.style.height = Math.max(50, minLogical) + 'px';
  // Guided prompt sits above the tool row.
  guide.style.top = Math.max(150, toolTop - 6 - 78) + 'px';
}
window.addEventListener('resize', layout);
layout();

// ---- Input. Actions are applied immediately; anything during an animation is dropped. ----
function playing(): boolean {
  return state.phase !== 'done' && !run.finished;
}
function doTool(tool: Tool) {
  if (!playing() || bookOpen) return;
  useTool(state, tool);
}
function doStamp(which: Stamp) {
  if (!playing() || bookOpen) return;
  stamp(state, which);
}
function doEnvelope() {
  if (!playing() || bookOpen) return;
  takeEnvelope(state);
}
function doFlip() {
  if (!playing() || bookOpen) return;
  flip(state);
}
function doCloseLens() {
  if (!playing() || bookOpen) return;
  closeLens(state);
}
function toggleBook() {
  if (!playing() || state.paused) return;
  bookOpen = !bookOpen;
}
function togglePause() {
  if (!playing()) return;
  setPaused(state, !state.paused);
}

function bindButton(b: HTMLButtonElement, action: () => void) {
  // click fires once for mouse, touch, pen and assistive tech. A pointer click only counts
  // if the press started on the same button; keyboard/AT clicks have detail 0.
  let pressedHere = false;
  b.addEventListener('pointerdown', () => {
    pressedHere = true;
  });
  b.addEventListener('pointercancel', () => {
    pressedHere = false;
  });
  b.addEventListener('click', (ev) => {
    ev.preventDefault();
    const pointerClick = ev.detail > 0;
    const ok = !pointerClick || pressedHere;
    pressedHere = false;
    if (ok) action();
  });
}

for (const [tool, b] of Object.entries(toolBtns) as [Tool, HTMLButtonElement][]) bindButton(b, () => doTool(tool));
bindButton(approveBtn, () => doStamp('approve'));
bindButton(rejectBtn, () => doStamp('reject'));
bindButton(pauseBtn, togglePause);
bindButton(rulesBtn, toggleBook);
bindButton(closeBookBtn, () => {
  bookOpen = false;
});
bindButton(flipBtn, doFlip);
bindButton(closeLensBtn, doCloseLens);
bindButton(resumeBtn, () => setPaused(state, false));
bindButton(againBtn, () => {
  if (run.phase === 'over') restart();
  else advance();
});
bindButton(envelopeBtn, doEnvelope);
bindButton(muteBtn, () => setMuted(!muted));

shopList.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest('button');
  if (!b) return;
  const id = b.dataset.upgrade as UpgradeId | undefined;
  if (id) {
    shopSel = UPGRADES.findIndex((u) => u.id === id);
    buy(id);
  } else if (b.dataset.continue) {
    advance();
  }
});

window.addEventListener('keydown', (ev) => {
  if (ev.repeat) return;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return; // leave browser shortcuts alone
  const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  if (k === 'm') {
    setMuted(!muted);
    return;
  }
  if (!playing()) {
    if (run.phase === 'over') {
      if (k === 'Enter') {
        ev.preventDefault();
        restart();
      }
      return;
    }
    if (run.phase === 'shop') {
      const n = UPGRADES.length + 1;
      if (k === 'ArrowDown' || k === 'ArrowRight') {
        ev.preventDefault();
        shopSel = (shopSel + 1) % n;
      } else if (k === 'ArrowUp' || k === 'ArrowLeft') {
        ev.preventDefault();
        shopSel = (shopSel + n - 1) % n;
      } else if (k === 'Enter') {
        ev.preventDefault();
        if (shopSel < UPGRADES.length) buy(UPGRADES[shopSel].id);
        else advance();
      }
    }
    return;
  }
  if (k === 'p' || k === 'Escape') {
    ev.preventDefault();
    if (k === 'Escape' && bookOpen && !state.paused) {
      bookOpen = false;
      return;
    }
    togglePause();
    return;
  }
  if (state.paused) return;
  if (k === 'h') {
    ev.preventDefault();
    toggleBook();
    return;
  }
  const onButton = document.activeElement instanceof HTMLButtonElement;
  if ((k === 'Enter' || k === ' ') && onButton) return; // let a focused button activate
  if (k === 'Enter' || k === ' ') {
    ev.preventDefault();
    return;
  }
  if (bookOpen) return;
  if (k === '1') doTool('knock');
  else if (k === '2') doTool('scale');
  else if (k === '3') doTool('magnify');
  else if (k === '4') doTool('swab');
  else if (k === 'f') doFlip();
  else if (k === 'b') doEnvelope();
  else if (k === 'a') doStamp('approve');
  else if (k === 'r') doStamp('reject');
});

// Block page scroll, pinch/double-tap zoom and the long-press menu.
document.addEventListener('contextmenu', (ev) => ev.preventDefault());
document.addEventListener('touchmove', (ev) => ev.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (ev) => ev.preventDefault());

// Tab blur pauses.
window.addEventListener('blur', () => setPaused(state, true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(state, true);
});

// ---- Guided prompts for the first two day-1 entries. ----
function guideText(): string {
  const e = currentEntry(state);
  if (!e || !e.guided || state.day !== 1) return '';
  const n = `<b>Training ${state.index + 1} of 2.</b> `;
  if (!state.knocked) {
    return n + 'Knock on the vegetable (KNOCK button, key 1 or tap) and watch the rings.';
  }
  if (e.cheat === 'pumped') {
    return n + 'Wavy rings and a SLOSH: this one is water-pumped. Stamp <b>REJECT</b> (R).';
  }
  return n + 'Straight rings and a THUNK: this one is honest. Stamp <b>APPROVE</b> (A).';
}

function renderBook() {
  const day = state.day;
  const intro: Record<Cheat, number> = { pumped: 1, rocks: 2, glued: 3, painted: 4 };
  setText('bookDay', '- Day ' + day);
  const html = CHEATS.map((c) => {
    const known = intro[c] <= day;
    const legal = day === 5 && state.amendment === c;
    const cls = legal ? 'legal' : known ? 'banned' : 'unknown';
    const note = !known ? 'not yet seen' : legal ? 'LEGAL today: approve' : 'banned: reject';
    return `<li class="${cls}"><span class="nm">${CHEAT_NAMES[c]}</span> <span class="tl">${known ? CHEAT_TOOL[c] : ''}</span><span class="nt">${note}</span></li>`;
  }).join('');
  if (bookList.innerHTML !== html) bookList.innerHTML = html;
  setText('bookAmend', day === 5 && state.amendment ? `Amendment: ${CHEAT_NAMES[state.amendment]} is legal today and must be APPROVED.` : '');
}

function syncDom() {
  const done = state.phase === 'done';
  const busy = state.phase !== 'ready';
  const blocked = done || state.paused || busy || bookOpen;
  const used: Record<Tool, boolean> = { knock: state.knocked, scale: state.scaled, magnify: false, swab: state.swabbed };
  for (const [tool, b] of Object.entries(toolBtns) as [Tool, HTMLButtonElement][]) {
    b.disabled = blocked || used[tool] || (tool === 'magnify' && state.lensOpen);
    b.style.visibility = done || state.lensOpen ? 'hidden' : 'visible';
  }
  approveBtn.disabled = rejectBtn.disabled = blocked;
  approveBtn.style.visibility = rejectBtn.style.visibility = done ? 'hidden' : 'visible';
  pauseBtn.style.visibility = rulesBtn.style.visibility = done ? 'hidden' : 'visible';
  rulesBtn.disabled = done || state.paused;
  const lensShown = state.lensOpen && !done && state.phase !== 'stamp';
  const twin = hasTwinLens(state);
  flipBtn.style.visibility = lensShown && !twin ? 'visible' : 'hidden';
  closeLensBtn.style.visibility = lensShown ? 'visible' : 'hidden';
  if (twin) closeLensBtn.style.left = '115px';
  else closeLensBtn.style.left = '';
  const envShown = !done && envelopeOffered(state) && !state.lensOpen;
  envelopeBtn.style.visibility = envShown ? 'visible' : 'hidden';
  envelopeBtn.disabled = blocked || !envShown;
  if (envShown) setText('envPay', '+' + (state.day <= 3 ? 25 : 40));
  muteBtn.style.visibility = 'visible';
  const muteLabel = muted ? 'Sound: muted (M)' : 'Sound: on (M)';
  if (muteBtn.textContent !== muteLabel) muteBtn.textContent = muteLabel;
  const lensReady = lensShown && state.phase === 'ready' && !state.paused && !bookOpen;
  flipBtn.disabled = closeLensBtn.disabled = !lensReady;
  const guided = !!currentEntry(state)?.guided && state.day === 1;
  legend.style.visibility = done || guided ? 'hidden' : 'visible';

  const g = state.paused || bookOpen ? '' : guideText();
  if (guide.innerHTML !== g) guide.innerHTML = g;
  guide.classList.toggle('on', g !== '');

  pauseOverlay.classList.toggle('on', state.paused && !done);
  rulebook.classList.toggle('on', bookOpen && !state.paused && !done);
  if (bookOpen) renderBook();
  results.classList.toggle('on', done);
  if (done) {
    settleIfDone();
    renderEvening();
  }
  document.body.dataset.phase = state.phase;
  document.body.dataset.day = String(state.day);
}

function setText(id: string, text: string) {
  const el = document.getElementById(id)!;
  if (el.textContent !== text) el.textContent = text;
}

// Read-only view for automated browser checks. It shows only what is on screen:
// no upcoming entries and no hidden cheat status.
(window as unknown as { __gourd: unknown }).__gourd = {
  snapshot() {
    const e = currentEntry(state);
    return {
      seed: state.seed,
      seedFromUrl: seedInfo.fromUrl,
      day: state.day,
      phase: state.phase,
      index: state.index,
      entryCount: state.entries.length,
      clock: state.clock,
      paused: state.paused,
      bookOpen,
      lensOpen: state.lensOpen,
      lensSide: state.lensSide,
      used: { knock: state.knocked, scale: state.scaled, magnify: state.magnified, swab: state.swabbed, flip: state.flipped },
      lastTool: state.lastTool,
      coins: state.coins,
      endReason: state.endReason,
      finished: run.finished,
      amendment: state.amendment,
      current: e ? { grower: e.grower.name, vegetable: e.vegetable, declaredWeight: e.declaredWeight, guided: e.guided } : null,
      results: state.results.map((r) => ({ ...r })),
      summary: summarize(state),
      history: run.history.map((h) => ({ ...h })),
      envelopeOffered: envelopeOffered(state) && state.phase !== 'done',
      trust: run.eco.trust,
      heat: run.eco.heat,
      envelopesTaken: run.eco.envelopesTaken,
      upgrades: [...run.eco.upgrades],
      runPhase: run.phase,
      outcome: run.outcome,
      loss: run.loss,
      ending: run.ending,
      runCoins: run.coins,
      muted,
      evenings: run.evenings.map((e) => ({ ...e })),
    };
  },
};

let last = performance.now();
let clueStamp = '';
function frame(now: number) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  // Display scaling can change without a resize event (moving between monitors, browser zoom).
  if ((window.devicePixelRatio || 1) !== laidOutDpr || window.innerWidth !== laidOutW || window.innerHeight !== laidOutH) layout();
  tick(state, dt);
  const key = `${state.day}:${state.index}:${state.lastTool}:${state.lensSide}:${state.knocked}${state.scaled}${state.swabbed}${state.magnified}`;
  if (key !== clueStamp) {
    clueStamp = key;
    clueTime = 0;
  }
  if (!state.paused) clueTime += dt;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  draw(ctx, state, {
    clueTime,
    stampTime: state.phase === 'stamp' ? state.phaseTime : 0,
    scale: scale * dpr,
    trust: run.eco.trust,
    heat: run.eco.heat,
    twinLens: hasTwinLens(state),
    topShift,
  });
  syncDom();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);


const LOSS_TEXT: Record<string, string> = {
  trust: 'Trust fell to 0. The fair board dismissed you.',
  heat: 'Heat reached 100. The sheriff closed your booth.',
  rent: 'Not enough coins for the booth rent.',
};

function renderEvening() {
  const sum = summarize(state);
  const t = runTotals(run);
  const ev = run.evenings.find((e) => e.day === state.day);
  const shop = document.getElementById('shop')!;
  let label = '';
  if (run.phase === 'over' && run.outcome === 'lose') {
    setText('resTitle', 'Run over');
    setText('resCorrect', LOSS_TEXT[run.loss ?? ''] ?? 'Run over');
    setText('resDetail', 'Day ' + state.day + ': ' + sum.correct + ' / ' + state.entries.length + ' correct');
    setText('resTotal', 'Run: ' + t.correct + ' / ' + t.entries + ' correct · Envelopes taken: ' + run.eco.envelopesTaken);
    setText('resEcon', 'Trust ' + run.eco.trust + ' · Heat ' + run.eco.heat);
    setText('resRent', ev && !ev.paid ? 'Rent ' + ev.rent + ' · You had ' + ev.coinsBefore + ' coins' : '');
    setText('resCoins', 'Coins: ' + run.coins);
    label = 'Inspect again (Enter)';
  } else if (run.phase === 'over') {
    setText('resTitle', run.ending ? ENDING_NAMES[run.ending] : 'Run complete');
    setText('resCorrect', 'Correct: ' + t.correct + ' / ' + t.entries);
    setText('resDetail', 'Envelopes taken: ' + run.eco.envelopesTaken);
    setText('resTotal', ev ? 'Day 5 rent ' + ev.rent + ' paid' : '');
    setText('resEcon', 'Trust ' + run.eco.trust + ' · Heat ' + run.eco.heat);
    setText('resRent', '');
    setText('resCoins', 'Coins: ' + run.coins);
    label = 'Inspect again (Enter)';
  } else {
    setText('resTitle', sum.endReason === 'clock' ? 'Time is up! Day ' + state.day : 'Day ' + state.day + ' complete');
    setText('resCorrect', 'Correct: ' + sum.correct + ' / ' + state.entries.length);
    setText('resDetail', 'Wrong: ' + sum.wrong + ' · Not inspected: ' + sum.unscored + ' · Envelopes: ' + sum.bribed);
    setText('resTotal', '');
    setText('resCoins', 'Earned ' + sum.earned + ' coins · Had ' + (ev ? ev.coinsBefore : sum.coins) + ' coins');
    setText('resEcon', ev ? 'Heat ' + ev.heatBefore + ' → ' + ev.heatAfter + ' · Trust ' + run.eco.trust : '');
    setText('resRent', ev ? 'Rent ' + ev.rent + ' paid · Coins left ' + ev.coinsAfter : '');
    label = 'Continue (Enter)';
  }
  setText('resSeed', 'Seed ' + state.seed);
  const over = run.phase === 'over';
  setText('resSaved', over ? 'Best correct: ' + save.bestCorrect + ' · Endings seen: ' + save.endings.length + ' / 3' : '');
  shop.style.display = run.phase === 'shop' ? 'block' : 'none';
  if (run.phase === 'shop') renderShop();
  againBtn.style.display = run.phase === 'shop' ? 'none' : '';
  if (againBtn.textContent !== label && label) againBtn.textContent = label;
  results.dataset.phase = run.phase;
  results.dataset.outcome = run.outcome ?? '';
  results.dataset.ending = run.ending ?? '';
  results.dataset.loss = run.loss ?? '';
}

function renderShop() {
  const parts = UPGRADES.map((u, i) => {
    const owned = run.eco.upgrades.includes(u.id);
    const dis = owned || run.boughtTonight || run.coins < u.cost;
    const tag = owned ? 'owned' : run.coins < u.cost && !run.boughtTonight ? 'need coins' : '';
    return '<button type="button" class="shopItem' + (i === shopSel ? ' sel' : '') + '" data-upgrade="' + u.id + '"' + (dis ? ' disabled' : '') + '>' +
      '<span>' + u.name + ' · ' + u.cost + '</span><small>' + u.text + (tag ? ' · ' + tag : '') + '</small></button>';
  });
  parts.push('<button type="button" class="shopItem cont' + (shopSel === UPGRADES.length ? ' sel' : '') + '" data-continue="1">Continue to Day ' + (state.day + 1) + '</button>');
  const html = parts.join('');
  // Compare against our own last string: the browser normalizes innerHTML, so comparing
  // with it could rebuild the buttons every frame and swallow clicks.
  if (shopHtml !== html) {
    shopHtml = html;
    shopList.innerHTML = html;
  }
  setText('shopNote', run.boughtTonight ? 'Upgrade bought. Continue to the next day.' : 'Shop: one upgrade per evening. Arrows and Enter, or tap.');
}
