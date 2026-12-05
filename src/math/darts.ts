/**
 * Darts in Penny's pub (Piratenhafen). The board carries the numbers −10 … 10: the positive numbers on the right half,
 * their opposites exactly opposite on the left half, and the bull's-eye in the middle counts 0 – like a number line
 * folded around zero. Poly has only one eye, so he never has to close one: he hits whatever he aims at.
 */
import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { MINUS, fmt, fmtTerm } from './integers';

/** Sector values clockwise from the top; sector i + 10 lies opposite sector i and carries the opposite number. */
const HALF = [5, 9, 2, 7, 4, 10, 1, 8, 3, 6];
export const BOARD: number[] = [...HALF, ...HALF.map((v) => -v)];
export const BULL = 0;

/** Centre angle of sector i in radians, clockwise from the top. */
export const sectorAngle = (i: number) => (i * 2 * Math.PI) / BOARD.length;
export const sectorOf = (v: number) => BOARD.indexOf(v);

export type DartsKind = 'score' | 'target' | 'countdown' | 'match';
export const DARTS_ROUNDS: DartsKind[] = ['score', 'target', 'countdown', 'match'];

export type DartsTask =
  /** Three darts are stuck in the board: how many points? */
  | { kind: 'score'; darts: number[] }
  /** Throw exactly `target` with three darts, at least one on a plus and one on a minus field. */
  | { kind: 'target'; target: number }
  /** Pirate countdown: rest − dart after every throw; two darts are thrown, the third must finish on exactly 0. */
  | { kind: 'countdown'; start: number; darts: number[] }
  /** The match: the rival's three darts are shown; Poly needs exactly 0 with three different fields, no bull. */
  | { kind: 'match'; rival: number[] };

export const dartsSum = (darts: readonly number[]) => darts.reduce((s, v) => s + v, 0);
/** "7 + (−3) + (−7)" */
export const dartsTerm = (darts: readonly number[]) => darts.map((v) => fmtTerm(v)).join(' + ');

const FIELDS = BOARD;

function genScore(rng: Rng): DartsTask {
  for (;;) {
    const a = rng.pick(FIELDS);
    // half of the time a pair of opposite numbers: clever adding first
    const b = rng.bool(0.5) ? -a : rng.pick(FIELDS);
    const c = rng.pick(FIELDS);
    const darts = rng.shuffle([a, b, c]);
    if (new Set(darts).size < 3) continue;
    if (!darts.some((v) => v < 0) || !darts.some((v) => v > 0)) continue;
    const s = dartsSum(darts);
    if (s === 0 || Math.abs(s) > 15) continue;
    // the opposites should not simply stand next to each other at the start
    if (darts[0] === -darts[1]) continue;
    return { kind: 'score', darts };
  }
}

function genTarget(rng: Rng): DartsTask {
  const target = rng.pick([-1, 1]) * rng.int(6, 16);
  return { kind: 'target', target };
}

/** The rests after each dart of the countdown (the start is not included). */
export function countRests(start: number, darts: readonly number[]): number[] {
  const out: number[] = [];
  let r = start;
  for (const d of darts) out.push((r -= d));
  return out;
}

function genCountdown(rng: Rng): DartsTask {
  for (;;) {
    const start = rng.int(6, 15);
    const darts = [rng.pick(FIELDS), rng.pick(FIELDS)];
    if (!darts.some((v) => v < 0)) continue;
    const [r1, r2] = countRests(start, darts);
    if (r2 === 0 || Math.abs(r2) > 10 || Math.abs(r1) > 20 || r1 === 0) continue;
    // the negative dart must not be the obvious last one: it should raise the rest during the game
    if (darts[1] > 0 && darts[0] > 0) continue;
    // sometimes the rest drops below zero and a minus field has to finish
    if (rng.bool(0.4) && r2 > 0) continue;
    return { kind: 'countdown', start, darts };
  }
}

function genMatch(rng: Rng): DartsTask {
  for (;;) {
    const rival = [rng.pick(FIELDS), rng.pick(FIELDS), rng.pick(FIELDS)];
    const s = dartsSum(rival);
    if (new Set(rival).size < 3 || Math.abs(s) < 1 || Math.abs(s) > 2) continue;
    if (!rival.some((v) => v < 0) || !rival.some((v) => v > 0)) continue;
    if (rival.some((v, i) => rival.includes(-v) && rival.indexOf(-v) !== i)) continue;
    return { kind: 'match', rival };
  }
}

export function genDartsTask(rng: Rng, kind: DartsKind): DartsTask {
  switch (kind) {
    case 'score':
      return genScore(rng);
    case 'target':
      return genTarget(rng);
    case 'countdown':
      return genCountdown(rng);
    case 'match':
      return genMatch(rng);
  }
}

/** "7 + (−3) + (−7) = 7 + (−7) + (−3) = 0 + (−3) = −3" – opposites first, otherwise left to right. */
export function scoreSteps(darts: readonly number[]): string {
  const [a, b, c] = darts;
  const term = dartsTerm(darts);
  const sum = dartsSum(darts);
  const pairs: [number, number, number][] = [
    [a, b, c],
    [a, c, b],
    [b, c, a],
  ];
  const opp = pairs.find(([x, y]) => x === -y);
  if (opp) {
    const [x, y, z] = opp;
    const sorted = `${fmtTerm(x)} + ${fmtTerm(y)} + ${fmtTerm(z)}`;
    return sorted === term ? `${term} = 0 + ${fmtTerm(z)} = ${fmt(sum)}` : `${term} = ${sorted} = 0 + ${fmtTerm(z)} = ${fmt(sum)}`;
  }
  return `${term} = ${fmtTerm(a + b)} + ${fmtTerm(c)} = ${fmt(sum)}`;
}

export function scoreMistake(darts: readonly number[], answer: number): Loc | null {
  const s = dartsSum(darts);
  if (answer === s) return null;
  const abs = darts.reduce((t, v) => t + Math.abs(v), 0);
  if (answer === abs)
    return loc('Die *roten* Felder zählen *negativ* – sie ziehen Punkte ab!', 'The *red* fields count *negative* – they take points away!');
  if (answer === -s) return loc('Das *Vorzeichen* stimmt nicht. Was überwiegt: Plus oder Minus?', 'The *sign* is wrong. What is bigger: the plus or the minus part?');
  return null;
}

const plural = (n: number) => (n === 1 ? loc('Pfeil', 'dart') : loc('Pfeile', 'darts'));

/** Why three picked fields do not solve a target task (null: they do). */
export function targetCheck(target: number, picks: readonly number[]): Loc | null {
  if (picks.length < 3) {
    const n = 3 - picks.length;
    return loc(`Noch ${n} ${plural(n).de}!`, `${n} more ${plural(n).en}!`);
  }
  if (!picks.some((v) => v > 0) || !picks.some((v) => v < 0))
    return loc('Mindestens ein Pfeil muss ein *Plus*-Feld und einer ein *Minus*-Feld treffen.', 'At least one dart must hit a *plus* field and one a *minus* field.');
  const s = dartsSum(picks);
  if (s !== target)
    return loc(`${dartsTerm(picks)} = ${fmt(s)} – das sind nicht ${fmt(target)}.`, `${dartsTerm(picks)} = ${fmt(s)} – that is not ${fmt(target)}.`);
  return null;
}

/** One solution for a target task: the biggest field towards the target, a small one against it, the rest. */
export function targetSolution(target: number): number[] {
  const dir = Math.sign(target);
  for (let against = 1; against <= 10; against++) {
    const rest = target + dir * against;
    // split rest into two fields with the same sign as the target
    for (let a = 10; a >= 1; a--) {
      const b = Math.abs(rest) - a;
      if (b >= 1 && b <= 10) return [dir * a, dir * b, -dir * against];
    }
  }
  throw new Error('no solution');
}

export function countMistake(rest: number, dart: number, answer: number): Loc | null {
  const right = rest - dart;
  if (answer === right) return null;
  if (answer === rest + dart)
    return dart < 0
      ? loc(
          `Ein Minus-Feld *erhöht* den Rest: ${fmtTerm(rest)} ${MINUS} ${fmtTerm(dart)} – das Gegenteil von ${MINUS}${-dart} ist +${-dart}.`,
          `A minus field *raises* the rest: ${fmtTerm(rest)} ${MINUS} ${fmtTerm(dart)} – the opposite of ${MINUS}${-dart} is +${-dart}.`,
        )
      : loc(`Der Pfeil wird vom Rest *abgezogen*: ${fmtTerm(rest)} ${MINUS} ${dart}.`, `The dart is *subtracted* from the rest: ${fmtTerm(rest)} ${MINUS} ${dart}.`);
  return null;
}

/** Why the last dart of the countdown does not finish on exactly 0 (null: it does). */
export function finishCheck(rest: number, dart: number): Loc | null {
  const left = rest - dart;
  if (left === 0) return null;
  const calc = `${fmt(rest)} ${MINUS} ${fmtTerm(dart)} = ${fmt(left)}`;
  if (dart === -rest)
    return loc(
      `${calc} – das Gegenteil des Rests *verdoppelt* ihn! Du brauchst das Feld, das *genauso groß* ist wie der Rest.`,
      `${calc} – the opposite of the rest *doubles* it! You need the field that is *equal* to the rest.`,
    );
  return loc(`${calc} – das ist noch nicht 0.`, `${calc} – that is not 0 yet.`);
}

/** Distance of a score from zero – the absolute value: closer to zero wins. */
export const distance = (score: number) => Math.abs(score);

/** Why a typed distance from zero is wrong (null: it is right). */
export function distanceMistake(score: number, answer: number): Loc | null {
  if (answer === distance(score)) return null;
  if (answer < 0)
    return loc(
      `Ein Abstand ist *nie negativ*. Zähl auf dem Zahlenstrahl die Schritte von ${fmt(score)} bis zur 0.`,
      `A distance is *never negative*. Count the steps from ${fmt(score)} to 0 on the number line.`,
    );
  return null;
}

/** Why three picked fields do not beat the rival's darts (null: they do – closer to zero than his score). */
export function matchCheck(picks: readonly number[], rival: readonly number[]): Loc | null {
  if (picks.length < 3) {
    const n = 3 - picks.length;
    return loc(`Noch ${n} ${plural(n).de}!`, `${n} more ${plural(n).en}!`);
  }
  if (picks.includes(BULL)) return loc('Das Bull ist heute verboten – Pennys Hausregel!', 'The bull is not allowed today – Penny’s house rule!');
  if (new Set(picks).size < 3) return loc('Drei *verschiedene* Felder, sagt die Hausregel.', 'Three *different* fields, says the house rule.');
  const s = dartsSum(picks);
  const r = dartsSum(rival);
  const [ds, dr] = [distance(s), distance(r)];
  const calc = `${dartsTerm(picks)} = ${fmt(s)}`;
  if (ds === dr)
    return loc(
      `${calc}: ${ds} von der Null entfernt – genau wie Minusbarts ${fmt(r)}. Unentschieden gewinnt keinen Säbel!`,
      `${calc}: ${ds} away from zero – just like Minusbeard’s ${fmt(r)}. A draw doesn’t win the sabre!`,
    );
  if (ds > dr)
    return loc(
      `${calc}: ${ds} von der Null entfernt. Minusbarts ${fmt(r)} ist nur ${dr} entfernt – er liegt näher an der Null.`,
      `${calc}: ${ds} away from zero. Minusbeard’s ${fmt(r)} is only ${dr} away – he is closer to zero.`,
    );
  return null;
}

/** Three different fields with the sum 0 (no pair of opposites possible – the third would have to be 0). */
export function matchSolution(rng: Rng): number[] {
  for (;;) {
    const a = rng.int(1, 9);
    const b = rng.int(1, 10 - a);
    if (a === b) continue;
    const sign = rng.pick([-1, 1]);
    return rng.shuffle([sign * a, sign * b, -sign * (a + b)]);
  }
}
