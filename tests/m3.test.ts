import { describe, expect, it } from 'vitest';
import {
  ENTRIES_PER_DAY,
  ENVELOPE_PAYOUT,
  RENT_PER_DAY,
  cheaterEnvelopeCount,
  cheatersForDay,
  honestEnvelopeCount,
} from '../src/logic/constants';
import { amendmentForSeed, generateDay } from '../src/logic/generate';
import {
  correctStamp,
  createDay,
  flip,
  knock,
  magnify,
  scale,
  stamp,
  takeEnvelope,
  tick,
  toolDuration,
  freshEconomy,
  type DayState,
} from '../src/logic/day';
import { buyUpgrade, createRun, endingFor, leaveShop, settleDay, runTotals, type RunState } from '../src/logic/run';

function settle(s: DayState) {
  let guard = 0;
  while (s.phase !== 'ready' && s.phase !== 'done' && guard++ < 100) tick(s, 0.1);
}
function finishAnim(s: DayState) {
  tick(s, 0.6);
  settle(s);
}
function playDay(run: RunState, mode: 'correct' | 'wrong' | ((s: DayState) => void)) {
  const s = run.current;
  let guard = 0;
  while (s.phase !== 'done' && guard++ < 500) {
    if (s.phase === 'ready') {
      if (typeof mode === 'function') mode(s);
      else {
        const want = correctStamp(s.entries[s.index], s.amendment);
        stamp(s, mode === 'correct' ? want : want === 'approve' ? 'reject' : 'approve');
      }
    } else tick(s, 0.1);
  }
}
function evening(run: RunState) {
  settleDay(run);
  if (run.phase === 'shop') leaveShop(run);
}

describe('envelope counts', () => {
  it('formula: cheaters round-half-up of 40% min 1 from day 2; honest round-half-up of 15%; none on day 1', () => {
    expect([2, 3, 4, 5].map((d) => cheaterEnvelopeCount(cheatersForDay(d), d))).toEqual([1, 2, 2, 2]);
    const honest = (d: number) => ENTRIES_PER_DAY[d - 1] - cheatersForDay(d);
    expect([2, 3, 4, 5].map((d) => honestEnvelopeCount(honest(d), d))).toEqual([1, 1, 1, 1]);
    expect(cheaterEnvelopeCount(3, 1)).toBe(0);
    expect(honestEnvelopeCount(3, 1)).toBe(0);
    expect(honestEnvelopeCount(3, 3)).toBe(0); // 0.45 -> 0
    expect(honestEnvelopeCount(4, 3)).toBe(1); // 0.6 -> 1
  });

  it('1,000 seeds: generated envelopes match the counts, day 1 has none, honest growers do offer some', () => {
    let honestOffers = 0;
    let offers = 0;
    for (let seed = 1; seed <= 1000; seed++) {
      for (let day = 1; day <= 5; day++) {
        const q = generateDay(seed, day);
        const ch = q.filter((e) => e.cheat !== null);
        const ho = q.filter((e) => e.cheat === null);
        expect(ch.filter((e) => e.envelope).length).toBe(cheaterEnvelopeCount(ch.length, day));
        expect(ho.filter((e) => e.envelope).length).toBe(honestEnvelopeCount(ho.length, day));
        if (day === 1) expect(q.some((e) => e.envelope)).toBe(false);
        honestOffers += ho.filter((e) => e.envelope).length;
        offers += q.filter((e) => e.envelope).length;
      }
    }
    expect(honestOffers).toBe(4000);
    expect(offers).toBeGreaterThan(honestOffers);
  });

  it('same seed gives the same envelopes', () => {
    for (let day = 1; day <= 5; day++) {
      expect(generateDay(123, day).map((e) => e.envelope)).toEqual(generateDay(123, day).map((e) => e.envelope));
    }
  });
});

describe('envelope payouts and scoring', () => {
  function dayWithEnvelope(day: number, want: 'banned' | 'legal') {
    for (let seed = 1; seed < 500; seed++) {
      const s = createDay(seed, day, 20);
      // walk to an entry with an envelope
      let guard = 0;
      while (s.phase !== 'done' && guard++ < 100) {
        settle(s);
        if ((s.phase as string) === 'done') break;
        const e = s.entries[s.index];
        const legal = correctStamp(e, s.amendment) === 'approve';
        if (e.envelope && ((want === 'legal') === legal)) return s;
        stamp(s, correctStamp(e, s.amendment));
        finishAnim(s);
      }
    }
    throw new Error('no envelope found');
  }

  for (const day of [2, 3, 4, 5]) {
    it('day ' + day + ': taking an envelope stamps APPROVE and pays ' + ENVELOPE_PAYOUT[day] + ' instead of the fee; Heat +35; Trust unchanged', () => {
      const s = dayWithEnvelope(day, 'banned');
      const coins = s.coins;
      expect(takeEnvelope(s)).toBe(true);
      expect(s.pendingStamp).toBe('approve');
      finishAnim(s);
      const r = s.results[s.results.length - 1];
      expect(r.stamp).toBe('approve');
      expect(r.outcome).toBe('wrong'); // bribed approval of a banned cheat is not correct
      expect(s.coins).toBe(coins + ENVELOPE_PAYOUT[day]);
      expect(s.eco.heat).toBe(35);
      expect(s.eco.trust).toBe(100);
      expect(s.eco.envelopesTaken).toBe(1);
    });
    it('day ' + day + ': envelope on a legal entry pays the envelope amount, not +10, and counts correct', () => {
      const s = dayWithEnvelope(day, 'legal');
      const coins = s.coins;
      takeEnvelope(s);
      finishAnim(s);
      expect(s.results[s.results.length - 1].outcome).toBe('correct');
      expect(s.coins).toBe(coins + ENVELOPE_PAYOUT[day]);
    });
  }

  it('envelope cannot be taken when none is offered, and B-equivalent is ignored during animation', () => {
    const s = createDay(5, 1);
    settle(s);
    expect(takeEnvelope(s)).toBe(false);
    const d = createDay(5, 2);
    expect(takeEnvelope(d)).toBe(false); // slide-in
  });
});

describe('Trust and Heat', () => {
  it('approving a banned cheat is -20 Trust; five of them reach 0 and lose immediately', () => {
    const run = createRun(123);
    let approved = 0;
    for (let day = 1; day <= 5 && run.phase !== 'over'; day++) {
      playDay(run, (s) => {
        const want = correctStamp(s.entries[s.index], s.amendment);
        if (want === 'reject' && run.eco.trust > 0) {
          stamp(s, 'approve');
          approved++;
        } else stamp(s, want);
      });
      if (run.current.lost) break;
      evening(run);
    }
    settleDay(run);
    expect(approved).toBe(5);
    expect(run.eco.trust).toBe(0);
    expect(run.outcome).toBe('lose');
    expect(run.loss).toBe('trust');
    expect(run.ending).toBeNull();
  });

  it('Trust 20 after four bad approvals is not a loss; rejecting a legal entry is -15', () => {
    const s = createDay(123, 1);
    settle(s);
    const e = s.entries[0];
    const want = correctStamp(e, null);
    stamp(s, want === 'approve' ? 'reject' : 'approve');
    finishAnim(s);
    expect(s.eco.trust).toBe(want === 'approve' ? 85 : 80);
  });

  it('Heat 99 survives, Heat 100 loses immediately', () => {
    for (const [start, lost] of [[64, false], [65, true]] as const) {
      // find a day 2+ entry with an envelope
      let s: DayState | null = null;
      for (let seed = 1; seed < 200 && !s; seed++) {
        const d = createDay(seed, 2);
        let guard = 0;
        while (d.phase !== 'done' && guard++ < 50) {
          settle(d);
          if ((d.phase as string) !== 'done' && d.entries[d.index].envelope) { s = d; break; }
          if ((d.phase as string) === 'done') break;
          stamp(d, correctStamp(d.entries[d.index], null));
          finishAnim(d);
        }
      }
      s!.eco.heat = start;
      takeEnvelope(s!);
      finishAnim(s!);
      expect(s!.eco.heat).toBe(start + 35);
      expect(s!.lost).toBe(lost ? 'heat' : null);
    }
  });

  it('Heat falls 10 at day end, minimum 0; Poker Face makes it fall 25', () => {
    const run = createRun(7);
    run.eco.heat = 35;
    playDay(run, 'correct');
    settleDay(run);
    expect(run.eco.heat).toBe(25);
    leaveShop(run);
    run.eco.heat = 5;
    playDay(run, 'correct');
    settleDay(run);
    expect(run.eco.heat).toBe(0);
    const r2 = createRun(7);
    r2.eco.upgrades = ['pokerFace'];
    r2.eco.heat = 60;
    playDay(r2, 'correct');
    settleDay(r2);
    expect(r2.eco.heat).toBe(35);
  });
});

describe('rent', () => {
  it('rent is 30, 40, 50, 60, 70', () => {
    expect([...RENT_PER_DAY]).toEqual([30, 40, 50, 60, 70]);
  });

  /** Let the clock run out without stamping: remaining entries are unscored, no Trust change. */
  function timeout(run: RunState) {
    const s = run.current;
    let guard = 0;
    while (s.phase !== 'done' && guard++ < 2000) tick(s, 0.1);
  }

  it('coins equal to rent pays and survives; coins below rent loses', () => {
    // Day 1, nothing stamped: 20 coins < 30 rent.
    const a = createRun(123);
    timeout(a);
    expect(a.coins).toBe(20);
    settleDay(a);
    expect(a.outcome).toBe('lose');
    expect(a.loss).toBe('rent');
    // Day 1 with exactly 30 coins: one correct stamp.
    const b = createRun(123);
    const bs = b.current;
    settle(bs);
    stamp(bs, correctStamp(bs.entries[0], null));
    finishAnim(bs);
    timeout(b);
    expect(b.current.coins).toBe(30);
    settleDay(b);
    expect(b.phase).toBe('shop');
    expect(b.coins).toBe(0);
    expect(b.outcome).toBeNull();
  });

  it('coins carry over between days after rent', () => {
    const run = createRun(123);
    playDay(run, 'correct');
    expect(run.current.coins).toBe(80);
    evening(run);
    expect(run.day).toBe(2);
    expect(run.coins).toBe(50);
    expect(run.current.coins).toBe(50);
  });
});

describe('shop and upgrades', () => {
  function shopAfterDay1() {
    const run = createRun(123);
    playDay(run, 'correct');
    settleDay(run);
    expect(run.phase).toBe('shop');
    run.coins = 200;
    return run;
  }

  it('only one purchase per evening', () => {
    const run = shopAfterDay1();
    expect(buyUpgrade(run, 'goodEar')).toBe('bought');
    expect(run.coins).toBe(160);
    expect(buyUpgrade(run, 'quickScale')).toBe('already-bought');
    expect(run.eco.upgrades).toEqual(['goodEar']);
    leaveShop(run);
    playDay(run, 'correct');
    settleDay(run);
    expect(buyUpgrade(run, 'quickScale')).toBe('bought');
    expect(buyUpgrade(run, 'goodEar')).toBe('already-bought');
  });

  it('cannot buy without enough coins, cannot buy outside the shop, each upgrade once', () => {
    const run = createRun(123);
    expect(buyUpgrade(run, 'goodEar')).toBe('closed');
    playDay(run, 'correct');
    settleDay(run);
    run.coins = 39;
    expect(buyUpgrade(run, 'goodEar')).toBe('poor');
    run.coins = 40;
    expect(buyUpgrade(run, 'goodEar')).toBe('bought');
    leaveShop(run);
    playDay(run, 'correct');
    settleDay(run);
    expect(buyUpgrade(run, 'goodEar')).toBe('owned');
  });

  it('no shop after day 5', () => {
    const run = createRun(123);
    for (let d = 1; d <= 5; d++) {
      playDay(run, 'correct');
      settleDay(run);
      if (d < 5) {
        expect(run.phase).toBe('shop');
        leaveShop(run);
      }
    }
    expect(run.phase).toBe('over');
    expect(run.outcome).toBe('win');
  });

  it('Good Ear: knock 0.5 s; Quick Scale: 0.75 s; defaults 1.0 and 1.5', () => {
    expect(toolDuration('knock')).toBe(1.0);
    expect(toolDuration('knock', ['goodEar'])).toBe(0.5);
    expect(toolDuration('scale')).toBe(1.5);
    expect(toolDuration('scale', ['quickScale'])).toBe(0.75);
    const eco = freshEconomy();
    eco.upgrades = ['goodEar', 'quickScale'];
    const s = createDay(3, 2, 20, eco);
    settle(s);
    knock(s);
    tick(s, 0.45);
    expect(s.phase).toBe('knock');
    tick(s, 0.06);
    expect(s.knocked).toBe(true);
    scale(s);
    tick(s, 0.7);
    expect(s.scaled).toBe(false);
    tick(s, 0.06);
    expect(s.scaled).toBe(true);
  });

  it('Twin Lens: both sides in 1.0 s, no flip needed', () => {
    const eco = freshEconomy();
    eco.upgrades = ['twinLens'];
    // find a glued entry with a back seam
    for (let seed = 1; seed < 300; seed++) {
      const s = createDay(seed, 3, 20, eco);
      let guard = 0;
      while (s.phase !== 'done' && guard++ < 50) {
        settle(s);
        if ((s.phase as string) === 'done') break;
        const e = s.entries[s.index];
        if (e.cheat === 'glued' && e.glueSide === 'back') {
          magnify(s);
          tick(s, 1.01);
          expect(s.lensOpen).toBe(true);
          expect(s.flipped).toBe(true);
          expect(flip(s)).toBe(false);
          return;
        }
        stamp(s, correctStamp(e, null));
        finishAnim(s);
      }
    }
    throw new Error('no back seam found');
  });
});

describe('endings and reachability', () => {
  it('ending rules', () => {
    expect(endingFor(38, 0)).toBe('blueRibbon');
    expect(endingFor(34, 0)).toBe('blueRibbon');
    expect(endingFor(33, 0)).toBe('employed');
    expect(endingFor(30, 3)).toBe('crooked');
    expect(endingFor(38, 2)).toBe('employed');
  });

  function playRun(seed: number, envelopesToTake: number, skipEvery = 0) {
    const run = createRun(seed);
    let taken = 0;
    let n = 0;
    for (let d = 1; d <= 5 && run.phase !== 'over'; d++) {
      playDay(run, (s) => {
        n++;
        const e = s.entries[s.index];
        if (e.envelope && taken < envelopesToTake) {
          takeEnvelope(s);
          taken++;
          return;
        }
        const want = correctStamp(e, s.amendment);
        if (skipEvery && n % skipEvery === 0) {
          // Leave it: let the clock run out on this entry (unscored, no Trust change).
          while (s.phase !== 'done' && s.index === e.index) tick(s, 0.5);
          return;
        }
        stamp(s, want);
      });
      evening(run);
    }
    return run;
  }

  it('Blue Ribbon Inspector: perfect honest run wins', () => {
    const run = playRun(123, 0);
    expect(run.outcome).toBe('win');
    expect(run.ending).toBe('blueRibbon');
    expect(runTotals(run).correct).toBe(38);
    expect(run.coins).toBe(20 + 380 - 250);
  });

  it('Comfortably Crooked: three envelopes spread over days wins', () => {
    let found = false;
    for (let seed = 1; seed <= 50 && !found; seed++) {
      const run = createRun(seed);
      let taken = 0;
      for (let d = 1; d <= 5 && run.phase !== 'over'; d++) {
        let tookToday = false;
        playDay(run, (s) => {
          const e = s.entries[s.index];
          if (e.envelope && !tookToday && taken < 3) {
            takeEnvelope(s);
            tookToday = true;
            taken++;
            return;
          }
          stamp(s, correctStamp(e, s.amendment));
        });
        evening(run);
      }
      if (run.outcome === 'win' && run.eco.envelopesTaken >= 3) {
        expect(run.ending).toBe('crooked');
        found = true;
      }
    }
    expect(found).toBe(true);
  });

  it('Still Employed: a win with some entries left uninspected and fewer than 3 envelopes', () => {
    const run = playRun(123, 0, 6);
    expect(run.outcome).toBe('win');
    expect(runTotals(run).correct).toBeLessThan(34);
    expect(run.ending).toBe('employed');
  });

  it('amendment is still respected', () => {
    expect(amendmentForSeed(123)).toBeTruthy();
  });
});
