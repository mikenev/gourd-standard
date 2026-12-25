import './style.css';
import {
  createDay,
  currentEntry,
  knock,
  setPaused,
  stamp,
  summarize,
  tick,
  type DayState,
  type Stamp,
} from './logic/day';
import { seedFromSearch } from './logic/rng';
import { draw, H, W } from './render/draw';

const app = document.getElementById('app')!;
app.innerHTML = `
  <div id="stage">
    <canvas id="scene" aria-label="Inspection table"></canvas>
    <button id="pause" type="button" aria-label="Pause">II</button>
    <button id="knock" type="button">KNOCK<span class="key">1</span></button>
    <button id="approve" type="button">APPROVE<span class="key">A</span></button>
    <button id="reject" type="button">REJECT<span class="key">R</span></button>
    <div id="guide" role="status" aria-live="polite"></div>
    <div id="pauseOverlay" class="overlay"><div class="panel"><h2>Paused</h2><p>The clock is stopped.</p><button id="resume" type="button">Resume (P)</button></div></div>
    <div id="results" class="overlay"><div class="panel">
      <h1>Gourd Standard</h1>
      <h2 id="resTitle">Day 1 results</h2>
      <p class="big" id="resCorrect"></p>
      <p id="resDetail"></p>
      <p id="resCoins"></p>
      <p id="resSeed"></p>
      <button id="again" type="button">Inspect again (Enter)</button>
    </div></div>
  </div>`;

const stage = document.getElementById('stage')!;
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const btn = (id: string) => document.getElementById(id) as HTMLButtonElement;
const knockBtn = btn('knock');
const approveBtn = btn('approve');
const rejectBtn = btn('reject');
const pauseBtn = btn('pause');
const resumeBtn = btn('resume');
const againBtn = btn('again');
const guide = document.getElementById('guide')!;
const pauseOverlay = document.getElementById('pauseOverlay')!;
const results = document.getElementById('results')!;

function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] >>> 0;
}

const seedInfo = seedFromSearch(location.search, randomSeed);
let state: DayState = createDay(seedInfo.seed, 1);
let clueTime = 0;
let scale = 1;

function restart() {
  state = createDay(seedInfo.seed, 1);
  clueTime = 0;
}

// ---- Layout: 360x640 logical stage, scaled to fit and centered. ----
function layout() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  scale = Math.min(vw / W, vh / H);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(W * scale * dpr);
  canvas.height = Math.round(H * scale * dpr);
  stage.style.transform = `translate(${(vw - W * scale) / 2}px, ${(vh - H * scale) / 2}px) scale(${scale})`;
  // Keep every button at least 48x48 CSS px even when the stage is scaled down.
  const minLogical = Math.ceil(48 / scale);
  for (const b of [knockBtn, approveBtn, rejectBtn, pauseBtn, resumeBtn, againBtn]) {
    b.style.minWidth = minLogical + 'px';
    b.style.minHeight = minLogical + 'px';
  }
}
window.addEventListener('resize', layout);
layout();

// ---- Input. Actions are applied immediately; anything during an animation is dropped. ----
function doKnock() {
  knock(state);
}
function doStamp(which: Stamp) {
  stamp(state, which);
}
function togglePause() {
  if (state.phase === 'done') return;
  setPaused(state, !state.paused);
}

function bindButton(b: HTMLButtonElement, action: () => void) {
  // click fires once for mouse, touch, pen and assistive tech. A pointer click only counts
  // if the press started on the same button (a press that started elsewhere
  // and was released here never sends pointerdown to it); keyboard/AT clicks have detail 0.
  let pressedHere = false;
  b.addEventListener('pointerdown', () => {
    pressedHere = true;
  });
  // Note: touch fires pointerleave right after pointerup, before click, so do not reset there.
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

bindButton(knockBtn, doKnock);
bindButton(approveBtn, doStamp.bind(null, 'approve'));
bindButton(rejectBtn, doStamp.bind(null, 'reject'));
bindButton(pauseBtn, togglePause);
bindButton(resumeBtn, () => setPaused(state, false));
bindButton(againBtn, () => {
  if (state.phase === 'done') restart();
});

window.addEventListener('keydown', (ev) => {
  if (ev.repeat) return;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return; // leave browser shortcuts alone
  const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  if (state.phase === 'done') {
    if (k === 'Enter') {
      ev.preventDefault();
      restart();
    }
    return;
  }
  if (k === 'p' || k === 'Escape') {
    ev.preventDefault();
    togglePause();
    return;
  }
  if (state.paused) return;
  const onButton = document.activeElement instanceof HTMLButtonElement;
  if ((k === 'Enter' || k === ' ') && !onButton) {
    // Stop a focused button from being activated by Enter/Space (Space would scroll otherwise).
    ev.preventDefault();
    return;
  }
  if (k === '1') doKnock();
  else if (k === 'a') doStamp('approve');
  else if (k === 'r') doStamp('reject');
});

// Block page scroll, pinch/double-tap zoom and the long-press menu.
document.addEventListener('contextmenu', (ev) => ev.preventDefault());
document.addEventListener('touchmove', (ev) => ev.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (ev) => ev.preventDefault());
// Double-tap zoom is blocked by touch-action: none on html, body and buttons.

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

function syncDom() {
  const done = state.phase === 'done';
  const busy = state.phase !== 'ready';
  knockBtn.disabled = done || state.paused || busy || state.knocked;
  approveBtn.disabled = done || state.paused || busy;
  rejectBtn.disabled = done || state.paused || busy;
  knockBtn.style.visibility = done ? 'hidden' : 'visible';
  approveBtn.style.visibility = done ? 'hidden' : 'visible';
  rejectBtn.style.visibility = done ? 'hidden' : 'visible';
  pauseBtn.style.visibility = done ? 'hidden' : 'visible';

  const g = state.paused ? '' : guideText();
  if (guide.innerHTML !== g) guide.innerHTML = g;
  guide.classList.toggle('on', g !== '');

  pauseOverlay.classList.toggle('on', state.paused && !done);
  results.classList.toggle('on', done);
  if (done) {
    const sum = summarize(state);
    const title = sum.endReason === 'clock' ? 'Time is up!' : 'Day 1 complete';
    setText('resTitle', title);
    setText('resCorrect', `Correct: ${sum.correct} / ${state.entries.length}`);
    setText('resDetail', `Wrong: ${sum.wrong}   ·   Not inspected: ${sum.unscored}`);
    setText('resCoins', `Earned ${sum.earned} coins   ·   Total ${sum.coins} coins`);
    setText('resSeed', 'Seed ' + state.seed);
  }
  document.body.dataset.phase = state.phase;
}

function setText(id: string, text: string) {
  const el = document.getElementById(id)!;
  if (el.textContent !== text) el.textContent = text;
}

// Read-only snapshot for automated browser checks.
(window as unknown as { __gourd: unknown }).__gourd = {
  snapshot() {
    return {
      seed: state.seed,
      seedFromUrl: seedInfo.fromUrl,
      day: state.day,
      phase: state.phase,
      index: state.index,
      clock: state.clock,
      paused: state.paused,
      knocked: state.knocked,
      coins: state.coins,
      endReason: state.endReason,
      queue: state.entries.map((e) => ({ cheat: e.cheat, guided: e.guided, grower: e.grower.name, vegetable: e.vegetable })),
      results: state.results.map((r) => ({ ...r })),
      summary: summarize(state),
    };
  },
};

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  const wasKnocked = state.knocked;
  tick(state, dt);
  if (state.knocked) clueTime += state.paused ? 0 : dt;
  if (!wasKnocked && state.knocked) clueTime = 0;
  if (!state.knocked) clueTime = 0;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  draw(ctx, state, { clueTime, stampTime: state.phase === 'stamp' ? state.phaseTime : 0, scale: scale * dpr });
  syncDom();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
