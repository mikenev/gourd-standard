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
  STARTING_TRUST,
  SWAB_SECONDS,
  TRUST_APPROVE_BANNED,
  TRUST_REJECT_LEGAL,
  ENVELOPE_PAYOUT,
  ENVELOPE_HEAT,
  HEAT_LOSE,
  GOOD_EAR_KNOCK_SECONDS,
  QUICK_SCALE_SECONDS,
  type UpgradeId,
} from './constants';
import { amendmentForSeed, generateDay, type Cheat, type Entry, type Side } from './generate';
import type { Tool } from './clues';

export type Stamp = 'approve' | 'reject';
export type Phase = 'slide' | 'ready' | 'knock' | 'scale' | 'magnify' | 'flip' | 'swab' | 'stamp' | 'done';
export type Outcome = 'correct' | 'wrong' | 'unscored';

/** Economy carried across the days of a run. The day updates it as entries are stamped. */
export interface DayEconomy {
  trust: number;
  heat: number;
  envelopesTaken: number;
  upgrades: readonly UpgradeId[];
}

export function freshEconomy(): DayEconomy {
  return { trust: STARTING_TRUST, heat: 0, envelopesTaken: 0, upgrades: [] };
}

/** Why a day stopped early with an immediate loss, if it did. */
export type DayLoss = 'trust' | 'heat' | null;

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
  endReason: 'queue' | 'clock' | 'lost' | null;
  /** Day 5 only: the cheat that is legal today. */
  amendment: Cheat | null;
  /** Run economy (shared object with the run). */
  eco: DayEconomy;
  /** True while the pending stamp came from taking the envelope. */
  pendingBribe: boolean;
  /** Whether each stamped entry was settled with its envelope. */
  bribed: boolean[];
  /** Set when Trust hit 0 or Heat hit 100 during this day. */
  lost: DayLoss;
}

export const TOOL_PHASES: readonly Phase[] = ['knock', 'scale', 'magnify', 'flip', 'swab'];

export function isToolPhase(p: Phase): boolean {
  return TOOL_PHASES.includes(p);
}

export function createDay(seed: number, day = 1, coins = STARTING_COINS, eco: DayEconomy = freshEconomy()): DayState {
  return {
    eco,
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
    pendingBribe: false,
    bribed: [],
    lost: null,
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

/** True if the Twin Lens upgrade is owned (both sides shown, no flip). */
export function hasTwinLens(s: DayState): boolean {
  return s.eco.upgrades.includes('twinLens');
}

/** Flip the vegetable while the lens is open. Takes 1.0 s. */
export function flip(s: DayState): boolean {
  if (!acceptsInput(s) || !s.lensOpen || hasTwinLens(s)) return false;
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

/** True if the current entry offers an envelope that can be taken now. */
export function envelopeOffered(s: DayState): boolean {
  const e = currentEntry(s);
  return !!e && e.envelope && s.day >= 2;
}

/**
 * Take the envelope. Stamps APPROVE; the payout replaces the stamp fee and Heat rises by 35.
 * Returns true if it was accepted.
 */
export function takeEnvelope(s: DayState): boolean {
  if (!acceptsInput(s) || !envelopeOffered(s)) return false;
  s.pendingStamp = 'approve';
  s.pendingBribe = true;
  s.phase = 'stamp';
  s.phaseTime = 0;
  return true;
}

/** Stamp the current entry. Returns true if the stamp was accepted. */
export function stamp(s: DayState, which: Stamp): boolean {
  if (!acceptsInput(s)) return false;
  s.pendingStamp = which;
  s.pendingBribe = false;
  s.phase = 'stamp';
  s.phaseTime = 0;
  return true;
}

export function setPaused(s: DayState, paused: boolean): void {
  if (s.phase === 'done') return;
  s.paused = paused;
}

function finishDay(s: DayState, reason: 'queue' | 'clock' | 'lost'): void {
  for (let i = s.results.length; i < s.entries.length; i++) {
    s.results.push({ index: i, outcome: 'unscored', stamp: null });
  }
  s.phase = 'done';
  s.endReason = reason;
  s.pendingStamp = null;
  s.pendingBribe = false;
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
  const bribe = s.pendingBribe;
  const want = correctStamp(entry, s.amendment);
  // A bribed approval of a banned cheat does not count as correct.
  const ok = want === which;
  s.results.push({ index: s.index, outcome: ok ? 'correct' : 'wrong', stamp: which });
  s.bribed.push(bribe);
  if (bribe) {
    // The envelope payout replaces the stamp fee in every case. Trust is not reduced.
    s.coins += ENVELOPE_PAYOUT[s.day] ?? 0;
    s.eco.heat += ENVELOPE_HEAT;
    s.eco.envelopesTaken += 1;
  } else {
    if (ok) s.coins += CORRECT_STAMP_COINS;
    else if (which === 'approve') s.eco.trust += TRUST_APPROVE_BANNED;
    else s.eco.trust += TRUST_REJECT_LEGAL;
  }
  s.pendingStamp = null;
  s.pendingBribe = false;
  if (s.eco.trust <= 0) {
    s.lost = 'trust';
    finishDay(s, 'lost');
    return;
  }
  if (s.eco.heat >= HEAT_LOSE) {
    s.lost = 'heat';
    finishDay(s, 'lost');
    return;
  }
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

export function toolDuration(p: Phase, upgrades: readonly UpgradeId[] = []): number {
  switch (p) {
    case 'slide': return SLIDE_IN_SECONDS;
    case 'knock': return upgrades.includes('goodEar') ? GOOD_EAR_KNOCK_SECONDS : KNOCK_SECONDS;
    case 'scale': return upgrades.includes('quickScale') ? QUICK_SCALE_SECONDS : SCALE_SECONDS;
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
      // Twin Lens shows both sides at once, so the back counts as examined.
      if (s.eco.upgrades.includes('twinLens')) s.flipped = true;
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
      const dur = toolDuration(s.phase, s.eco.upgrades);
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
  endReason: 'queue' | 'clock' | 'lost' | null;
  bribed: number;
}

export function summarize(s: DayState): DaySummary {
  const correct = s.results.filter((r) => r.outcome === 'correct').length;
  const wrong = s.results.filter((r) => r.outcome === 'wrong').length;
  const unscored = s.results.filter((r) => r.outcome === 'unscored').length;
  const bribed = s.bribed.filter(Boolean).length;
  let earned = 0;
  s.results.forEach((r, i) => {
    if (s.bribed[i]) earned += ENVELOPE_PAYOUT[s.day] ?? 0;
    else if (r.outcome === 'correct') earned += CORRECT_STAMP_COINS;
  });
  return { correct, wrong, unscored, coins: s.coins, earned, endReason: s.endReason, bribed };
}
