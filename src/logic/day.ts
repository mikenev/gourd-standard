import {
  CORRECT_STAMP_COINS,
  DAY_SECONDS,
  FLIP_SECONDS,
  KNOCK_SECONDS,
  MAGNIFY_SECONDS,
  SCALE_SECONDS,
  SLIDE_IN_SECONDS,
  STAMP_SECONDS,
  STARTING_COINS,
  SWAB_SECONDS,
} from './constants';
import { amendmentForSeed, generateDay, type Cheat, type Entry, type Side } from './generate';
import type { Tool } from './clues';

export type Stamp = 'approve' | 'reject';
export type Phase = 'slide' | 'ready' | 'knock' | 'scale' | 'magnify' | 'flip' | 'swab' | 'stamp' | 'done';
export type Outcome = 'correct' | 'wrong' | 'unscored';

export interface EntryResult {
  index: number;
  outcome: Outcome;
  stamp: Stamp | null;
}

export interface DayState {
  seed: number;
  day: number;
  entries: Entry[];
  index: number;
  phase: Phase;
  /** Seconds spent in the current phase. */
  phaseTime: number;
  /** Seconds left on the day clock. */
  clock: number;
  paused: boolean;
  coins: number;
  knocked: boolean;
  scaled: boolean;
  swabbed: boolean;
  /** Magnify has finished at least once on this entry. */
  magnified: boolean;
  /** The lens is open (showing a side). */
  lensOpen: boolean;
  lensSide: Side;
  /** The back has been examined with a flip on this entry. */
  flipped: boolean;
  /** The tool whose result is shown large; card icons keep every used tool's result. */
  lastTool: Tool | null;
  pendingStamp: Stamp | null;
  results: EntryResult[];
  /** Why the day ended. */
  endReason: 'queue' | 'clock' | null;
  /** Day 5 only: the cheat that is legal today. */
  amendment: Cheat | null;
}

export const TOOL_PHASES: readonly Phase[] = ['knock', 'scale', 'magnify', 'flip', 'swab'];

export function isToolPhase(p: Phase): boolean {
  return TOOL_PHASES.includes(p);
}

export function createDay(seed: number, day = 1, coins = STARTING_COINS): DayState {
  return {
    seed,
    day,
    entries: generateDay(seed, day),
    index: 0,
    phase: 'slide',
    phaseTime: 0,
    clock: DAY_SECONDS,
    paused: false,
    coins,
    knocked: false,
    scaled: false,
    swabbed: false,
    magnified: false,
    lensOpen: false,
    lensSide: 'front',
    flipped: false,
    lastTool: null,
    pendingStamp: null,
    results: [],
    endReason: null,
    amendment: day === 5 ? amendmentForSeed(seed) : null,
  };
}

export function currentEntry(s: DayState): Entry | null {
  return s.phase === 'done' ? null : s.entries[s.index] ?? null;
}

/**
 * The correct stamp for an entry. Honest entries are approved; cheats are rejected,
 * except the day 5 amendment cheat, which is legal and must be approved.
 */
export function correctStamp(entry: Entry, amendment: Cheat | null = null): Stamp {
  if (entry.cheat === null) return 'approve';
  if (amendment !== null && entry.cheat === amendment) return 'approve';
  return 'reject';
}

export function isCorrect(entry: Entry, stamp: Stamp, amendment: Cheat | null = null): boolean {
  return correctStamp(entry, amendment) === stamp;
}

function acceptsInput(s: DayState): boolean {
  return !s.paused && s.phase === 'ready';
}

function startTool(s: DayState, phase: Phase): void {
  s.phase = phase;
  s.phaseTime = 0;
}

/** Start a knock. Returns true if the knock started. Input outside 'ready' is ignored, never queued. */
export function knock(s: DayState): boolean {
  if (!acceptsInput(s) || s.knocked || s.lensOpen) return false;
  s.lastTool = 'knock';
  startTool(s, 'knock');
  return true;
}

export function scale(s: DayState): boolean {
  if (!acceptsInput(s) || s.scaled || s.lensOpen) return false;
  s.lastTool = 'scale';
  startTool(s, 'scale');
  return true;
}

export function swab(s: DayState): boolean {
  if (!acceptsInput(s) || s.swabbed || s.lensOpen) return false;
  s.lastTool = 'swab';
  startTool(s, 'swab');
  return true;
}

/**
 * Magnify. First use takes 1.0 s and opens the lens on the front. After that, reopening a
 * closed lens is instant and shows the last examined side.
 */
export function magnify(s: DayState): boolean {
  if (!acceptsInput(s)) return false;
  if (s.lensOpen) {
    // Pressing magnify again while the lens is open closes it (instant), so the keyboard can close it.
    s.lensOpen = false;
    return true;
  }
  s.lastTool = 'magnify';
  if (s.magnified) {
    s.lensOpen = true;
    return true;
  }
  startTool(s, 'magnify');
  return true;
}

/** Flip the vegetable while the lens is open. Takes 1.0 s. */
export function flip(s: DayState): boolean {
  if (!acceptsInput(s) || !s.lensOpen) return false;
  startTool(s, 'flip');
  return true;
}

/** Close the lens. Instant. */
export function closeLens(s: DayState): boolean {
  if (!acceptsInput(s) || !s.lensOpen) return false;
  s.lensOpen = false;
  return true;
}

export function useTool(s: DayState, tool: Tool): boolean {
  switch (tool) {
    case 'knock': return knock(s);
    case 'scale': return scale(s);
    case 'magnify': return magnify(s);
    case 'swab': return swab(s);
  }
}

/** Stamp the current entry. Returns true if the stamp was accepted. */
export function stamp(s: DayState, which: Stamp): boolean {
  if (!acceptsInput(s)) return false;
  s.pendingStamp = which;
  s.phase = 'stamp';
  s.phaseTime = 0;
  return true;
}

export function setPaused(s: DayState, paused: boolean): void {
  if (s.phase === 'done') return;
  s.paused = paused;
}

function finishDay(s: DayState, reason: 'queue' | 'clock'): void {
  for (let i = s.results.length; i < s.entries.length; i++) {
    s.results.push({ index: i, outcome: 'unscored', stamp: null });
  }
  s.phase = 'done';
  s.endReason = reason;
  s.pendingStamp = null;
  s.lensOpen = false;
}

function resetEntryTools(s: DayState): void {
  s.knocked = false;
  s.scaled = false;
  s.swabbed = false;
  s.magnified = false;
  s.lensOpen = false;
  s.lensSide = 'front';
  s.flipped = false;
  s.lastTool = null;
}

function resolveStamp(s: DayState): void {
  const entry = s.entries[s.index];
  const which = s.pendingStamp!;
  const ok = isCorrect(entry, which, s.amendment);
  s.results.push({ index: s.index, outcome: ok ? 'correct' : 'wrong', stamp: which });
  if (ok) s.coins += CORRECT_STAMP_COINS;
  s.pendingStamp = null;
  if (s.index + 1 >= s.entries.length) {
    finishDay(s, 'queue');
    return;
  }
  if (s.clock <= EPS) {
    // The clock ran out during the stamp animation: the stamp still counts.
    finishDay(s, 'clock');
    return;
  }
  s.index += 1;
  resetEntryTools(s);
  s.phase = 'slide';
  s.phaseTime = 0;
}

const EPS = 1e-9;

function toolDuration(p: Phase): number {
  switch (p) {
    case 'slide': return SLIDE_IN_SECONDS;
    case 'knock': return KNOCK_SECONDS;
    case 'scale': return SCALE_SECONDS;
    case 'magnify': return MAGNIFY_SECONDS;
    case 'flip': return FLIP_SECONDS;
    case 'swab': return SWAB_SECONDS;
    default: return 0;
  }
}

function finishTool(s: DayState): void {
  switch (s.phase) {
    case 'knock': s.knocked = true; break;
    case 'scale': s.scaled = true; break;
    case 'swab': s.swabbed = true; break;
    case 'magnify':
      s.magnified = true;
      s.lensOpen = true;
      s.lensSide = 'front';
      break;
    case 'flip':
      s.lensSide = s.lensSide === 'front' ? 'back' : 'front';
      s.flipped = true;
      break;
  }
  s.phase = 'ready';
  s.phaseTime = 0;
}

/**
 * Advance the day by dt seconds. Handles phase transitions, including phases that
 * finish part-way through dt, so results do not depend on frame size.
 */
export function tick(s: DayState, dt: number): void {
  if (s.paused || dt <= 0) return;
  if ((s.phase as string) === 'done') return;
  let remaining = dt;
  let guard = 0;
  while (remaining > EPS && s.phase !== 'done' && guard++ < 16) {
    const clockWasRunning = s.clock > 0;
    const toClockEnd = clockWasRunning ? s.clock : Infinity;

    if (s.phase === 'slide' || isToolPhase(s.phase)) {
      const dur = toolDuration(s.phase);
      const toPhaseEnd = dur - s.phaseTime;
      const step = Math.min(remaining, toPhaseEnd, toClockEnd);
      s.phaseTime += step;
      if (clockWasRunning) s.clock = Math.max(0, s.clock - step);
      remaining -= step;
      if (clockWasRunning && s.clock <= EPS) {
        // Clock ended during a slide-in or tool animation: the entry is unscored.
        s.clock = 0;
        finishDay(s, 'clock');
        return;
      }
      if (s.phaseTime >= dur - EPS) {
        if (s.phase === 'slide') {
          s.phase = 'ready';
          s.phaseTime = 0;
        } else {
          finishTool(s);
        }
      }
      continue;
    }

    if (s.phase === 'stamp') {
      const toPhaseEnd = STAMP_SECONDS - s.phaseTime;
      const step = Math.min(remaining, toPhaseEnd);
      s.phaseTime += step;
      if (clockWasRunning) s.clock = Math.max(0, s.clock - step);
      remaining -= step;
      if (s.phaseTime >= STAMP_SECONDS - EPS) resolveStamp(s);
      continue;
    }

    // ready: waiting for the player. An open lens does not stop the clock.
    const step = Math.min(remaining, toClockEnd);
    s.phaseTime += step;
    if (clockWasRunning) s.clock = Math.max(0, s.clock - step);
    remaining -= step;
    if (clockWasRunning && s.clock <= EPS) {
      s.clock = 0;
      finishDay(s, 'clock');
      return;
    }
    if (!clockWasRunning) return;
  }
}

export interface DaySummary {
  correct: number;
  wrong: number;
  unscored: number;
  coins: number;
  earned: number;
  endReason: 'queue' | 'clock' | null;
}

export function summarize(s: DayState): DaySummary {
  const correct = s.results.filter((r) => r.outcome === 'correct').length;
  const wrong = s.results.filter((r) => r.outcome === 'wrong').length;
  const unscored = s.results.filter((r) => r.outcome === 'unscored').length;
  return { correct, wrong, unscored, coins: s.coins, earned: correct * CORRECT_STAMP_COINS, endReason: s.endReason };
}
