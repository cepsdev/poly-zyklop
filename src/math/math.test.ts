import { describe, expect, it } from 'vitest';
import { Rng } from './rng';
import { fmt, fmtExpr, stepsBetween } from './integers';
import { PIER_MAX, PIER_MIN, PIER_ROUNDS, genPierTask, pierAccepts, pierMistake, pierSolutions, pierStart } from './pier';
import { STATEMENTS, compare, firstDisorder, genComparePairs, genDistinct, isSortedAsc, isSortedByAbs } from './ordering';
import { WHEEL_MAX, WHEEL_MIN, genLock, wrapWheel } from './lock';
import { genSailLeg, runRoute, solveLeg, type SailLeg } from './sailing';
import { BELL_MAX, BELL_MIN, BELL_ROUNDS, applyAction, genBellTask, genRaiseTask, namesValue, predictMistake, raiseSolutions, twoWaysOptions } from './bell';
import { WALL_ROUNDS, brickMistake, buildWall, deduce, evalBracket, genWall, wallSteps, withoutBrackets, type Wall } from './wall';
import {
  ALL_SHOTS,
  CANNON_ROUNDS,
  WATER,
  aimSolutions,
  distAt,
  fly,
  genCannonTask,
  heightAt,
  hits,
  landTick,
  shotTable,
  tableMistake,
  tickChange,
  type AimTask,
} from './cannon';
import { MAGIC_BASE, MAGIC_ROUNDS, cleverPairs, fillSteps, genMagicTask, isClever, isMagic, magicSum, shiftSquare, symmetry } from './magic';
import { PROPHECIES, WHEEL_MAX as P_MAX, WHEEL_MIN as P_MIN, checkCounter, findCounter, isEasyProphecy, pickProphecies } from './prophecy';
import { genSail2Leg, removesCurrent, runRoute2, solveLeg2, type Sail2Leg } from './sailing2';
import {
  LEDGER_ROUNDS,
  balances,
  blotAfter,
  blotAnswer,
  blotEquation,
  blotMistake,
  bookingDelta,
  bookingMistake,
  genLedgerTask,
  pairsNeeded,
  poorMistake,
  purseMistake,
  takeMistake,
  takeResult,
} from './ledger';
import { BOARD, DARTS_ROUNDS, countMistake, countRests, dartsSum, distanceMistake, finishCheck, genDartsTask, matchCheck, matchSolution, scoreSteps, targetCheck, targetSolution } from './darts';
import { FENCE_ROUNDS, fmtT, genFenceTask, leftToRight, nameMistake, node, opMistake, readingMistake, termSteps, termValue, termWords, valueMistake, variants, type TermNode } from './terms';
import { RIDDLE_ROUNDS, backValues, chainValues, genRiddle, inverseOptions, lhs, nextDirection, oneEquation, oneMistake, solveChain, solveOne, type OneStep } from './riddles';
import { DUEL_KINDS, PRACTICE_KINDS, genExchange } from './duel';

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

describe('diving bell', () => {
  const inScale = (v: number) => v >= BELL_MIN && v <= BELL_MAX;

  it('keeps every lesson task on the depth scale', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (const kind of BELL_ROUNDS) {
        const t = genBellTask(rng, kind);
        if (t.kind === 'predict') {
          const end = applyAction(t.start, t.action);
          expect(inScale(t.start) && inScale(end)).toBe(true);
          expect(t.start).toBe(t.attached.reduce((s, v) => s + v, 0));
          expect(end).not.toBe(t.start);
          // the wrong-direction answer can be tapped, too, and gets its own explanation
          expect(inScale(2 * t.start - end)).toBe(true);
          expect(predictMistake(t.start, t.action, 2 * t.start - end)?.en).toMatch(/Wrong direction/);
          if (t.action.kind === 'remove') expect(t.attached).toContain(t.action.item);
        } else if (t.kind === 'twoWays') {
          expect(t.start).toBe(t.attached.reduce((s, v) => s + v, 0));
          expect(inScale(t.target)).toBe(true);
          expect(twoWaysOptions(t).filter((a) => applyAction(t.start, a) === t.target)).toHaveLength(2);
        } else if (t.kind === 'names') {
          expect(namesValue(t, 'minuend') - namesValue(t, 'subtrahend')).toBe(namesValue(t, 'difference'));
          expect(namesValue(t, 'subtrahend')).toBeLessThan(0);
        }
      }
    }
  });

  it('explains taking a weight away in the wrong direction', () => {
    // bell at −7, remove the −3 weight: −7 − (−3) = −4; −10 is the wrong direction
    expect(predictMistake(-7, { kind: 'remove', item: -3 }, -10)?.en).toMatch(/Wrong direction/);
    expect(predictMistake(-7, { kind: 'remove', item: -3 }, -4)).toBeNull();
  });

  it('raises the ship only with lift bags and thrown-out ballast together', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (const stage of [0, 1]) {
        const t = genRaiseTask(rng, stage);
        const sols = raiseSolutions(t);
        expect(sols.length).toBeGreaterThanOrEqual(1);
        expect(sols.length).toBeLessThanOrEqual(2);
        for (const s of sols) {
          expect(s.ballast.length).toBeGreaterThan(0);
          expect(s.floats.length).toBeGreaterThan(0);
        }
        expect(sols.some((s) => s.floats.length === t.floats.length && s.ballast.length === t.ballast.length)).toBe(false);
      }
    }
  });
});

describe('number wall', () => {
  it('deduces a wall from the top down with subtractions', () => {
    // bottom 3, −5, 2 → middle −2, −3 → top −5; known: top, left middle, left bottom
    const known = [true, false, false, true, false, true];
    const steps = deduce(3, known);
    expect(steps).not.toBeNull();
    expect(steps!.every((s) => s.kind === 'diff')).toBe(true);
    expect(deduce(3, [true, false, true, false, false, true])).toBeNull();
  });

  it('generates consistent walls that can be filled brick by brick', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (const kind of WALL_ROUNDS) {
        const w = genWall(rng, kind);
        expect(w.values).toEqual(buildWall(w.values.slice(0, w.n)));
        const filled = new Set(w.given.flatMap((g, k) => (g || w.terms[k] ? [k] : [])));
        for (const s of wallSteps(w)) filled.add(s.k);
        expect(filled.size).toBe(w.values.length);
        if (kind === 'down' || kind === 'big') {
          const diffs = wallSteps(w).filter((s) => s.kind === 'diff');
          expect(diffs.some((s) => w.values[s.b] < 0)).toBe(true);
          if (kind === 'down') expect(diffs.some((s) => w.given[s.a] && w.given[s.b])).toBe(true);
        }
        if (kind === 'terms')
          w.terms.slice(0, w.n).forEach((t, i) => {
            expect(evalBracket(t!)).toBe(w.values[i]);
            expect(withoutBrackets(t!)).not.toBe(w.values[i]);
          });
      }
    }
  });

  it('recognises typical brick mistakes', () => {
    const w: Wall = {
      n: 3,
      values: buildWall([3, -5, 2]),
      given: [true, false, false, true, false, true],
      terms: [null, null, null, null, null, null],
    };
    // −5 = −2 − 3 (top minus neighbour); adding instead gives −2 + 3 = 1
    expect(brickMistake(w, 1, 1)?.en).toMatch(/subtract/);
    const t: Wall = { ...w, given: [false, false, false, false, false, true], terms: [{ a: 7, b: 3, op: '-', c: 5 }, null, null, null, null, null] };
    expect(brickMistake(t, 0, 7 - 3 - 5)?.en).toMatch(/Brackets first/);
    // sign slips when adding: 3 + (−5) = −2 and (−2) + (−3) = −5
    const u: Wall = { ...w, given: [true, true, true, false, false, false] };
    expect(brickMistake(u, 3, 2)?.en).toMatch(/larger absolute value \(−5\) decides the sign/);
    expect(brickMistake(u, 5, 5)?.en).toMatch(/both numbers are negative/);
    expect(brickMistake(u, 3, -2)).toBeNull();
  });
});

describe('cannon', () => {
  it('adds up the height changes to the parabola', () => {
    for (let rise = 1; rise <= 8; rise++) {
      let h = 0;
      for (let t = 1; t <= 10; t++) {
        h += tickChange(rise, t);
        expect(heightAt(rise, t)).toBe(h);
      }
      expect(heightAt(rise, landTick(rise))).toBe(0);
    }
    expect(shotTable({ rise: 3, powder: 2 }).map((r) => r.h)).toEqual([3, 4, 3, 0, -5]);
    expect(shotTable({ rise: 4, powder: 2 }).at(-1)!.h).toBeGreaterThanOrEqual(WATER);
  });

  it('stops flat shots at an obstacle', () => {
    const task: AimTask = { kind: 'obstacle', target: { x: 12, h: 0, r: 0.8 }, obstacles: [{ x: 12, top: -0.8 }, { x: 6, top: 6 }], solution: { rise: 5, powder: 2 }, tick: 6 };
    expect(hits(task, { rise: 5, powder: 2 })).toBe(true);
    const flat = fly({ rise: 3, powder: 3 }, task.target, task.obstacles);
    expect(flat.result).toBe('blocked');
    expect(flat.obstacle).toBe(1);
  });

  it('generates targets with an exact tick solution and only a few ways to hit', () => {
    for (const seed of SEEDS.slice(0, 100)) {
      const rng = new Rng(seed);
      for (const kind of [...CANNON_ROUNDS, 'rock' as const]) {
        const t = genCannonTask(rng, kind);
        if (t.kind === 'table') {
          expect(shotTable(t.shot).some((r) => r.h < 0)).toBe(true);
          continue;
        }
        expect(distAt(t.solution, t.tick)).toBe(t.target.x);
        expect(heightAt(t.solution.rise, t.tick)).toBe(t.target.h);
        expect(hits(t, t.solution)).toBe(true);
        expect(aimSolutions(t).length).toBeLessThanOrEqual(3);
        if (t.kind === 'below') expect(t.target.h).toBeLessThan(0);
        if (t.kind === 'rock')
          for (const s of ALL_SHOTS) {
            // nothing flies over the rock: whatever reaches it hits the crack or bounces off
            const f = fly(s, t.target, t.obstacles);
            if (f.result === 'water') expect(distAt(s, f.tEnd)).toBeLessThanOrEqual(t.target.x);
          }
      }
    }
  });

  it('names typical mistakes in the flight table', () => {
    const s = { rise: 3, powder: 2 };
    expect(tableMistake(s, 3, 5)?.en).toMatch(/negative – the ball is already \*sinking\*\. Calculate 4 \+ \(−1\)/);
    expect(tableMistake(s, 5, 5)?.en).toMatch(/\*sinking\*/);
    expect(tableMistake(s, 2, 2)?.en).toMatch(/still \*rising\*/);
    expect(tableMistake(s, 3, -1)?.en).toMatch(/only the change/);
    expect(tableMistake({ rise: 4, powder: 2 }, 4, -4)?.en).toMatch(/larger absolute value \(6\)/);
    expect(tableMistake({ rise: 4, powder: 2 }, 4, 3)).toBeNull();
  });
});

describe('magic squares', () => {
  it('turns and flips the zero square into 8 different magic squares', () => {
    expect(isMagic(MAGIC_BASE)).toBe(true);
    expect(magicSum(MAGIC_BASE)).toBe(0);
    const all = Array.from({ length: 8 }, (_, k) => symmetry(MAGIC_BASE, k));
    for (const sq of all) expect(isMagic(sq)).toBe(true);
    expect(new Set(all.map((s) => s.join())).size).toBe(8);
    expect(magicSum(shiftSquare(MAGIC_BASE, -2))).toBe(-6);
  });

  it('hides only stones that can be found line by line', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (const kind of MAGIC_ROUNDS) {
        const t = genMagicTask(rng, kind);
        if (t.kind === 'clever') {
          const { pairs, rest } = cleverPairs(t.nums);
          expect(pairs).toHaveLength(2);
          expect(rest).toHaveLength(1);
          for (const [a, b] of pairs) expect(isClever(a, b)).toBe(true);
          continue;
        }
        expect(isMagic(t.square)).toBe(true);
        expect(fillSteps(t.hidden)).not.toBeNull();
        if (t.kind === 'shift') expect(magicSum(t.square)).toBe(3 * t.k);
      }
    }
  });
});

describe('prophecies', () => {
  const all = (n: number): number[][] =>
    n === 0 ? [[]] : all(n - 1).flatMap((v) => Array.from({ length: P_MAX - P_MIN + 1 }, (_, i) => [...v, P_MIN + i]));

  it('have a counterexample on the wheels exactly when they are false', () => {
    for (const p of PROPHECIES) {
      expect(checkCounter(p, p.example)).toBe('holds');
      const counter = all(p.vars.length).some((v) => checkCounter(p, v) === 'counter');
      expect(counter).toBe(!p.truth);
      if (!p.truth) expect(checkCounter(p, findCounter(p)!)).toBe('counter');
    }
  });

  it('picks two false prophecies and a true one', () => {
    for (const seed of SEEDS) {
      const ids = pickProphecies(new Rng(seed));
      expect(new Set(ids).size).toBe(3);
      expect(ids.filter((i) => PROPHECIES[i].truth)).toHaveLength(1);
      expect(PROPHECIES[ids[0]].truth).toBe(false);
      // an easy one first, then a harder false one
      expect(ids.map(isEasyProphecy).filter(Boolean)).toHaveLength(1);
      expect(isEasyProphecy(ids[0])).toBe(true);
    }
  });
});

describe('sailing 2.0', () => {
  const leg: Sail2Leg = { start: 0, target: 7, hand: [4, -2], laid: [-3, 5], picks: 2, reefs: [4], min: -10, max: 15 };

  it('subtracts the cards taken off the chart', () => {
    expect(runRoute2(leg, [{ from: 'laid', idx: 0 }, { from: 'hand', idx: 0 }]).ok).toBe(true); // 0 → 3 → 7
    expect(runRoute2(leg, [{ from: 'hand', idx: 0 }, { from: 'laid', idx: 0 }]).reefHit).toBe(4); // 0 → 4 (reef)
  });

  it('generates legs that cannot be solved without taking a current away', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (let n = 0; n < 3; n++) {
        const l = genSail2Leg(rng, n);
        const sols = solveLeg2(l);
        expect(sols.length).toBeGreaterThan(0);
        for (const s of sols) expect(removesCurrent(l, s)).toBe(true);
        expect(l.reefs).not.toContain(l.target);
        expect(l.reefs).not.toContain(l.start);
      }
    }
  });
});

describe('ledger', () => {
  it('needs zero pairs only when there are not enough chips of the kind', () => {
    expect(pairsNeeded(2, -3)).toBe(3); // 2 coins, take 3 notes
    expect(pairsNeeded(-5, -3)).toBe(0);
    expect(pairsNeeded(-2, -5)).toBe(3);
    expect(pairsNeeded(2, 5)).toBe(3);
    expect(pairsNeeded(0, -4)).toBe(4);
    expect(takeResult({ start: 2, take: -3 })).toBe(5);
  });

  it('generates every round within the limits', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (const kind of LEDGER_ROUNDS) {
        const t = genLedgerTask(rng, kind);
        expect(t.kind).toBe(kind);
        if (t.kind === 'purse') expect(t.coins - t.notes).not.toBe(0);
        if (t.kind === 'takeAway') {
          expect(pairsNeeded(t.start, t.take)).toBeGreaterThanOrEqual(2);
          expect(Math.abs(takeResult(t))).toBeLessThanOrEqual(9);
        }
        if (t.kind === 'bookings') {
          expect(new Set(t.rows.map((r) => r.kind)).size).toBe(4);
          const bs = balances(t);
          expect(bs.every((v) => Math.abs(v) <= 15)).toBe(true);
          // the cancelled debt starts from a debt
          const ci = t.rows.findIndex((r) => r.kind === 'cancel');
          expect([t.start, ...bs][ci]).toBeLessThan(0);
        }
        if (t.kind === 'blots') {
          expect(t.rows.filter((r) => r.blot === 'change')).toHaveLength(2);
          for (const r of t.rows) expect(Math.abs(blotAfter(r))).toBeLessThanOrEqual(12);
        }
        if (t.kind === 'poorest') {
          const mb = t.balances[t.guests.indexOf(0)];
          expect(Math.min(...t.balances)).toBe(mb);
          expect(new Set(t.balances).size).toBe(5);
        }
      }
    }
  });

  it('explains typical mistakes', () => {
    expect(purseMistake({ kind: 'purse', coins: 3, notes: 7 }, 4)).not.toBeNull();
    expect(purseMistake({ kind: 'purse', coins: 3, notes: 7 }, 10)).not.toBeNull();
    expect(purseMistake({ kind: 'purse', coins: 3, notes: 7 }, -4)).toBeNull();
    expect(takeMistake({ kind: 'takeAway', start: 2, take: -3 }, -1)?.en).toContain('debt notes');
    const cancel = { kind: 'cancel' as const, amount: 3 };
    expect(bookingDelta(cancel)).toBe(3);
    expect(bookingMistake(-5, cancel, -8)?.en).toContain('richer');
    expect(bookingMistake(-5, cancel, -2)).toBeNull();
    const row = { before: -4, change: 7, blot: 'change' as const };
    expect(blotEquation(row)).toBe('(\u22124) + x = 3');
    expect(blotAnswer(row)).toBe(7);
    expect(blotMistake(row, -7)?.en).toContain('new − old');
    expect(poorMistake([-12, -5, 3])).toBeNull();
    expect(poorMistake([-2, -5, -12, 3])?.en).toContain('poorer');
    expect(poorMistake([3, -2, -5])?.en).toContain('other way round');
  });
});

describe('darts', () => {
  it('has every number from −10 to 10 once, opposites facing each other', () => {
    expect([...BOARD].sort((a, b) => a - b)).toEqual([...Array(21).keys()].map((i) => i - 10).filter((v) => v !== 0));
    for (let i = 0; i < 10; i++) expect(BOARD[i + 10]).toBe(-BOARD[i]);
  });

  it('generates solvable rounds', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (const kind of DARTS_ROUNDS) {
        const t = genDartsTask(rng, kind);
        if (t.kind === 'score') {
          expect(new Set(t.darts).size).toBe(3);
          expect(scoreSteps(t.darts).endsWith(fmt(dartsSum(t.darts)))).toBe(true);
        }
        if (t.kind === 'target') expect(targetCheck(t.target, targetSolution(t.target))).toBeNull();
        if (t.kind === 'countdown') {
          const rests = countRests(t.start, t.darts);
          expect(BOARD).toContain(rests[1]);
          expect(t.darts.some((d) => d < 0)).toBe(true);
        }
        if (t.kind === 'match') {
          expect(Math.abs(dartsSum(t.rival))).toBeGreaterThanOrEqual(1);
          expect(Math.abs(dartsSum(t.rival))).toBeLessThanOrEqual(2);
          expect(matchCheck(matchSolution(rng), t.rival)).toBeNull();
        }
      }
    }
  });

  it('checks the house rules and the countdown', () => {
    const rival = [7, -9, 3];
    expect(matchCheck([5, -5, 0], rival)?.en).toContain('bull');
    expect(matchCheck([3, 3, -6], rival)?.en).toContain('different');
    expect(matchCheck([3, 4, -7], rival)).toBeNull();
    expect(matchCheck([2, 3, -4], rival)?.en).toContain('draw');
    expect(matchCheck([2, 5, -4], rival)?.en).toContain('closer to zero');
    // 1 is bigger than −2, but closer to zero
    expect(matchCheck([2, 3, -4], [6, -9, 1])).toBeNull();
    expect(distanceMistake(-2, -2)?.en).toContain('never negative');
    expect(distanceMistake(-2, 2)).toBeNull();
    expect(finishCheck(-3, -3)).toBeNull();
    expect(finishCheck(7, -7)?.en).toContain('doubles');
    expect(finishCheck(7, 5)?.en).toContain('7 \u2212 5 = 2');
    expect(targetCheck(-13, [-10, -8, 5])).toBeNull();
    expect(targetCheck(-13, [-10, -3, 0])?.en).toContain('plus');
    expect(countRests(9, [10, -6])).toEqual([-1, 5]);
    expect(countMistake(9, -4, 5)?.en).toContain('raises');
    expect(scoreSteps([7, -3, -7])).toBe('7 + (\u22123) + (\u22127) = 7 + (\u22127) + (\u22123) = 0 + (\u22123) = \u22123');
  });
});

describe('term structure', () => {
  const t: TermNode = node(-3, '-', node(5, '+', -8));

  it('formats, evaluates and names terms', () => {
    expect(fmtT(t)).toBe('(\u22123) \u2212 (5 + (\u22128))');
    expect(termValue(t)).toBe(0);
    expect(termSteps(t)).toBe('(\u22123) \u2212 (5 + (\u22128)) = (\u22123) \u2212 (\u22123) = 0');
    // a negative result stands without brackets
    expect(termSteps(node(node(-6, '-', 3), '+', -7))).toBe('(\u22126 \u2212 3) + (\u22127) = (\u22129) + (\u22127) = \u221216');
    expect(termWords(t, 'verb').de).toBe('Subtrahiere die Summe aus 5 und \u22128 von \u22123.');
    expect(termWords(t, 'verb').en).toBe('Subtract the sum of 5 and \u22128 from \u22123.');
    expect(termWords(node(node(2, '-', 7), '+', -4), 'verb').de).toBe('Addiere \u22124 zur Differenz aus 2 und 7.');
    expect(termWords(t, 'noun').de).toBe('Berechne die Differenz aus \u22123 und der Summe aus 5 und \u22128.');
  });

  it('builds wrong readings and explains them', () => {
    const vs = variants(t).map(fmtT);
    expect(vs).toContain('(5 + (\u22128)) \u2212 (\u22123)');
    expect(vs).toContain('(\u22123 \u2212 5) + (\u22128)');
    expect(readingMistake(t, node(node(5, '+', -8), '-', -3))?.en).toContain('swapped');
    expect(readingMistake(t, node(-3, '+', node(5, '+', -8)))?.en).toContain('last');
    expect(readingMistake(t, node(node(-3, '-', 5), '+', -8))?.en).toContain('brackets');
  });

  it('recognises typical mistakes while working out', () => {
    expect(leftToRight(t)).toBe(-16);
    expect(valueMistake(t, -16)?.en).toContain('Brackets first');
    expect(valueMistake(t, 0)).toBeNull();
    expect(valueMistake(t, -3)?.en).toBe('That’s only the bracket’s value. Now the last step: (\u22123) \u2212 (\u22123) = ?');
    expect(opMistake(5, '+', -8, 3)?.en).toContain('sign');
    expect(opMistake(-3, '-', -3, -6)?.en).toContain('opposite');
    expect(opMistake(4, '-', 7, 3)?.en).toContain('sign');
    expect(nameMistake(node(4, '-', -5)).en).toContain('only the *sign*');
    expect(nameMistake(node(node(1, '+', 2), '-', 3)).en).toContain('brackets');
  });

  it('generates fencing rounds with distinct options', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (const kind of FENCE_ROUNDS) {
        const f = genFenceTask(rng, kind);
        if (f.kind === 'name') {
          expect(f.terms.filter((x) => x.op === '+')).toHaveLength(2);
          expect(new Set(f.terms.map(fmtT)).size).toBe(4);
        }
        if (f.kind === 'toTerm' || f.kind === 'toWords') {
          expect(new Set(f.options.map(fmtT)).size).toBe(f.options.length);
          expect(f.options[f.right]).toBe(f.term);
        }
      }
    }
  });
});

describe('riddles', () => {
  const plus: OneStep = { kind: 'one', form: 'plus', a: 7, b: -3 };
  const from: OneStep = { kind: 'one', form: 'from', a: 5, b: -3 };

  it('solves and checks one-step riddles', () => {
    expect(solveOne(plus)).toBe(-10);
    expect(solveOne(from)).toBe(8);
    expect(oneEquation(from)).toBe('5 \u2212 x = \u22123');
    expect(lhs(from, 8)).toBe(-3);
    // trying: for a − x a result that is too big needs a bigger x
    expect(nextDirection(from, 0)).toBe(1);
    expect(nextDirection(plus, 0)).toBe(-1);
    expect(oneMistake(from, -8)?.en).toContain('trap');
    expect(inverseOptions(from)[0]).toBe('x = 5 \u2212 (\u22123)');
  });

  it('works chains backwards', () => {
    const c = { kind: 'chain' as const, steps: [{ op: '-' as const, n: 4 }, { op: '+' as const, n: -6 }], b: -3 };
    expect(backValues(c)).toEqual([-3, 3, 7]);
    expect(chainValues(c, 7)).toEqual([7, 3, -3]);
  });

  it('generates riddles whose solution checks', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      for (const kind of RIDDLE_ROUNDS) {
        const r = genRiddle(rng, kind);
        if (r.kind === 'one') {
          expect(lhs(r, solveOne(r))).toBe(r.b);
          expect(new Set(inverseOptions(r)).size).toBe(3);
        } else {
          const x = solveChain(r);
          expect(chainValues(r, x).at(-1)).toBe(r.b);
          if (kind === 'chain2') expect(r.steps.some((s) => s.op === '-' && s.n < 0)).toBe(true);
        }
      }
    }
  });
});

describe('duel', () => {
  it('generates exchanges with exactly one right comeback', () => {
    for (const seed of SEEDS.slice(0, 100)) {
      const rng = new Rng(seed);
      for (const kind of [...DUEL_KINDS, ...PRACTICE_KINDS]) {
        for (const foe of ['minusbart', 'espadon'] as const) {
          const e = genExchange(rng, kind, foe);
          if (e.comeback.mode === 'cards') {
            const texts = e.comeback.options.map((o) => o.de);
            expect(new Set(texts).size).toBe(texts.length);
            expect(e.comeback.right).toBeGreaterThanOrEqual(0);
          } else expect(Number.isInteger(e.comeback.answer)).toBe(true);
          expect(e.tip.en.length).toBeGreaterThan(0);
        }
      }
    }
  });
});
