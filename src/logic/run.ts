// A full 5-day run: days, evening rent, the shop, losses and endings.
import {
  HEAT_DAY_END_DECAY,
  HEAT_POKER_FACE_DECAY,
  LAST_DAY,
  LAST_SHOP_DAY,
  RENT_PER_DAY,
  STARTING_COINS,
  UPGRADES,
  BLUE_RIBBON_CORRECT,
  CROOKED_ENVELOPES,
  type UpgradeId,
} from './constants';
import { createDay, freshEconomy, summarize, type DayEconomy, type DayLoss, type DayState } from './day';

export interface DayRecord {
  day: number;
  correct: number;
  wrong: number;
  unscored: number;
  entries: number;
  bribed: number;
}

/**
 * play: a day is in progress (or just ended and not yet settled).
 * shop: rent was paid after days 1-4; the evening shop is open.
 * over: the run ended, by a loss or by paying rent after day 5.
 */
export type RunPhase = 'play' | 'shop' | 'over';
export type LossReason = 'trust' | 'heat' | 'rent';
export type Ending = 'blueRibbon' | 'crooked' | 'employed';

export const ENDING_NAMES: Record<Ending, string> = {
  blueRibbon: 'Blue Ribbon Inspector',
  crooked: 'Comfortably Crooked',
  employed: 'Still Employed',
};

export interface EveningRecord {
  day: number;
  heatBefore: number;
  heatAfter: number;
  rent: number;
  coinsBefore: number;
  coinsAfter: number;
  paid: boolean;
}

export interface RunState {
  seed: number;
  day: number;
  coins: number;
  eco: DayEconomy;
  current: DayState;
  history: DayRecord[];
  evenings: EveningRecord[];
  phase: RunPhase;
  /** True once the run is over (kept for M2 callers). */
  finished: boolean;
  outcome: 'win' | 'lose' | null;
  loss: LossReason | null;
  /** Set only on a win. */
  ending: Ending | null;
  boughtTonight: boolean;
}

export function createRun(seed: number): RunState {
  const eco = freshEconomy();
  return {
    seed,
    day: 1,
    coins: STARTING_COINS,
    eco,
    current: createDay(seed, 1, STARTING_COINS, eco),
    history: [],
    evenings: [],
    phase: 'play',
    finished: false,
    outcome: null,
    loss: null,
    ending: null,
    boughtTonight: false,
  };
}

export function rentFor(day: number): number {
  return RENT_PER_DAY[day - 1];
}

export function heatDecay(eco: DayEconomy): number {
  return eco.upgrades.includes('pokerFace') ? HEAT_POKER_FACE_DECAY : HEAT_DAY_END_DECAY;
}

/** Record the finished day. */
export function recordDay(run: RunState): void {
  const s = run.current;
  if (s.phase !== 'done') return;
  if (run.history.some((h) => h.day === s.day)) return;
  const sum = summarize(s);
  run.history.push({ day: s.day, correct: sum.correct, wrong: sum.wrong, unscored: sum.unscored, entries: s.entries.length, bribed: sum.bribed });
  run.coins = s.coins;
}

function lose(run: RunState, reason: LossReason): void {
  run.phase = 'over';
  run.finished = true;
  run.outcome = 'lose';
  run.loss = reason;
  run.ending = null;
}

export function endingFor(correct: number, envelopes: number): Ending {
  if (envelopes === 0 && correct >= BLUE_RIBBON_CORRECT) return 'blueRibbon';
  if (envelopes >= CROOKED_ENVELOPES) return 'crooked';
  return 'employed';
}

/**
 * Settle a finished day: an immediate loss (Trust 0 or Heat 100) ends the run; otherwise
 * Heat falls, rent is paid, and the run goes to the shop, the next day, or a win.
 * Idempotent: calling it again after settling does nothing.
 */
export function settleDay(run: RunState): void {
  const s = run.current;
  if (run.phase !== 'play' || s.phase !== 'done') return;
  if (run.evenings.some((e) => e.day === s.day)) return;
  recordDay(run);
  const lost: DayLoss = s.lost;
  if (lost) {
    lose(run, lost);
    return;
  }
  const heatBefore = run.eco.heat;
  run.eco.heat = Math.max(0, heatBefore - heatDecay(run.eco));
  const rent = rentFor(s.day);
  const coinsBefore = run.coins;
  const paid = coinsBefore >= rent;
  if (paid) run.coins = coinsBefore - rent;
  run.evenings.push({ day: s.day, heatBefore, heatAfter: run.eco.heat, rent, coinsBefore, coinsAfter: run.coins, paid });
  s.coins = run.coins;
  if (!paid) {
    lose(run, 'rent');
    return;
  }
  if (s.day >= LAST_DAY) {
    run.phase = 'over';
    run.finished = true;
    run.outcome = 'win';
    const t = runTotals(run);
    run.ending = endingFor(t.correct, run.eco.envelopesTaken);
    return;
  }
  run.phase = s.day <= LAST_SHOP_DAY ? 'shop' : 'play';
  run.boughtTonight = false;
}

export type BuyResult = 'bought' | 'closed' | 'owned' | 'poor' | 'already-bought';

export function shopOpen(run: RunState): boolean {
  return run.phase === 'shop';
}

export function buyUpgrade(run: RunState, id: UpgradeId): BuyResult {
  if (run.phase !== 'shop') return 'closed';
  if (run.boughtTonight) return 'already-bought';
  if (run.eco.upgrades.includes(id)) return 'owned';
  const info = UPGRADES.find((u) => u.id === id)!;
  if (run.coins < info.cost) return 'poor';
  run.coins -= info.cost;
  run.eco.upgrades = [...run.eco.upgrades, id];
  run.boughtTonight = true;
  return 'bought';
}

/** Leave the shop and start the next day. */
export function leaveShop(run: RunState): void {
  if (run.phase !== 'shop') return;
  run.day += 1;
  run.current = createDay(run.seed, run.day, run.coins, run.eco);
  run.phase = 'play';
  run.boughtTonight = false;
}

/**
 * M2 behaviour, kept for the M2 run test: record the day and move straight to the next
 * day without the evening (no rent, no shop). The game itself uses settleDay/leaveShop.
 */
export function nextDay(run: RunState): void {
  if (run.current.phase !== 'done') return;
  recordDay(run);
  if (run.day >= LAST_DAY) {
    run.finished = true;
    return;
  }
  run.day += 1;
  run.current = createDay(run.seed, run.day, run.coins, run.eco);
}

export function runTotals(run: RunState): { correct: number; wrong: number; unscored: number; entries: number; bribed: number } {
  const t = { correct: 0, wrong: 0, unscored: 0, entries: 0, bribed: 0 };
  for (const h of run.history) {
    t.correct += h.correct;
    t.wrong += h.wrong;
    t.unscored += h.unscored;
    t.entries += h.entries;
    t.bribed += h.bribed;
  }
  return t;
}
