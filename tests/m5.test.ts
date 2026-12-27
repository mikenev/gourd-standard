// M5 QA pass: generator and scoring across 1,000 seeds, clock-end rules, restart.
import { describe, expect, it } from 'vitest';
import { amendmentForSeed, generateDay, newCheatForDay } from '../src/logic/generate';
import { cheaterEnvelopeCount, cheatersForDay, ENTRIES_PER_DAY, honestEnvelopeCount, STARTING_COINS } from '../src/logic/constants';
import { correctStamp, createDay, knock, scale, stamp, tick, type DayState, type Stamp } from '../src/logic/day';
import { createRun, leaveShop, runTotals, settleDay } from '../src/logic/run';

const SEEDS = Array.from({ length: 1000 }, (_, i) => i);
const other = (s: Stamp): Stamp => (s === 'approve' ? 'reject' : 'approve');

function ready(s: DayState) {
  let guard = 0;
  while (s.phase !== 'ready' && s.phase !== 'done' && guard++ < 100) tick(s, 0.1);
}

/** Stamp one entry and let the stamp animation finish. */
function stampAndSettle(s: DayState, which: Stamp) {
  ready(s);
  stamp(s, which);
  tick(s, 0.5);
}

describe('M5 generator across 1,000 seeds', () => {
  it('entry counts, cheater counts, new cheat at least twice, envelopes as specified', () => {
    let days = 0;
    for (const seed of SEEDS) {
      for (let day = 1; day <= 5; day++) {
        const q = generateDay(seed, day);
        expect(q.length).toBe(ENTRIES_PER_DAY[day - 1]);
        const cheaters = q.filter((e) => e.cheat !== null);
        expect(cheaters.length).toBe(cheatersForDay(day));
        const fresh = newCheatForDay(day);
        if (fresh) expect(q.filter((e) => e.cheat === fresh).length).toBeGreaterThanOrEqual(2);
        const honest = q.length - cheaters.length;
        if (day === 1) expect(q.filter((e) => e.envelope).length).toBe(0);
        else {
          expect(q.filter((e) => e.envelope && e.cheat !== null).length).toBe(cheaterEnvelopeCount(cheaters.length, day));
          expect(q.filter((e) => e.envelope && e.cheat === null).length).toBe(honestEnvelopeCount(honest, day));
        }
        days++;
      }
    }
    expect(days).toBe(5000);
  });
});

describe('M5 scoring across 1,000 seeds', () => {
  it('every entry: the correct stamp scores correct and +10, the wrong stamp scores wrong and +0', () => {
    let entries = 0;
    let amended = 0;
    for (const seed of SEEDS) {
      for (let day = 1; day <= 5; day++) {
        const amendment = day === 5 ? amendmentForSeed(seed) : null;
        const q = generateDay(seed, day);
        for (let i = 0; i < q.length; i++) {
          const want = correctStamp(q[i], amendment);
          if (day === 5 && q[i].cheat !== null && q[i].cheat === amendment) {
            expect(want).toBe('approve');
            amended++;
          }
          for (const which of [want, other(want)]) {
            const s = createDay(seed, day);
            for (let k = 0; k < i; k++) stampAndSettle(s, correctStamp(s.entries[k], amendment));
            ready(s);
            expect(s.index).toBe(i);
            const before = s.coins;
            stampAndSettle(s, which);
            const r = s.results[i];
            if (which === want) {
              expect(r.outcome).toBe('correct');
              expect(s.coins).toBe(before + 10);
            } else {
              expect(r.outcome).toBe('wrong');
              expect(s.coins).toBe(before);
            }
          }
          entries++;
        }
      }
    }
    expect(entries).toBe(38000);
    expect(amended).toBeGreaterThan(0);
  });

  it('a perfect honest run scores 38/38 and 150 coins after rent on every seed; an all-wrong day 1 earns nothing', () => {
    for (const seed of SEEDS) {
      const run = createRun(seed);
      for (let day = 1; day <= 5; day++) {
        const s = run.current;
        while (s.phase !== 'done') {
          ready(s);
          if ((s.phase as string) === 'done') break;
          stampAndSettle(s, correctStamp(s.entries[s.index], s.amendment));
          if (run.eco.trust <= 0) break;
        }
        settleDay(run);
        if (day < 5) leaveShop(run);
      }
      expect(run.outcome).toBe('win');
      expect(run.ending).toBe('blueRibbon');
      expect(runTotals(run).correct).toBe(38);
      expect(run.coins).toBe(STARTING_COINS + 380 - 250);

      const d1 = createDay(seed, 1);
      while (d1.lost === null) {
        ready(d1);
        if ((d1.phase as string) === 'done') break;
        stampAndSettle(d1, other(correctStamp(d1.entries[d1.index], null)));
      }
      expect(d1.coins).toBe(STARTING_COINS);
      expect(d1.results.every((r) => r.outcome === 'wrong')).toBe(true);
    }
  });
});

describe('M5 clock end', () => {
  it('clock end during a stamp animation: the stamp counts (1,000 seeds, day 1)', () => {
    for (const seed of SEEDS) {
      const s = createDay(seed, 1);
      ready(s);
      const want = correctStamp(s.entries[0], null);
      s.clock = 0.2;
      stamp(s, want);
      tick(s, 0.5);
      expect(s.results[0].outcome).toBe('correct');
      expect(s.coins).toBe(STARTING_COINS + 10);
      expect(s.phase).toBe('done');
    }
  });
  it('clock end during a tool animation: the entry is unscored (knock and scale)', () => {
    for (const seed of SEEDS.slice(0, 200)) {
      const a = createDay(seed, 1);
      ready(a);
      a.clock = 0.3;
      knock(a);
      tick(a, 1.0);
      expect(a.phase).toBe('done');
      expect(a.results[0].outcome).toBe('unscored');
      expect(a.coins).toBe(STARTING_COINS);
      const b = createDay(seed, 2);
      ready(b);
      b.clock = 0.3;
      scale(b);
      tick(b, 1.5);
      expect(b.phase).toBe('done');
      expect(b.results[0].outcome).toBe('unscored');
    }
  });
});

describe('M5 restart', () => {
  it('a fresh run from the same seed starts at day 1 with starting coins, Trust 100, Heat 0, no upgrades or envelopes', () => {
    const run = createRun(77);
    const s = run.current;
    ready(s);
    stampAndSettle(s, correctStamp(s.entries[0], null));
    const again = createRun(77);
    expect(again.day).toBe(1);
    expect(again.coins).toBe(STARTING_COINS);
    expect(again.eco.trust).toBe(100);
    expect(again.eco.heat).toBe(0);
    expect(again.eco.upgrades).toEqual([]);
    expect(again.eco.envelopesTaken).toBe(0);
    expect(again.history).toEqual([]);
    expect(again.phase).toBe('play');
    expect(again.current.results).toEqual([]);
    expect(again.current.entries).toEqual(createDay(77, 1).entries);
  });
});
