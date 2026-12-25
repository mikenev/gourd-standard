import { describe, expect, it } from 'vitest';
import {
  amendmentForSeed,
  cheatsForDay,
  generateDay,
  newCheatForDay,
  HONEST_SCALE_TOLERANCE,
  ROCK_OVER_MAX,
  ROCK_OVER_MIN,
  type Cheat,
} from '../src/logic/generate';
import { knockClue, magnifyClue, scaleClue, showsCheat, swabClue, TOOL_FOR_CHEAT } from '../src/logic/clues';
import { cheatersForDay, ENTRIES_PER_DAY } from '../src/logic/constants';
import {
  closeLens,
  correctStamp,
  createDay,
  flip,
  knock,
  magnify,
  scale,
  stamp,
  summarize,
  swab,
  tick,
  type DayState,
} from '../src/logic/day';
import { createRun, nextDay, recordDay, runTotals } from '../src/logic/run';

const SEEDS = Array.from({ length: 1000 }, (_, i) => i);

function settle(s: DayState) {
  tick(s, 0.4);
}

describe('M2 generator over 1,000 seeds', () => {
  it('days have 6, 7, 8, 8, 9 entries and round(entries x 0.45) cheaters', () => {
    expect([...ENTRIES_PER_DAY]).toEqual([6, 7, 8, 8, 9]);
    expect([1, 2, 3, 4, 5].map(cheatersForDay)).toEqual([3, 3, 4, 4, 4]);
    for (const seed of SEEDS) {
      for (let day = 1; day <= 5; day++) {
        const q = generateDay(seed, day);
        expect(q).toHaveLength(ENTRIES_PER_DAY[day - 1]);
        expect(q.filter((e) => e.cheat !== null)).toHaveLength(cheatersForDay(day));
      }
    }
  });

  it('each cheater has exactly one cheat from those introduced so far', () => {
    for (const seed of SEEDS) {
      for (let day = 1; day <= 5; day++) {
        const allowed = cheatsForDay(day);
        for (const e of generateDay(seed, day)) {
          if (e.cheat !== null) expect(allowed).toContain(e.cheat);
        }
      }
    }
    expect(cheatsForDay(1)).toEqual(['pumped']);
    expect(cheatsForDay(2)).toEqual(['pumped', 'rocks']);
    expect(cheatsForDay(3)).toEqual(['pumped', 'rocks', 'glued']);
    expect(cheatsForDay(4)).toEqual(['pumped', 'rocks', 'glued', 'painted']);
  });

  it("the day's new cheat appears at least twice on days 1-4", () => {
    for (const seed of SEEDS) {
      for (let day = 1; day <= 4; day++) {
        const fresh = newCheatForDay(day)!;
        expect(generateDay(seed, day).filter((e) => e.cheat === fresh).length).toBeGreaterThanOrEqual(2);
      }
    }
    expect(newCheatForDay(5)).toBeNull();
  });

  it('declared weights are inside the stated ranges', () => {
    for (const seed of SEEDS) {
      for (let day = 1; day <= 5; day++) {
        for (const e of generateDay(seed, day)) {
          const small = e.vegetable === 'beet' || e.vegetable === 'onion';
          expect(e.declaredWeight).toBeGreaterThanOrEqual(small ? 5 : 20);
          expect(e.declaredWeight).toBeLessThanOrEqual(small ? 40 : 400);
        }
      }
    }
  });

  it('scale readings: rock-stuffed 10-25% over declared, everything else within 3%', () => {
    for (const seed of SEEDS) {
      for (let day = 1; day <= 5; day++) {
        for (const e of generateDay(seed, day)) {
          const ratio = e.scaleWeight / e.declaredWeight - 1;
          if (e.cheat === 'rocks') {
            expect(ratio).toBeGreaterThanOrEqual(ROCK_OVER_MIN - 1e-9);
            expect(ratio).toBeLessThanOrEqual(ROCK_OVER_MAX + 1e-9);
          } else {
            expect(Math.abs(ratio)).toBeLessThanOrEqual(HONEST_SCALE_TOLERANCE + 1e-9);
          }
        }
      }
    }
  });

  it('no false clues: each cheat shows only on its own tool, honest entries show none', () => {
    for (const seed of SEEDS) {
      for (let day = 1; day <= 5; day++) {
        for (const e of generateDay(seed, day)) {
          const clues = {
            knock: showsCheat(knockClue(e)),
            scale: showsCheat(scaleClue(e)),
            magnify: showsCheat(magnifyClue(e, 'front')) || showsCheat(magnifyClue(e, 'back')),
            swab: showsCheat(swabClue(e)),
          };
          for (const [tool, shown] of Object.entries(clues)) {
            const expected = e.cheat !== null && TOOL_FOR_CHEAT[e.cheat] === tool;
            expect(shown, `seed ${seed} day ${day} entry ${e.index} ${e.cheat} via ${tool}`).toBe(expected);
          }
          if (e.cheat === 'glued') {
            // Seam on exactly one side.
            expect(magnifyClue(e, 'front').seam !== magnifyClue(e, 'back').seam).toBe(true);
          } else {
            expect(e.glueSide).toBeNull();
          }
        }
      }
    }
  });

  it('glue seam side is 50/50 across seeds', () => {
    let front = 0;
    let back = 0;
    for (const seed of SEEDS) {
      for (let day = 3; day <= 5; day++) {
        for (const e of generateDay(seed, day)) {
          if (e.glueSide === 'front') front++;
          if (e.glueSide === 'back') back++;
        }
      }
    }
    expect(front).toBeGreaterThan(0);
    expect(back).toBeGreaterThan(0);
    expect(front / (front + back)).toBeGreaterThan(0.4);
    expect(front / (front + back)).toBeLessThan(0.6);
  });

  it('same seed reproduces the whole 5-day run; the amendment is one of the four cheats', () => {
    const seen = new Set<Cheat>();
    for (const seed of SEEDS) {
      for (let day = 1; day <= 5; day++) expect(generateDay(seed, day)).toEqual(generateDay(seed, day));
      const a = amendmentForSeed(seed);
      expect(['pumped', 'rocks', 'glued', 'painted']).toContain(a);
      expect(amendmentForSeed(seed)).toBe(a);
      seen.add(a);
      expect(createDay(seed, 5).amendment).toBe(a);
      expect(createDay(seed, 4).amendment).toBeNull();
    }
    expect(seen.size).toBe(4);
  });
});

describe('tools', () => {
  it('tool timings: knock 1.0, scale 1.5, magnify 1.0, flip 1.0, swab 1.5', () => {
    const cases: [(s: DayState) => boolean, string, number][] = [
      [knock, 'knock', 1.0],
      [scale, 'scale', 1.5],
      [magnify, 'magnify', 1.0],
      [swab, 'swab', 1.5],
    ];
    for (const [use, phase, dur] of cases) {
      const s = createDay(7);
      settle(s);
      expect(use(s)).toBe(true);
      expect(s.phase).toBe(phase);
      tick(s, dur - 0.05);
      expect(s.phase).toBe(phase);
      tick(s, 0.06);
      expect(s.phase).toBe('ready');
    }
    const s = createDay(7);
    settle(s);
    magnify(s);
    tick(s, 1.0);
    expect(s.lensOpen).toBe(true);
    expect(s.lensSide).toBe('front');
    expect(flip(s)).toBe(true);
    tick(s, 0.95);
    expect(s.phase).toBe('flip');
    tick(s, 0.06);
    expect(s.lensSide).toBe('back');
    expect(s.lensOpen).toBe(true);
  });

  it('closing the lens is instant; reopening is instant and keeps the side', () => {
    const s = createDay(7);
    settle(s);
    magnify(s);
    tick(s, 1.0);
    flip(s);
    tick(s, 1.0);
    expect(closeLens(s)).toBe(true);
    expect(s.lensOpen).toBe(false);
    expect(magnify(s)).toBe(true);
    expect(s.lensOpen).toBe(true);
    expect(s.phase).toBe('ready');
    expect(s.lensSide).toBe('back');
  });

  it('flip only works while the lens is open; input during a tool animation is ignored', () => {
    const s = createDay(7);
    settle(s);
    expect(flip(s)).toBe(false);
    expect(closeLens(s)).toBe(false);
    scale(s);
    expect(knock(s)).toBe(false);
    expect(stamp(s, 'approve')).toBe(false);
    expect(swab(s)).toBe(false);
    tick(s, 1.5);
    expect(s.scaled).toBe(true);
    expect(scale(s)).toBe(false); // already used
    expect(s.results).toHaveLength(0);
  });

  it('clock end during scale, magnify, flip or swab: the entry is unscored', () => {
    for (const use of [scale, magnify, swab]) {
      const s = createDay(7);
      settle(s);
      use(s);
      s.clock = 0.3;
      tick(s, 0.5);
      expect(s.phase).toBe('done');
      expect(s.results[0].outcome).toBe('unscored');
    }
    const s = createDay(7);
    settle(s);
    magnify(s);
    tick(s, 1.0);
    flip(s);
    s.clock = 0.3;
    tick(s, 0.5);
    expect(s.phase).toBe('done');
    expect(s.results[0].outcome).toBe('unscored');
  });

  it('tool results reset on the next entry', () => {
    const s = createDay(7);
    settle(s);
    knock(s);
    tick(s, 1.0);
    swab(s);
    tick(s, 1.5);
    stamp(s, 'approve');
    tick(s, 0.5);
    settle(s);
    expect(s.knocked).toBe(false);
    expect(s.swabbed).toBe(false);
    expect(s.lastTool).toBeNull();
  });
});

describe('day 5 amendment scoring', () => {
  it('amended cheat must be approved; other cheats rejected; honest approved (1,000 seeds)', () => {
    let amendedSeen = 0;
    for (const seed of SEEDS) {
      const s = createDay(seed, 5);
      const a = s.amendment!;
      for (const e of s.entries) {
        if (e.cheat === null) {
          expect(correctStamp(e, a)).toBe('approve');
        } else if (e.cheat === a) {
          amendedSeen++;
          expect(correctStamp(e, a)).toBe('approve');
          expect(correctStamp(e, null)).toBe('reject');
        } else {
          expect(correctStamp(e, a)).toBe('reject');
        }
      }
    }
    expect(amendedSeen).toBeGreaterThan(0);
  });

  it('approving an amended entry scores correct +10; rejecting it scores wrong +0', () => {
    for (const seed of SEEDS.slice(0, 200)) {
      const s = createDay(seed, 5);
      const idx = s.entries.findIndex((e) => e.cheat === s.amendment);
      if (idx < 0) continue;
      // Stamp everything before it correctly, then test the amended entry both ways.
      const play = (st: DayState, choice: 'approve' | 'reject') => {
        while (st.index < idx) {
          if (st.phase === 'ready') stamp(st, correctStamp(st.entries[st.index], st.amendment));
          else tick(st, 0.5);
        }
        if (st.phase !== 'ready') tick(st, 0.5);
        const before = st.coins;
        stamp(st, choice);
        tick(st, 0.5);
        return { outcome: st.results[idx].outcome, gained: st.coins - before };
      };
      expect(play(createDay(seed, 5), 'approve')).toEqual({ outcome: 'correct', gained: 10 });
      expect(play(createDay(seed, 5), 'reject')).toEqual({ outcome: 'wrong', gained: 0 });
      return;
    }
    throw new Error('no amended entry found');
  });

  it('a perfect day 5 counts amended entries as correct', () => {
    for (const seed of [1, 2, 3, 123]) {
      const s = createDay(seed, 5);
      while (s.phase !== 'done') {
        if (s.phase === 'ready') stamp(s, correctStamp(s.entries[s.index], s.amendment));
        else tick(s, 0.5);
      }
      expect(summarize(s).correct).toBe(9);
    }
  });
});

describe('5-day run', () => {
  it('advances day by day, carries coins, and finishes after day 5', () => {
    const run = createRun(123);
    expect(run.coins).toBe(20);
    let coins = 20;
    for (let day = 1; day <= 5; day++) {
      expect(run.day).toBe(day);
      const s = run.current;
      expect(s.entries).toHaveLength(ENTRIES_PER_DAY[day - 1]);
      expect(s.coins).toBe(coins);
      while (s.phase !== 'done') {
        if (s.phase === 'ready') stamp(s, correctStamp(s.entries[s.index], s.amendment));
        else tick(s, 0.5);
      }
      coins += s.entries.length * 10;
      recordDay(run);
      expect(run.coins).toBe(coins);
      nextDay(run);
    }
    expect(run.finished).toBe(true);
    expect(run.history.map((h) => h.day)).toEqual([1, 2, 3, 4, 5]);
    expect(runTotals(run)).toEqual({ correct: 38, wrong: 0, unscored: 0, entries: 38 });
  });

  it('restarting a run with the same seed gives the same days', () => {
    const a = createRun(123);
    const b = createRun(123);
    for (let day = 1; day <= 5; day++) {
      expect(a.current.entries).toEqual(b.current.entries);
      expect(a.current.amendment).toBe(b.current.amendment);
      for (const r of [a, b]) {
        while (r.current.phase !== 'done') tick(r.current, 1);
        nextDay(r);
      }
    }
  });
});

describe('review fixes', () => {
  it('other tools are ignored while the lens is open; pressing magnify again closes it', () => {
    const s = createDay(7);
    settle(s);
    magnify(s);
    tick(s, 1.0);
    expect(s.lensOpen).toBe(true);
    expect(knock(s)).toBe(false);
    expect(scale(s)).toBe(false);
    expect(swab(s)).toBe(false);
    expect(s.phase).toBe('ready');
    expect(magnify(s)).toBe(true);
    expect(s.lensOpen).toBe(false);
  });

  it('a back-side glue seam is only known after the flip', () => {
    for (const seed of SEEDS.slice(0, 300)) {
      const q = generateDay(seed, 3);
      const e = q.find((x) => x.glueSide === 'back');
      if (!e) continue;
      expect(magnifyClue(e, 'front').seam).toBe(false);
      expect(magnifyClue(e, 'back').seam).toBe(true);
      return;
    }
    throw new Error('no back-glued entry');
  });
});
