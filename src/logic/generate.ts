import { createRng } from './rng';
import { ENTRIES_PER_DAY, cheatersForDay } from './constants';

export type Vegetable = 'pumpkin' | 'marrow' | 'beet' | 'onion';
export type Cheat = 'pumped' | 'rocks' | 'glued' | 'painted';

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

function weightRange(v: Vegetable): [number, number] {
  return v === 'beet' || v === 'onion' ? [5, 40] : [20, 400];
}

/** Stream offsets keep each day's draws independent of how many days came before. */
function daySeed(seed: number, day: number): number {
  return (Math.imul(seed >>> 0, 0x9e3779b1) ^ Math.imul(day, 0x85ebca6b)) >>> 0;
}

export function generateDay(seed: number, day: number): Entry[] {
  const rng = createRng(daySeed(seed, day));
  const count = ENTRIES_PER_DAY[day - 1];
  const cheaters = cheatersForDay(day);
  const cheats: (Cheat | null)[] = [];

  let guided: (Cheat | null)[] = [];
  if (day === 1) {
    // Guided first two: one honest and one water-pumped, in seeded order.
    guided = rng.shuffle<Cheat | null>([null, 'pumped']);
    const restCheaters = cheaters - 1;
    const rest: (Cheat | null)[] = [];
    for (let i = 0; i < count - 2; i++) rest.push(i < restCheaters ? 'pumped' : null);
    cheats.push(...guided, ...rng.shuffle(rest));
  } else {
    // Later days: only water-pumped exists until M2 adds the other cheats.
    for (let i = 0; i < count; i++) cheats.push(i < cheaters ? 'pumped' : null);
    const shuffled = rng.shuffle(cheats);
    cheats.splice(0, cheats.length, ...shuffled);
  }

  const growers = rng.shuffle(GROWERS);
  return cheats.map((cheat, i) => {
    const vegetable = VEGETABLES[rng.int(VEGETABLES.length)];
    const [lo, hi] = weightRange(vegetable);
    const declaredWeight = lo + rng.int(hi - lo + 1);
    return {
      index: i,
      grower: growers[i % growers.length],
      vegetable,
      declaredWeight,
      cheat,
      guided: day === 1 && i < 2,
    };
  });
}

/** Compact description of a queue, handy for tests and debugging. */
export function queueSignature(entries: readonly Entry[]): string {
  return entries.map((e) => (e.cheat ?? 'honest')[0]).join('');
}
