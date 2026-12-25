import './style.css';
import {
  closeLens,
  currentEntry,
  flip,
  setPaused,
  stamp,
  tick,
  useTool,
  summarize,
  type DayState,
  type Stamp,
} from './logic/day';
import { createRun, nextDay, recordDay, runTotals, type RunState } from './logic/run';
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
    <div id="legend">Tools: 1-4 &middot; Approve: A &middot; Reject: R &middot; Book: H &middot; Pause: P</div>
    <div id="guide" role="status" aria-live="polite"></div>
    <div id="rulebook" class="overlay sheet" role="dialog" aria-label="Rulebook"><div class="panel book">
      <h2>Rulebook <span id="bookDay"></span></h2>
      <p class="small">Reject a banned cheat. Approve honest entries.</p>
      <ul id="bookList"></ul>
      <p class="small" id="bookAmend"></p>
      <p class="small">The clock keeps running while the rulebook is open.</p>
      <button id="closeBook" type="button">Close (H)</button>
    </div></div>
    <div id="pauseOverlay" class="overlay" role="dialog" aria-label="Paused"><div class="panel"><h2>Paused</h2><p>The clock is stopped.</p><button id="resume" type="button">Resume (P)</button></div></div>
    <div id="results" class="overlay" role="dialog" aria-label="Results"><div class="panel">
      <h1>Gourd Standard</h1>
      <h2 id="resTitle">Day 1 results</h2>
      <p class="big" id="resCorrect"></p>
      <p id="resDetail"></p>
      <p id="resTotal"></p>
      <p id="resCoins"></p>
      <p id="resSeed"></p>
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

function restart() {
  run = createRun(seedInfo.seed);
  state = run.current;
  clueTime = 0;
  bookOpen = false;
}

function advance() {
  if (state.phase !== 'done') return;
  nextDay(run);
  if (!run.finished) {
    state = run.current;
    clueTime = 0;
  }
  bookOpen = false;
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
  const all = [...Object.values(toolBtns), approveBtn, rejectBtn, pauseBtn, rulesBtn, resumeBtn, againBtn, flipBtn, closeLensBtn, closeBookBtn];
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
  if (run.finished) restart();
  else advance();
});

window.addEventListener('keydown', (ev) => {
  if (ev.repeat) return;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return; // leave browser shortcuts alone
  const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  if (!playing()) {
    if (k === 'Enter') {
      ev.preventDefault();
      if (run.finished) restart();
      else advance();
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
  flipBtn.style.visibility = closeLensBtn.style.visibility = lensShown ? 'visible' : 'hidden';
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
    recordDay(run);
    const sum = summarize(state);
    const last = state.day >= 5;
    const title = last
      ? 'Run complete'
      : sum.endReason === 'clock' ? `Time is up! Day ${state.day}` : `Day ${state.day} complete`;
    setText('resTitle', title);
    setText('resCorrect', `Correct: ${sum.correct} / ${state.entries.length}`);
    setText('resDetail', `Wrong: ${sum.wrong}   ·   Not inspected: ${sum.unscored}`);
    if (last) {
      const t = runTotals(run);
      setText('resTotal', `Five days: ${t.correct} / ${t.entries} correct`);
    } else {
      setText('resTotal', '');
    }
    setText('resCoins', `Earned ${sum.earned} coins   ·   Total ${sum.coins} coins`);
    setText('resSeed', 'Seed ' + state.seed);
    const label = last ? 'Inspect again (Enter)' : `Next day: Day ${state.day + 1} (Enter)`;
    if (againBtn.textContent !== label) againBtn.textContent = label;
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
  draw(ctx, state, { clueTime, stampTime: state.phase === 'stamp' ? state.phaseTime : 0, scale: scale * dpr });
  syncDom();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
