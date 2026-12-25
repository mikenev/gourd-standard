// A full 5-day run. Between days the player moves on to the next day (no rent or shop until M3).
import { LAST_DAY, STARTING_COINS } from './constants';
import { createDay, summarize, type DayState } from './day';

export interface DayRecord {
  day: number;
  correct: number;
  wrong: number;
  unscored: number;
  entries: number;
}

export interface RunState {
  seed: number;
  day: number;
  coins: number;
  current: DayState;
  history: DayRecord[];
  /** True once day 5 has ended and its results were left behind. */
  finished: boolean;
}

export function createRun(seed: number): RunState {
  return { seed, day: 1, coins: STARTING_COINS, current: createDay(seed, 1, STARTING_COINS), history: [], finished: false };
}

/** Record the finished day. */
export function recordDay(run: RunState): void {
  const s = run.current;
  if (s.phase !== 'done') return;
  if (run.history.some((h) => h.day === s.day)) return;
  const sum = summarize(s);
  run.history.push({ day: s.day, correct: sum.correct, wrong: sum.wrong, unscored: sum.unscored, entries: s.entries.length });
  run.coins = s.coins;
  if (s.day >= LAST_DAY) run.finished = true;
}

/** Move from a finished day to the next day, or finish the run after day 5. */
export function nextDay(run: RunState): void {
  if (run.current.phase !== 'done') return;
  recordDay(run);
  if (run.day >= LAST_DAY) {
    run.finished = true;
    return;
  }
  run.day += 1;
  run.current = createDay(run.seed, run.day, run.coins);
}

export function runTotals(run: RunState): { correct: number; wrong: number; unscored: number; entries: number } {
  const t = { correct: 0, wrong: 0, unscored: 0, entries: 0 };
  for (const h of run.history) {
    t.correct += h.correct;
    t.wrong += h.wrong;
    t.unscored += h.unscored;
    t.entries += h.entries;
  }
  return t;
}
