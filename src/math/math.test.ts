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
