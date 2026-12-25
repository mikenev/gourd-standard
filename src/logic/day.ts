import {
  CORRECT_STAMP_COINS,
  DAY_SECONDS,
  KNOCK_SECONDS,
  SLIDE_IN_SECONDS,
  STAMP_SECONDS,
  STARTING_COINS,
} from './constants';
import { generateDay, type Entry } from './generate';

export type Stamp = 'approve' | 'reject';
export type Phase = 'slide' | 'ready' | 'knock' | 'stamp' | 'done';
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
  pendingStamp: Stamp | null;
  results: EntryResult[];
  /** Why the day ended. */
  endReason: 'queue' | 'clock' | null;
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
    pendingStamp: null,
    results: [],
    endReason: null,
  };
}

export function currentEntry(s: DayState): Entry | null {
  return s.phase === 'done' ? null : s.entries[s.index] ?? null;
}

/** The correct stamp for an entry on this day (day 5 amendment arrives in M2). */
export function correctStamp(entry: Entry): Stamp {
  return entry.cheat === null ? 'approve' : 'reject';
}

export function isCorrect(entry: Entry, stamp: Stamp): boolean {
  return correctStamp(entry) === stamp;
}

function acceptsInput(s: DayState): boolean {
  return !s.paused && s.phase === 'ready';
}

/** Start a knock. Returns true if the knock started. Input outside 'ready' is ignored, never queued. */
export function knock(s: DayState): boolean {
  if (!acceptsInput(s) || s.knocked) return false;
  s.phase = 'knock';
  s.phaseTime = 0;
  return true;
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
}

function resolveStamp(s: DayState): void {
  const entry = s.entries[s.index];
  const which = s.pendingStamp!;
  const ok = isCorrect(entry, which);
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
  if (s.index + 1 >= s.entries.length) {
    finishDay(s, 'queue');
    return;
  }
  s.index += 1;
  s.knocked = false;
  s.phase = 'slide';
  s.phaseTime = 0;
}

const EPS = 1e-9;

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

    if (s.phase === 'slide' || s.phase === 'knock') {
      const dur = s.phase === 'slide' ? SLIDE_IN_SECONDS : KNOCK_SECONDS;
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
        if (s.phase === 'knock') s.knocked = true;
        s.phase = 'ready';
        s.phaseTime = 0;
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

    // ready: waiting for the player.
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
