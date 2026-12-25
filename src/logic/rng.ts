// Seeded RNG (mulberry32). Deterministic across browsers: only 32-bit integer maths.

export interface Rng {
  /** Next float in [0, 1). */
  next(): number;
  /** Integer in [0, n). */
  int(n: number): number;
  /** Fisher-Yates shuffle, returns a new array. */
  shuffle<T>(items: readonly T[]): T[];
}

export function hashSeed(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  return {
    next,
    int,
    shuffle<T>(items: readonly T[]): T[] {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

/** Seed from the URL (?seed=123). Missing or blank means a random seed. */
export function seedFromSearch(search: string, randomSeed: () => number): { seed: number; fromUrl: boolean } {
  const raw = new URLSearchParams(search).get('seed');
  if (raw === null || raw.trim() === '') return { seed: randomSeed() >>> 0, fromUrl: false };
  const t = raw.trim();
  if (/^[+-]?\d+$/.test(t)) return { seed: Number(t) >>> 0, fromUrl: true };
  return { seed: hashSeed(t), fromUrl: true };
}
