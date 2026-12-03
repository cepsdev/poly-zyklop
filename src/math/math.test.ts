import { describe, expect, it } from 'vitest';
import { Rng } from './rng';
import { fmt, fmtExpr, stepsBetween } from './integers';
import { PIER_MAX, PIER_MIN, PIER_ROUNDS, genPierTask, pierAccepts, pierMistake, pierSolutions, pierStart } from './pier';
import { STATEMENTS, compare, firstDisorder, genComparePairs, genDistinct, isSortedAsc, isSortedByAbs } from './ordering';
import { WHEEL_MAX, WHEEL_MIN, genLock, wrapWheel } from './lock';
import { genSailLeg, runRoute, solveLeg, type SailLeg } from './sailing';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 1);

describe('formatting', () => {
  it('uses a real minus sign and brackets negative numbers in terms', () => {
    expect(fmt(-3)).toBe('\u22123');
    expect(fmtExpr(-3, '+', 5)).toBe('(\u22123) + 5');
    expect(fmtExpr(2, '-', -4)).toBe('2 \u2212 (\u22124)');
  });

  it('lists the steps walked on the number line', () => {
    expect(stepsBetween(-2, 2)).toEqual([-1, 0, 1, 2]);
    expect(stepsBetween(1, -1)).toEqual([0, -1]);
  });
});

describe('pier tasks', () => {
  it('always stay on the pier and accept exactly their solutions', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (const { kind, variant } of PIER_ROUNDS) {
        const t = genPierTask(rng, kind, variant);
        const sols = pierSolutions(t);
        const start = pierStart(t);
        for (const s of sols) {
          expect(s).toBeGreaterThanOrEqual(PIER_MIN);
          expect(s).toBeLessThanOrEqual(PIER_MAX);
          expect(pierAccepts(t, s)).toBe(true);
        }
        if (start !== null) {
          expect(start).toBeGreaterThanOrEqual(PIER_MIN);
          expect(start).toBeLessThanOrEqual(PIER_MAX);
          expect(sols).not.toContain(start);
        }
        for (let x = PIER_MIN; x <= PIER_MAX; x++) if (!sols.includes(x)) expect(pierAccepts(t, x)).toBe(false);
      }
    }
  });

  it('names the typical mistake for a wrong plank', () => {
    const t = { kind: 'term', a: 3, op: '-', b: 8 } as const; // 3 − 8 = −5
    expect(pierMistake(t, 11).en).toMatch(/Wrong direction/);
    expect(pierMistake(t, -4).en).toMatch(/Close/);
    expect(pierMistake(t, 3).en).toMatch(/still at the start/);
    expect(pierMistake({ kind: 'locate', target: -6 }, 6).en).toMatch(/other side/);
    expect(pierMistake({ kind: 'opposite', of: 4 }, 4).en).toMatch(/itself/);
  });

  it('accepts both numbers for an absolute-value task', () => {
    expect(pierSolutions({ kind: 'abs', abs: 4 }).sort()).toEqual([-4, 4].sort());
  });

  it('generates the intended term types', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      const t0 = genPierTask(rng, 'term', 0);
      const t1 = genPierTask(rng, 'term', 1);
      const t2 = genPierTask(rng, 'term', 2);
      if (t0.kind !== 'term' || t1.kind !== 'term' || t2.kind !== 'term') throw new Error('kind');
      expect(t0.a < 0 && t0.op === '+' && t0.b > 0).toBe(true);
      expect(t1.op === '-' && t1.b > 0 && t1.a - t1.b < 0).toBe(true);
      expect(t2.op === '+' && t2.b < 0).toBe(true);
    }
  });
});

describe('ordering', () => {
  it('generates distinct, unsorted numbers with enough negatives', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      const a = genDistinct(rng, 6, -9, 9, { minNeg: 3 });
      expect(new Set(a).size).toBe(6);
      expect(a.filter((x) => x < 0).length).toBeGreaterThanOrEqual(3);
      expect(isSortedAsc(a)).toBe(false);
      const b = genDistinct(rng, 5, -9, 9, { minNeg: 2, distinctAbs: true });
      expect(new Set(b.map(Math.abs)).size).toBe(5);
      expect(isSortedByAbs(b)).toBe(false);
    }
  });

  it('checks orders and finds the first disorder', () => {
    expect(isSortedAsc([-7, -3, 0, 2])).toBe(true);
    expect(isSortedAsc([-3, -7, 0])).toBe(false);
    expect(isSortedByAbs([0, -1, 2, -5])).toBe(true);
    expect(firstDisorder([-7, -3, -5, 2])).toBe(1);
    expect(compare(-7, -3)).toBe('<');
  });

  it('builds comparison pairs without ties', () => {
    for (const seed of SEEDS) {
      for (const [a, b] of genComparePairs(new Rng(seed), 4)) expect(a).not.toBe(b);
    }
  });

  it('has a valid counterexample for every false statement that asks for one', () => {
    for (const s of STATEMENTS) {
      if (s.truth) expect(s.counter).toBeUndefined();
      if (s.counter) expect(s.counter.options[s.counter.correct]).toBeDefined();
    }
  });
});

describe('chest lock', () => {
  it('only produces codes the dials can show', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (let stage = 0; stage < 4; stage++) {
        const wheels = genLock(rng, stage);
        expect(wheels).toHaveLength(3);
        for (const w of wheels) {
          expect(w.answer).toBeGreaterThanOrEqual(WHEEL_MIN);
          expect(w.answer).toBeLessThanOrEqual(WHEEL_MAX);
        }
      }
    }
  });

  it('wraps dial values around', () => {
    expect(wrapWheel(10)).toBe(-9);
    expect(wrapWheel(-10)).toBe(9);
    expect(wrapWheel(3)).toBe(3);
  });
});

describe('sailing', () => {
  const leg: SailLeg = { start: 0, target: 8, cards: [7, -3, 4, 5], picks: 3, reefs: [11], min: -10, max: 15 };

  it('simulates routes with reefs and the exact target', () => {
    expect(runRoute(leg, [0, 1, 2]).ok).toBe(true); // 0 → 7 → 4 → 8
    const crash = runRoute(leg, [0, 2, 1]); // 0 → 7 → 11 (reef)
    expect(crash.ok).toBe(false);
    expect(crash.reefHit).toBe(11);
    expect(runRoute(leg, [0, 3]).ok).toBe(false); // too few cards
  });

  it('generates solvable legs whose reefs make the card order matter', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (let n = 0; n < 3; n++) {
        const l = genSailLeg(rng, n);
        const sols = solveLeg(l);
        expect(sols.length).toBeGreaterThan(0);
        expect(l.reefs).not.toContain(l.target);
        expect(l.reefs).not.toContain(l.start);
        expect(l.cards.length).toBeGreaterThan(l.picks);
        // Not every order of a winning card set may be safe, otherwise the reefs are decoration.
        if (n === 0) expect(sols.length).toBeLessThan(l.cards.length * (l.cards.length - 1));
      }
    }
  });
});
