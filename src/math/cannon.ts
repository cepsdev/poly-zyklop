import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { fmt, fmtSigned, fmtTerm, sumSignMistake } from './integers';

/**
 * Cannon ballistics without formulas: the height changes by the "rise" in the first tick,
 * and gravity takes away 2 of that change in every further tick (rise, rise − 2, rise − 4, …).
 * Added up this is the parabola h(t) = t·(rise + 1) − t², the distance is x = powder · t.
 */
export const RISE_MIN = 1;
export const RISE_MAX = 8;
export const POWDER_MIN = 1;
export const POWDER_MAX = 3;
/** Height of the water surface relative to the muzzle (deck height = 0). */
export const WATER = -6;
export const GRAVITY = 2;
/** Top of the rock in the reef gate: above the highest arc (rise 8 peaks at 20.25), so no ball can fly over it. */
export const ROCK_TOP = 22;

export interface Shot {
  rise: number;
  powder: number;
}

/** Height change during tick k (k = 1, 2, …). */
export const tickChange = (rise: number, k: number): number => rise - GRAVITY * (k - 1);
/** Height after t ticks – also in between ticks. */
export const heightAt = (rise: number, t: number): number => t * (rise + 1) - t * t;
export const distAt = (s: Shot, t: number): number => s.powder * t;
/** The changes rise … −rise cancel, so the ball is back at deck height after rise + 1 ticks. */
export const landTick = (rise: number): number => rise + 1;

/** Moment the ball reaches the water. */
export function waterTime(rise: number): number {
  const b = rise + 1;
  return (b + Math.sqrt(b * b - 4 * WATER)) / 2;
}

/** Height when the ball passes distance x, or null if it is in the water before. */
export function heightAtDist(s: Shot, x: number): number | null {
  const t = x / s.powder;
  return t <= waterTime(s.rise) ? heightAt(s.rise, t) : null;
}

export interface TableRow {
  t: number;
  change: number;
  h: number;
  x: number;
}

/** Flight table: one row per whole tick as long as the ball is above the water. */
export function shotTable(s: Shot): TableRow[] {
  const rows: TableRow[] = [];
  for (let t = 1; heightAt(s.rise, t) >= WATER; t++) rows.push({ t, change: tickChange(s.rise, t), h: heightAt(s.rise, t), x: distAt(s, t) });
  return rows;
}

export interface CannonTarget {
  x: number;
  h: number;
  r: number;
}

/** A pillar or rock face reaching from the water up to `top`: the ball cannot pass below that. */
export interface Obstacle {
  x: number;
  top: number;
}

export interface Flight {
  result: 'hit' | 'blocked' | 'water';
  /** Moment the flight ends (hit, crash or splash). */
  tEnd: number;
  obstacle: number;
}

const DT = 0.005;

export function fly(s: Shot, target: CannonTarget | null, obstacles: readonly Obstacle[]): Flight {
  const tw = waterTime(s.rise);
  let tBlock = Infinity;
  let obstacle = -1;
  obstacles.forEach((o, i) => {
    const t = o.x / s.powder;
    if (t < tw && t < tBlock && heightAt(s.rise, t) <= o.top) {
      tBlock = t;
      obstacle = i;
    }
  });
  const tMax = Math.min(tw, tBlock);
  if (target)
    for (let i = 0; i * DT <= tMax; i++) {
      const t = i * DT;
      const dx = distAt(s, t) - target.x;
      const dh = heightAt(s.rise, t) - target.h;
      if (dx * dx + dh * dh <= target.r * target.r) return { result: 'hit', tEnd: t, obstacle: -1 };
    }
  return obstacle >= 0 ? { result: 'blocked', tEnd: tBlock, obstacle } : { result: 'water', tEnd: tw, obstacle: -1 };
}

export const ALL_SHOTS: readonly Shot[] = (() => {
  const out: Shot[] = [];
  for (let rise = RISE_MIN; rise <= RISE_MAX; rise++) for (let powder = POWDER_MIN; powder <= POWDER_MAX; powder++) out.push({ rise, powder });
  return out;
})();

/** Fill in the heights of a flight table (the changes are given). */
export interface TableTask {
  kind: 'table';
  shot: Shot;
}

/**
 * land: target on a coral pillar at deck height; below: Minusbart's barrel floating below deck height;
 * obstacle: a rock in the way only lets high arcs through; rock: the weak spot of the rock in the reef gate.
 */
export interface AimTask {
  kind: 'land' | 'below' | 'obstacle' | 'rock';
  target: CannonTarget;
  obstacles: Obstacle[];
  /** A shot that hits the target exactly at a whole tick. */
  solution: Shot;
  tick: number;
}

export type CannonTask = TableTask | AimTask;
export type CannonKind = CannonTask['kind'];

/** Target practice in the lagoon; the rock in the reef gate comes afterwards on its own. */
export const CANNON_ROUNDS: CannonKind[] = ['table', 'land', 'below', 'obstacle'];

export const hits = (task: AimTask, s: Shot): boolean => fly(s, task.target, task.obstacles).result === 'hit';
export const aimSolutions = (task: AimTask): Shot[] => ALL_SHOTS.filter((s) => hits(task, s));

function makeAim(rng: Rng, kind: AimTask['kind']): AimTask | null {
  switch (kind) {
    case 'land': {
      const solution = { rise: rng.int(2, 7), powder: rng.int(1, 3) };
      const tick = landTick(solution.rise);
      const x = distAt(solution, tick);
      if (x < 8 || x > 24) return null;
      const target = { x, h: 0, r: 0.8 };
      return { kind, target, obstacles: [{ x, top: -target.r }], solution, tick };
    }
    case 'below': {
      // After landing at deck height the ball falls on: tick rise + 2 ends at −(rise + 2), for rise 3 that is −5.
      const solution = { rise: 3, powder: rng.int(2, 3) };
      const tick = 5;
      return { kind, target: { x: distAt(solution, tick), h: heightAt(3, tick), r: 0.9 }, obstacles: [], solution, tick };
    }
    case 'obstacle': {
      const solution = { rise: rng.int(4, RISE_MAX), powder: rng.int(1, 3) };
      const tick = rng.int(2, landTick(solution.rise));
      const x = distAt(solution, tick);
      const h = heightAt(solution.rise, tick);
      if (x < 10 || x > 24 || h < 0 || h > 8) return null;
      const target = { x, h, r: 0.8 };
      const ox = rng.int(Math.ceil(x * 0.35), Math.floor(x * 0.65));
      const clear = heightAt(solution.rise, ox / solution.powder);
      if (clear < 4) return null;
      const top = rng.int(2, Math.min(8, Math.floor(clear - 1.2)));
      return { kind, target, obstacles: [{ x, top: h - target.r }, { x: ox, top }], solution, tick };
    }
    case 'rock': {
      const solution = { rise: rng.int(4, RISE_MAX), powder: rng.int(2, 3) };
      const tick = rng.int(3, landTick(solution.rise));
      const x = distAt(solution, tick);
      const h = heightAt(solution.rise, tick);
      if (x < 15 || x > 24 || h < 1 || h > 7) return null;
      const target = { x, h, r: 1 };
      return { kind, target, obstacles: [{ x, top: ROCK_TOP }], solution, tick };
    }
  }
}

export function genCannonTask(rng: Rng, kind: CannonKind): CannonTask {
  if (kind === 'table') return { kind, shot: { rise: rng.int(3, 4), powder: rng.int(2, 3) } };
  for (;;) {
    const task = makeAim(rng, kind);
    if (!task) continue;
    const sols = aimSolutions(task);
    if (sols.length < 1 || sols.length > 3) continue;
    if (!sols.some((s) => s.rise === task.solution.rise && s.powder === task.solution.powder)) continue;
    if (kind === 'obstacle') {
      // The rock in the way must matter: without it a flatter shot would hit as well.
      const free = aimSolutions({ ...task, obstacles: task.obstacles.slice(0, 1) });
      if (free.length <= sols.length) continue;
    }
    return task;
  }
}

/** "Steigung 3: 3, 1, −1, −3 – opposite numbers cancel, the arc is symmetric." */
export function symmetryExplain(rise: number): Loc {
  const changes = Array.from({ length: landTick(rise) }, (_, i) => tickChange(rise, i + 1));
  const pairs: string[] = [];
  for (let c = rise; c > 0; c -= 2) pairs.push(`${c} + ${fmtTerm(-c)} = 0`);
  const list = changes.map(fmtSigned).join(', ');
  const zero = rise % 2 === 0;
  return loc(
    `Die Höhenänderungen sind ${list}. Sie sind paarweise *Gegenzahlen* und heben sich auf: ${pairs.join(', ')}${zero ? ', und die 0 ändert nichts' : ''}. Nach ${landTick(rise)} Takten ist die Kugel also genau wieder auf Deckhöhe – und sie fällt genau so, wie sie gestiegen ist. Diese symmetrische Kurve heißt *Parabel*.`,
    `The height changes are ${list}. They come in pairs of *opposite numbers* that cancel out: ${pairs.join(', ')}${zero ? ', and the 0 changes nothing' : ''}. So after ${landTick(rise)} ticks the ball is exactly back at deck height – and it falls just the way it rose. This symmetric curve is called a *parabola*.`,
  );
}

/** "3 → 4 → 3 → 0 → −5" */
export function heightWalk(rise: number, ticks: number): string {
  return [0, ...Array.from({ length: ticks }, (_, i) => heightAt(rise, i + 1))].map(fmt).join(' → ');
}

export function shotName(s: Shot): Loc {
  return loc(`Steigung ${s.rise}, Pulver ${s.powder}`, `rise ${s.rise}, powder ${s.powder}`);
}

export function aimExplain(task: AimTask, s: Shot = task.solution): Loc {
  const tick = Math.round(task.target.x / s.powder);
  const exact = tick * s.powder === task.target.x && heightAt(s.rise, tick) === task.target.h;
  const name = shotName(s);
  if (!exact)
    return loc(
      `Treffer mit ${name.de}! Die Kugel trifft das Ziel zwischen zwei Takten.`,
      `A hit with ${name.en}! The ball hits the target between two ticks.`,
    );
  const walk = heightWalk(s.rise, tick);
  const deck =
    tick > landTick(s.rise)
      ? loc(
          ` Nach ${landTick(s.rise)} Takten ist sie wieder auf Deckhöhe, dann geht es ins Negative.`,
          ` After ${landTick(s.rise)} ticks it is back at deck height, then it goes negative.`,
        )
      : loc('', '');
  return loc(
    `${name.de}: Die Höhen sind ${walk}.${deck.de} Beim ${tick}. Takt ist die Kugel bei x = ${task.target.x} auf Höhe ${fmt(task.target.h)} – genau am Ziel!`,
    `${capital(name.en)}: the heights are ${walk}.${deck.en} At tick ${tick} the ball is at x = ${task.target.x} at height ${fmt(task.target.h)} – right on target!`,
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What went wrong with a missed shot, in numbers. */
export function missText(task: AimTask, s: Shot): Loc {
  const f = fly(s, task.target, task.obstacles);
  const { x, h } = task.target;
  if (f.result === 'blocked') {
    const o = task.obstacles[f.obstacle];
    const hb = fmt(Math.round(heightAt(s.rise, f.tEnd) * 10) / 10);
    if (o.x === x && o.top < h)
      return loc(
        `Zu tief: Bei x = ${x} ist die Kugel erst auf Höhe ${hb} und kracht gegen die Säule. Das Ziel ist auf Höhe ${fmt(h)}.`,
        `Too low: at x = ${x} the ball is only at height ${hb} and crashes into the pillar. The target is at height ${fmt(h)}.`,
      );
    if (o.x === x)
      return loc(
        `Die Kugel prallt bei Höhe ${hb} gegen den Felsen. Die Schwachstelle ist auf Höhe ${fmt(h)}.`,
        `The ball bounces off the rock at height ${hb}. The weak spot is at height ${fmt(h)}.`,
      );
    return loc(
      `Zu flach: Bei x = ${o.x} ist die Kugel nur auf Höhe ${hb} und kracht gegen das Hindernis (Höhe ${fmt(o.top)}).`,
      `Too flat: at x = ${o.x} the ball is only at height ${hb} and crashes into the obstacle (height ${fmt(o.top)}).`,
    );
  }
  const hx = heightAtDist(s, x);
  if (hx === null) {
    const xw = Math.round(distAt(s, waterTime(s.rise)) * 10) / 10;
    return loc(
      `Zu kurz: Die Kugel fällt schon bei x ≈ ${xw} ins Wasser. Das Ziel ist bei x = ${x}.`,
      `Too short: the ball already falls into the water at x ≈ ${xw}. The target is at x = ${x}.`,
    );
  }
  const hr = fmt(Math.round(hx * 10) / 10);
  if (hx > h)
    return loc(
      `Zu hoch: Bei x = ${x} ist die Kugel auf Höhe ${hr}, das Ziel aber auf Höhe ${fmt(h)}.`,
      `Too high: at x = ${x} the ball is at height ${hr}, but the target is at height ${fmt(h)}.`,
    );
  return loc(
    `Zu tief: Bei x = ${x} ist die Kugel auf Höhe ${hr}, das Ziel aber auf Höhe ${fmt(h)}.`,
    `Too low: at x = ${x} the ball is at height ${hr}, but the target is at height ${fmt(h)}.`,
  );
}

export function aimHints(task: AimTask): Loc[] {
  const first = loc(
    'Im ersten Takt steigt die Kugel um die Steigung, danach jedes Mal um 2 weniger. Und mit jedem Takt fliegt sie so weit, wie das Pulver angibt.',
    'In the first tick the ball rises by the rise, then by 2 less every tick. And every tick it flies as far forward as the powder says.',
  );
  const { x, h } = task.target;
  switch (task.kind) {
    case 'land':
      return [
        first,
        loc(
          `Das Ziel ist auf Deckhöhe 0. Mit Steigung s ist die Kugel nach s + 1 Takten wieder auf Höhe 0. Wie viele Takte braucht sie bis x = ${x} – mit Pulver 1, 2 oder 3?`,
          `The target is at deck height 0. With rise s the ball is back at height 0 after s + 1 ticks. How many ticks does it need to reach x = ${x} – with powder 1, 2 or 3?`,
        ),
      ];
    case 'below':
      return [
        first,
        loc(
          `Das Fass liegt *unter* Deckhöhe, bei ${fmt(h)}. Nach der Landung auf Deckhöhe fällt die Kugel weiter ins Negative. Schau in deine Tabelle: Bei welcher Steigung kommt ${fmt(h)} vor?`,
          `The barrel is *below* deck height, at ${fmt(h)}. After passing deck height the ball keeps falling into the negative. Look at your table: for which rise does ${fmt(h)} appear?`,
        ),
      ];
    case 'obstacle':
      return [
        first,
        loc(
          'Eine flache Bahn kracht gegen das Hindernis. Nimm eine größere Steigung und dafür weniger Pulver – dann fliegt die Kugel steil darüber.',
          'A flat arc crashes into the obstacle. Take a bigger rise and less powder instead – then the ball flies steeply over it.',
        ),
      ];
    case 'rock':
      return [
        first,
        loc(
          `Die Schwachstelle ist bei x = ${x} auf Höhe ${fmt(h)}. Rechne für jedes Pulver aus, nach wie vielen Takten die Kugel bei x = ${x} ist – und welche Steigung dann die richtige Höhe ergibt.`,
          `The weak spot is at x = ${x}, height ${fmt(h)}. For each powder, work out after how many ticks the ball reaches x = ${x} – and which rise gives the right height then.`,
        ),
      ];
  }
}

/** Heights of the table task, explained tick by tick: "3 + 1 = 4". */
export function tableExplain(s: Shot): Loc {
  const rows = shotTable(s);
  const steps = rows.map((r, i) => `${fmtTerm(i ? rows[i - 1].h : 0)} + ${fmtTerm(r.change)} = ${fmt(r.h)}`).join('; ');
  return loc(`Immer alte Höhe plus Änderung: ${steps}.`, `Always old height plus change: ${steps}.`);
}

export const changeLabel = (c: number): string => fmtSigned(c);

/** "4 + (−1)": old height plus change in tick t. */
export const tableTerm = (s: Shot, t: number): string => `${fmtTerm(heightAt(s.rise, t - 1))} + ${fmtTerm(tickChange(s.rise, t))}`;

/** A typical mistake in the height of tick t of the flight table (the heights before are right), or null. */
export function tableMistake(s: Shot, t: number, answer: number): Loc | null {
  const prev = heightAt(s.rise, t - 1);
  const c = tickChange(s.rise, t);
  const right = prev + c;
  const sum = tableTerm(s, t);
  if (c < 0 && answer === prev - c)
    return loc(
      `Die Änderung ${fmt(c)} ist negativ – die Kugel *sinkt* schon. Rechne ${sum}.`,
      `The change ${fmt(c)} is negative – the ball is already *sinking*. Calculate ${sum}.`,
    );
  if (c > 0 && answer === prev - c)
    return loc(
      `Die Änderung ${fmtSigned(c)} ist positiv – die Kugel *steigt* noch. Rechne ${sum}.`,
      `The change ${fmtSigned(c)} is positive – the ball is still *rising*. Calculate ${sum}.`,
    );
  if (answer === c && prev !== 0)
    return loc(
      `Das ist nur die Änderung. Vorher war die Kugel auf Höhe ${fmt(prev)} – rechne ${sum}.`,
      `That is only the change. Before, the ball was at height ${fmt(prev)} – calculate ${sum}.`,
    );
  if (right !== 0 && answer === -right) return sumSignMistake(prev, c);
  return null;
}
