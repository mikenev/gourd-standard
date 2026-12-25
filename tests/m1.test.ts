import { describe, expect, it } from 'vitest';
import { generateDay, queueSignature } from '../src/logic/generate';
import { createRng, seedFromSearch } from '../src/logic/rng';
import {
  cheaterEnvelopeCount,
  cheatersForDay,
  honestEnvelopeCount,
  roundHalfUp,
  STARTING_COINS,
} from '../src/logic/constants';
import { correctStamp, createDay, knock, setPaused, stamp, summarize, tick, type DayState } from '../src/logic/day';

const SEEDS = Array.from({ length: 1000 }, (_, i) => i);

function settle(s: DayState) {
  // Let the slide-in finish.
  tick(s, 0.4);
}

function playCorrectly(s: DayState) {
  while (s.phase !== 'done') {
    if (s.phase === 'slide') tick(s, 0.4);
    else if (s.phase === 'ready') stamp(s, correctStamp(s.entries[s.index]));
    else tick(s, 0.5);
  }
}

describe('rng and seed', () => {
  it('same seed gives the same sequence', () => {
    const a = createRng(123);
    const b = createRng(123);
    for (let i = 0; i < 50; i++) expect(a.next()).toBe(b.next());
  });
  it('?seed=123 is used; no seed means a random one', () => {
    expect(seedFromSearch('?seed=123', () => 9)).toEqual({ seed: 123, fromUrl: true });
    expect(seedFromSearch('', () => 9)).toEqual({ seed: 9, fromUrl: false });
    expect(seedFromSearch('?seed=', () => 9)).toEqual({ seed: 9, fromUrl: false });
    expect(seedFromSearch('?seed=abc', () => 9).fromUrl).toBe(true);
  });
});

describe('generator', () => {
  it('same seed gives the same queue', () => {
    for (const seed of [0, 1, 123, 999, 2 ** 31]) {
      expect(generateDay(seed, 1)).toEqual(generateDay(seed, 1));
    }
  });
  it('different seeds vary the queue', () => {
    const sigs = new Set(SEEDS.map((s) => JSON.stringify(generateDay(s, 1))));
    expect(sigs.size).toBeGreaterThan(50);
    const orders = new Set(SEEDS.map((s) => queueSignature(generateDay(s, 1))));
    expect(orders.size).toBeGreaterThan(4);
  });
  it('day 1 has 6 entries with round(6 x 0.45) = 3 cheaters, water-pumped only', () => {
    expect(cheatersForDay(1)).toBe(3);
    for (const seed of SEEDS) {
      const q = generateDay(seed, 1);
      expect(q).toHaveLength(6);
      expect(q.filter((e) => e.cheat !== null)).toHaveLength(3);
      for (const e of q) expect(e.cheat === null || e.cheat === 'pumped').toBe(true);
    }
  });
  it('guided first two are one honest and one pumped, and both orders occur', () => {
    const firsts = new Set<string>();
    for (const seed of SEEDS) {
      const q = generateDay(seed, 1);
      expect(q[0].guided).toBe(true);
      expect(q[1].guided).toBe(true);
      expect(q.slice(2).every((e) => !e.guided)).toBe(true);
      const pair = [q[0].cheat, q[1].cheat];
      expect(pair.filter((c) => c === null)).toHaveLength(1);
      expect(pair.filter((c) => c === 'pumped')).toHaveLength(1);
      firsts.add(String(q[0].cheat));
    }
    expect(firsts.size).toBe(2);
  });
  it('declared weights are inside the stated ranges', () => {
    for (const seed of SEEDS) {
      for (const e of generateDay(seed, 1)) {
        const small = e.vegetable === 'beet' || e.vegetable === 'onion';
        expect(e.declaredWeight).toBeGreaterThanOrEqual(small ? 5 : 20);
        expect(e.declaredWeight).toBeLessThanOrEqual(small ? 40 : 400);
      }
    }
  });
});

describe('scoring', () => {
  it('starts with 20 coins', () => {
    expect(createDay(123).coins).toBe(STARTING_COINS);
    expect(STARTING_COINS).toBe(20);
  });
  it('correct stamp +10, wrong stamp +0', () => {
    const s = createDay(123);
    settle(s);
    const right = correctStamp(s.entries[0]);
    stamp(s, right);
    tick(s, 0.5);
    expect(s.coins).toBe(30);
    expect(s.results[0].outcome).toBe('correct');
    settle(s);
    const wrong = correctStamp(s.entries[1]) === 'approve' ? 'reject' : 'approve';
    stamp(s, wrong);
    tick(s, 0.5);
    expect(s.coins).toBe(30);
    expect(s.results[1].outcome).toBe('wrong');
  });
  it('all six correct gives 6/6 and 80 coins', () => {
    const s = createDay(123);
    playCorrectly(s);
    const sum = summarize(s);
    expect(sum).toMatchObject({ correct: 6, wrong: 0, unscored: 0, coins: 80, endReason: 'queue' });
  });
  it('all six wrong gives 0/6 and 20 coins', () => {
    const s = createDay(123);
    while (s.phase !== 'done') {
      if (s.phase === 'ready') stamp(s, correctStamp(s.entries[s.index]) === 'approve' ? 'reject' : 'approve');
      else tick(s, 0.5);
    }
    expect(summarize(s)).toMatchObject({ correct: 0, wrong: 6, coins: 20 });
  });
});

describe('input rules', () => {
  it('input during slide, knock or stamp is ignored and not queued', () => {
    const s = createDay(123);
    expect(s.phase).toBe('slide');
    expect(stamp(s, 'approve')).toBe(false);
    expect(knock(s)).toBe(false);
    tick(s, 0.4);
    expect(s.phase).toBe('ready');
    expect(knock(s)).toBe(true);
    expect(stamp(s, 'approve')).toBe(false); // during knock
    tick(s, 1.0);
    expect(s.knocked).toBe(true);
    expect(s.phase).toBe('ready');
    expect(knock(s)).toBe(false); // already knocked
  });
  it('a rapid double stamp does not stamp two entries', () => {
    const s = createDay(123);
    settle(s);
    expect(stamp(s, 'approve')).toBe(true);
    expect(stamp(s, 'approve')).toBe(false);
    tick(s, 0.5); // stamp resolves, next entry slides in
    expect(stamp(s, 'approve')).toBe(false); // during slide-in
    tick(s, 0.4);
    expect(s.results).toHaveLength(1);
    expect(s.index).toBe(1);
  });
  it('pause freezes the clock and blocks input', () => {
    const s = createDay(123);
    settle(s);
    setPaused(s, true);
    tick(s, 10);
    expect(s.clock).toBeCloseTo(89.6, 6);
    expect(stamp(s, 'approve')).toBe(false);
    setPaused(s, false);
    tick(s, 1);
    expect(s.clock).toBeCloseTo(88.6, 6);
  });
  it('results do not depend on frame size', () => {
    const a = createDay(5);
    const b = createDay(5);
    for (let i = 0; i < 900; i++) tick(a, 1 / 60);
    tick(b, 15);
    expect(a.clock).toBeCloseTo(b.clock, 6);
    expect(a.phase).toBe(b.phase);
  });
});

describe('clock end', () => {
  it('entries left when the clock ends are unscored and cost nothing', () => {
    const s = createDay(123);
    settle(s);
    stamp(s, correctStamp(s.entries[0]));
    tick(s, 0.5);
    tick(s, 100);
    expect(s.phase).toBe('done');
    expect(s.endReason).toBe('clock');
    expect(s.results.map((r) => r.outcome)).toEqual(['correct', 'unscored', 'unscored', 'unscored', 'unscored', 'unscored']);
    expect(s.coins).toBe(30);
  });
  it('clock end during a stamp animation: the stamp counts', () => {
    const s = createDay(123);
    settle(s);
    s.clock = 0.2;
    stamp(s, correctStamp(s.entries[0]));
    tick(s, 0.3); // clock hits 0 while stamping
    expect(s.phase).toBe('stamp');
    tick(s, 0.3); // stamp finishes
    expect(s.phase).toBe('done');
    expect(s.results[0].outcome).toBe('correct');
    expect(s.coins).toBe(30);
    expect(summarize(s).unscored).toBe(5);
  });
  it('clock end during a stamp animation: a wrong stamp also counts as wrong', () => {
    const s = createDay(123);
    settle(s);
    s.clock = 0.1;
    stamp(s, correctStamp(s.entries[0]) === 'approve' ? 'reject' : 'approve');
    tick(s, 0.6);
    expect(s.results[0].outcome).toBe('wrong');
    expect(s.phase).toBe('done');
  });
  it('clock end during a knock animation: the entry is unscored', () => {
    const s = createDay(123);
    settle(s);
    knock(s);
    s.clock = 0.5;
    tick(s, 0.6);
    expect(s.phase).toBe('done');
    expect(s.results[0].outcome).toBe('unscored');
    expect(s.coins).toBe(20);
  });
  it('clock end during a slide-in: the entry is unscored', () => {
    const s = createDay(123);
    s.clock = 0.2;
    tick(s, 0.3);
    expect(s.phase).toBe('done');
    expect(summarize(s).unscored).toBe(6);
  });
  it('clock runs during the guided entries', () => {
    const s = createDay(123);
    tick(s, 5);
    expect(s.index).toBe(0);
    expect(s.clock).toBeCloseTo(85, 6);
  });
});

describe('later-milestone constants (decisions)', () => {
  it('round half up', () => {
    expect(roundHalfUp(0.5)).toBe(1);
    expect(roundHalfUp(1.5)).toBe(2);
    expect(roundHalfUp(1.05)).toBe(1);
  });
  it('envelope counts use round-half-up; cheaters get at least 1 from day 2', () => {
    // day 2: 7 entries, 3 cheaters, 4 honest
    expect(cheaterEnvelopeCount(3, 2)).toBe(1);
    expect(honestEnvelopeCount(4, 2)).toBe(1); // 0.6 -> 1
    expect(honestEnvelopeCount(3, 3)).toBe(0); // 0.45 -> 0
    expect(honestEnvelopeCount(5, 4)).toBe(1); // 0.75 -> 1
    expect(cheaterEnvelopeCount(1, 3)).toBe(1);
    expect(cheaterEnvelopeCount(3, 1)).toBe(0);
  });
});
