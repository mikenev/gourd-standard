import { createRng } from './rng';
import { ENTRIES_PER_DAY, cheaterEnvelopeCount, cheatersForDay, honestEnvelopeCount } from './constants';

export type Vegetable = 'pumpkin' | 'marrow' | 'beet' | 'onion';
export type Cheat = 'pumped' | 'rocks' | 'glued' | 'painted';
export type Side = 'front' | 'back';

export interface Grower {
  name: string;
  line: string;
}

export interface Entry {
  index: number;
  grower: Grower;
  vegetable: Vegetable;
  declaredWeight: number;
  /** null for an honest entry. */
  cheat: Cheat | null;
  /** True for the two guided day-1 entries. */
  guided: boolean;
  /** Scale reading in lb (one decimal). 10-25% over declared if rock-stuffed, else within 3%. */
  scaleWeight: number;
  /** Which side carries the glue seam for a glued entry (50/50); null otherwise. */
  glueSide: Side | null;
  /** The grower slides an envelope across with this entry (days 2-5 only). */
  envelope: boolean;
}

export const GROWERS: readonly Grower[] = [
  { name: 'Marge Pettibone', line: 'I sang to it nightly.' },
  { name: 'Otis Bramble', line: 'Grew it on well water and stubbornness.' },
  { name: 'Dot Halloway', line: 'My prize, fair and square.' },
  { name: 'Clem Rusk', line: 'Biggest one on the ridge, honest.' },
  { name: 'Pearl Wicket', line: 'The hens kept it company.' },
  { name: 'Amos Tully', line: 'Compost, moonlight, and patience.' },
  { name: 'Ivy Sutter', line: 'Do not tell my sister how big it got.' },
  { name: 'Ned Fairweather', line: 'Third year running, third ribbon hoped.' },
];

export const VEGETABLES: readonly Vegetable[] = ['pumpkin', 'marrow', 'beet', 'onion'];

export const CHEATS: readonly Cheat[] = ['pumped', 'rocks', 'glued', 'painted'];

/** Cheats that can appear on each day. */
export function cheatsForDay(day: number): readonly Cheat[] {
  if (day <= 1) return ['pumped'];
  if (day === 2) return ['pumped', 'rocks'];
  if (day === 3) return ['pumped', 'rocks', 'glued'];
  return CHEATS;
}

/** The cheat introduced on a day, or null on day 5 (amendment day). */
export function newCheatForDay(day: number): Cheat | null {
  if (day === 1) return 'pumped';
  if (day === 2) return 'rocks';
  if (day === 3) return 'glued';
  if (day === 4) return 'painted';
  return null;
}

export const ROCK_OVER_MIN = 0.1;
export const ROCK_OVER_MAX = 0.25;
export const HONEST_SCALE_TOLERANCE = 0.03;

function weightRange(v: Vegetable): [number, number] {
  return v === 'beet' || v === 'onion' ? [5, 40] : [20, 400];
}

/** Stream offsets keep each day's draws independent of how many days came before. */
function daySeed(seed: number, day: number): number {
  return (Math.imul(seed >>> 0, 0x9e3779b1) ^ Math.imul(day, 0x85ebca6b)) >>> 0;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/**
 * Scale reading. Rock-stuffed: 10-25% over declared. Otherwise within 3% of declared.
 * Chosen in tenths of a pound so the rounded value always stays inside its band.
 */
function scaleReading(rng: { next(): number }, declared: number, rocks: boolean): number {
  const lo = rocks ? declared * (1 + ROCK_OVER_MIN) : declared * (1 - HONEST_SCALE_TOLERANCE);
  const hi = rocks ? declared * (1 + ROCK_OVER_MAX) : declared * (1 + HONEST_SCALE_TOLERANCE);
  let loT = Math.ceil(lo * 10 - 1e-9);
  let hiT = Math.floor(hi * 10 + 1e-9);
  if (loT > hiT) {
    // Tiny declared weights: fall back to the nearest tenth inside the band.
    loT = hiT = Math.round(((lo + hi) / 2) * 10);
  }
  const t = loT + Math.floor(rng.next() * (hiT - loT + 1));
  return round1(t / 10);
}

/** Day 5 amendment: one of the four cheats, chosen by seed, is legal that day. */
export function amendmentForSeed(seed: number): Cheat {
  const rng = createRng(daySeed(seed, 50));
  return CHEATS[rng.int(CHEATS.length)];
}

export function generateDay(seed: number, day: number): Entry[] {
  const rng = createRng(daySeed(seed, day));
  const count = ENTRIES_PER_DAY[day - 1];
  const cheaters = cheatersForDay(day);
  const cheats: (Cheat | null)[] = [];

  if (day === 1) {
    // Guided first two: one honest and one water-pumped, in seeded order.
    const guided = rng.shuffle<Cheat | null>([null, 'pumped']);
    const restCheaters = cheaters - 1;
    const rest: (Cheat | null)[] = [];
    for (let i = 0; i < count - 2; i++) rest.push(i < restCheaters ? 'pumped' : null);
    cheats.push(...guided, ...rng.shuffle(rest));
  } else {
    const pool = cheatsForDay(day);
    const fresh = newCheatForDay(day);
    const picked: Cheat[] = [];
    // The day's new cheat appears at least twice (days 2-4).
    if (fresh) picked.push(fresh, fresh);
    while (picked.length < cheaters) picked.push(pool[rng.int(pool.length)]);
    const slots: (Cheat | null)[] = [...picked];
    while (slots.length < count) slots.push(null);
    cheats.push(...rng.shuffle(slots));
  }

  // Envelopes come from their own stream, so adding them leaves the M2 queues unchanged.
  const envelopes = envelopeFlags(seed, day, cheats);
  const growers = day === 5 ? dayFiveGrowers(seed, rng) : rng.shuffle(GROWERS);
  return cheats.map((cheat, i) => {
    const vegetable = VEGETABLES[rng.int(VEGETABLES.length)];
    const [lo, hi] = weightRange(vegetable);
    const declaredWeight = lo + rng.int(hi - lo + 1);
    const scaleWeight = scaleReading(rng, declaredWeight, cheat === 'rocks');
    const glueSide: Side | null = cheat === 'glued' ? (rng.next() < 0.5 ? 'front' : 'back') : null;
    return {
      index: i,
      grower: growers[i % growers.length],
      vegetable,
      declaredWeight,
      cheat,
      guided: day === 1 && i < 2,
      scaleWeight,
      glueSide,
      envelope: envelopes[i],
    };
  });
}

/** Compact description of a queue, handy for tests and debugging. */
export function queueSignature(entries: readonly Entry[]): string {
  return entries.map((e) => (e.cheat ?? 'honest')[0]).join('');
}

/**
 * Which entries offer an envelope. Days 2-5 only. Cheaters: round-half-up of 40%, at least 1.
 * Honest growers: round-half-up of 15%. Picked with a seeded shuffle of each group.
 */
export function envelopeFlags(seed: number, day: number, cheats: readonly (Cheat | null)[]): boolean[] {
  const flags = cheats.map(() => false);
  if (day < 2) return flags;
  const rng = createRng(daySeed(seed, 100 + day));
  const cheaterIdx = cheats.map((c, i) => (c !== null ? i : -1)).filter((i) => i >= 0);
  const honestIdx = cheats.map((c, i) => (c === null ? i : -1)).filter((i) => i >= 0);
  const nCheat = Math.min(cheaterIdx.length, cheaterEnvelopeCount(cheaterIdx.length, day));
  const nHonest = Math.min(honestIdx.length, honestEnvelopeCount(honestIdx.length, day));
  for (const i of rng.shuffle(cheaterIdx).slice(0, nCheat)) flags[i] = true;
  for (const i of rng.shuffle(honestIdx).slice(0, nHonest)) flags[i] = true;
  return flags;
}

/**
 * Day 5 has 9 entries and 8 growers. The first 8 are the usual seeded shuffle (same draws as
 * before), and the 9th is a returning grower from a separate stream, never the 8th grower again.
 */
function dayFiveGrowers(seed: number, rng: { shuffle<T>(a: readonly T[]): T[] }): Grower[] {
  const eight = rng.shuffle(GROWERS);
  const extra = createRng(daySeed(seed, 205));
  let pick = GROWERS[extra.int(GROWERS.length)];
  if (pick.name === eight[eight.length - 1].name) pick = GROWERS[(GROWERS.indexOf(pick) + 1) % GROWERS.length];
  return [...eight, pick];
}
