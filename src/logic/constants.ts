// Tuning numbers from the design doc, plus the decisions recorded in DESIGN.md.

export const STARTING_COINS = 20;
export const DAY_SECONDS = 90;
export const SLIDE_IN_SECONDS = 0.4;
export const KNOCK_SECONDS = 1.0;
export const SCALE_SECONDS = 1.5;
export const MAGNIFY_SECONDS = 1.0;
export const FLIP_SECONDS = 1.0;
export const SWAB_SECONDS = 1.5;
export const LAST_DAY = 5;
export const STAMP_SECONDS = 0.5;
export const CORRECT_STAMP_COINS = 10;

export const ENTRIES_PER_DAY = [6, 7, 8, 8, 9] as const;
export const RENT_PER_DAY = [30, 40, 50, 60, 70] as const;
export const CHEATER_FRACTION = 0.45;

export const STARTING_TRUST = 100;
export const TRUST_APPROVE_BANNED = -20;
export const TRUST_REJECT_LEGAL = -15;

// Envelopes (days 2-5). Counts use round-half-up (see DESIGN.md).
export const CHEATER_ENVELOPE_FRACTION = 0.4;
export const HONEST_ENVELOPE_FRACTION = 0.15;
export const ENVELOPE_PAYOUT: Record<number, number> = { 2: 25, 3: 25, 4: 40, 5: 40 };
export const ENVELOPE_HEAT = 35;
export const HEAT_DAY_END_DECAY = 10;

/** Round half up (2.5 -> 3). Plain Math.round agrees for non-negative numbers; this is explicit. */
export function roundHalfUp(x: number): number {
  return Math.floor(x + 0.5);
}

export function cheatersForDay(day: number): number {
  return Math.round(ENTRIES_PER_DAY[day - 1] * CHEATER_FRACTION);
}

/** Envelopes offered by cheaters on a day: round-half-up of 40%, at least 1 from day 2. */
export function cheaterEnvelopeCount(cheaters: number, day: number): number {
  if (day < 2) return 0;
  return Math.max(1, roundHalfUp(cheaters * CHEATER_ENVELOPE_FRACTION));
}

/** Envelopes offered by honest growers: round-half-up of 15% (floor would always be 0 on days 2-5). */
export function honestEnvelopeCount(honest: number, day: number): number {
  if (day < 2) return 0;
  return roundHalfUp(honest * HONEST_ENVELOPE_FRACTION);
}
// Heat limits and decay.
export const HEAT_LOSE = 100;
export const HEAT_POKER_FACE_DECAY = 25;

// Upgrades: one purchase per evening, offered after days 1-4, each once per run.
export type UpgradeId = 'goodEar' | 'quickScale' | 'twinLens' | 'pokerFace';
export interface UpgradeInfo {
  id: UpgradeId;
  name: string;
  cost: number;
  text: string;
}
export const UPGRADES: readonly UpgradeInfo[] = [
  { id: 'goodEar', name: 'Good Ear', cost: 40, text: 'Knock takes 0.5 s' },
  { id: 'quickScale', name: 'Quick Scale', cost: 40, text: 'Scale takes 0.75 s' },
  { id: 'twinLens', name: 'Twin Lens', cost: 60, text: 'Both sides in 1.0 s, no flip' },
  { id: 'pokerFace', name: 'Poker Face', cost: 50, text: 'Heat falls 25 per day, not 10' },
];
export const GOOD_EAR_KNOCK_SECONDS = 0.5;
export const QUICK_SCALE_SECONDS = 0.75;
export const LAST_SHOP_DAY = 4;

// Endings (wins only).
export const BLUE_RIBBON_CORRECT = 34;
export const CROOKED_ENVELOPES = 3;
