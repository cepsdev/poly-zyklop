import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { MINUS, evalOp, fmt, fmtTerm, opSym, sumSignMistake, type Op } from './integers';

/** a − (b op c): the brackets matter because of the minus in front. */
export interface BracketTerm {
  a: number;
  b: number;
  op: Op;
  c: number;
}

export const innerValue = (t: BracketTerm) => evalOp(t.b, t.op, t.c);
export const evalBracket = (t: BracketTerm) => t.a - innerValue(t);
/** The classic mistake: ignoring the brackets and calculating from left to right. */
export const withoutBrackets = (t: BracketTerm) => evalOp(t.a - t.b, t.op, t.c);

/** "(−3) − (−2 + 4)": the first number inside the bracket needs no extra bracket. */
export function fmtBracket(t: BracketTerm): string {
  return `${fmtTerm(t.a)} ${MINUS} (${fmt(t.b)} ${opSym(t.op)} ${fmtTerm(t.c)})`;
}

/** "7 − (3 − 5) = 7 − (−2) = 9" */
export function bracketSteps(t: BracketTerm): string {
  const inner = innerValue(t);
  return `${fmtBracket(t)} = ${fmtTerm(t.a)} ${MINUS} ${fmtTerm(inner)} = ${fmt(evalBracket(t))}`;
}

export function genBracket(rng: Rng, value: number): BracketTerm {
  for (;;) {
    const op: Op = rng.bool() ? '-' : '+';
    const b = rng.int(-9, 9);
    const c = rng.int(-9, 9);
    if (b === 0 || c === 0) continue;
    const t: BracketTerm = { a: value + evalOp(b, op, c), b, op, c };
    if (Math.abs(t.a) > 12 || t.a === 0 || innerValue(t) === 0) continue;
    // Mostly the bracket is negative, so a negative number gets subtracted: 7 − (3 − 5) = 7 − (−2).
    if (innerValue(t) > 0 && (t.a > 0 || rng.bool(0.5))) continue;
    return t;
  }
}

/** A number wall ("Rechenmauer"): every brick is the sum of the two bricks below it. Rows count from the bottom. */
export interface Wall {
  n: number;
  values: number[];
  given: boolean[];
  /** Bottom bricks may show a bracket term whose value has to be calculated first. */
  terms: (BracketTerm | null)[];
}

export const wallSize = (n: number) => (n * (n + 1)) / 2;

export function brickIndex(n: number, row: number, i: number): number {
  let k = 0;
  for (let r = 0; r < row; r++) k += n - r;
  return k + i;
}

export function brickPos(n: number, k: number): { row: number; i: number } {
  let row = 0;
  while (k >= n - row) {
    k -= n - row;
    row++;
  }
  return { row, i: k };
}

export function buildWall(bottom: number[]): number[] {
  const n = bottom.length;
  const v = [...bottom];
  for (let r = 1; r < n; r++) for (let i = 0; i < n - r; i++) v.push(v[brickIndex(n, r - 1, i)] + v[brickIndex(n, r - 1, i + 1)]);
  return v;
}

/** sum: v[k] = v[a] + v[b] (the two below) – diff: v[k] = v[a] − v[b] (above minus neighbour). */
export interface WallStep {
  k: number;
  kind: 'sum' | 'diff';
  a: number;
  b: number;
}

/** Brick-by-brick deduction from the known bricks; null if the wall cannot be filled this way. */
export function deduce(n: number, known: readonly boolean[]): WallStep[] | null {
  const K = [...known];
  const steps: WallStep[] = [];
  for (let changed = true; changed; ) {
    changed = false;
    for (let r = 0; r < n - 1; r++)
      for (let i = 0; i < n - 1 - r; i++) {
        const l = brickIndex(n, r, i);
        const rt = brickIndex(n, r, i + 1);
        const up = brickIndex(n, r + 1, i);
        if (+K[l] + +K[rt] + +K[up] !== 2) continue;
        if (!K[up]) {
          steps.push({ k: up, kind: 'sum', a: l, b: rt });
          K[up] = true;
        } else if (!K[l]) {
          steps.push({ k: l, kind: 'diff', a: up, b: rt });
          K[l] = true;
        } else {
          steps.push({ k: rt, kind: 'diff', a: up, b: l });
          K[rt] = true;
        }
        changed = true;
      }
  }
  return K.every(Boolean) ? steps : null;
}

export function stepTerm(values: readonly number[], s: WallStep): string {
  return s.kind === 'sum'
    ? `${fmtTerm(values[s.a])} + ${fmtTerm(values[s.b])} = ${fmt(values[s.k])}`
    : `${fmtTerm(values[s.a])} ${MINUS} ${fmtTerm(values[s.b])} = ${fmt(values[s.k])}`;
}

export type WallKind = 'up' | 'down' | 'terms' | 'big';
export const WALL_ROUNDS: WallKind[] = ['up', 'down', 'terms', 'big'];

function bottomRow(rng: Rng, n: number, minNeg: number): number[] {
  for (;;) {
    const b = Array.from({ length: n }, () => rng.int(-9, 9));
    if (b.includes(0)) continue;
    if (b.filter((v) => v < 0).length < minNeg || !b.some((v) => v > 0)) continue;
    return b;
  }
}

function subsets(size: number, k: number): number[][] {
  const out: number[][] = [];
  const rec = (start: number, acc: number[]) => {
    if (acc.length === k) {
      out.push([...acc]);
      return;
    }
    for (let i = start; i < size; i++) rec(i + 1, [...acc, i]);
  };
  rec(0, []);
  return out;
}

export function genWall(rng: Rng, kind: WallKind): Wall {
  const n = kind === 'big' ? 4 : 3;
  const size = wallSize(n);
  const limit = kind === 'big' ? 40 : 25;
  for (;;) {
    const values = buildWall(bottomRow(rng, n, 2));
    if (values.some((v) => Math.abs(v) > limit)) continue;
    const terms: (BracketTerm | null)[] = Array(size).fill(null);
    let given: boolean[];
    if (kind === 'up') given = values.map((_, k) => k < n);
    else if (kind === 'terms') {
      given = values.map((_, k) => k === size - 1);
      for (let i = 0; i < n; i++) terms[i] = genBracket(rng, values[i]);
    } else {
      // Pick the givens so that the wall can be solved brick by brick and needs
      // subtractions – at least one of them with a negative number to subtract.
      // The first 'down' wall also needs a subtraction from given bricks only, so Pi can show it.
      const minDiff = kind === 'big' ? 3 : 2;
      const options = subsets(size, n)
        .map((g) => {
          const known = values.map((_, k) => g.includes(k));
          return { known, steps: deduce(n, known) };
        })
        .filter(({ known, steps }) => {
          if (!steps) return false;
          const diffs = steps.filter((s) => s.kind === 'diff');
          if (kind === 'down' && (!known[size - 1] || !diffs.some((s) => known[s.a] && known[s.b]))) return false;
          return diffs.length >= minDiff && diffs.some((s) => values[s.b] < 0);
        });
      if (!options.length) continue;
      given = rng.pick(options).known;
    }
    return { n, values, given, terms };
  }
}

/** Order in which a careful player could fill the wall (term bricks count as calculated first). */
export function wallSteps(w: Wall): WallStep[] {
  const known = w.given.map((g, k) => g || !!w.terms[k]);
  return deduce(w.n, known) ?? [];
}

/** A typical mistake for one brick (null if none recognised). */
export function brickMistake(w: Wall, k: number, answer: number): Loc | null {
  const t = w.terms[k];
  if (t) {
    const inner = innerValue(t);
    if (answer === withoutBrackets(t))
      return loc(
        `Klammer zuerst! Bei ${fmtBracket(t)} musst du erst ausrechnen, was in der Klammer steht.`,
        `Brackets first! In ${fmtBracket(t)} you have to work out the bracket first.`,
      );
    if (answer === t.a + inner)
      return loc(
        `Die Klammer ergibt ${fmt(inner)}. Vor der Klammer steht aber ein Minus: ${fmtTerm(t.a)} ${MINUS} ${fmtTerm(inner)}.`,
        `The bracket gives ${fmt(inner)}. But there is a minus in front of it: ${fmtTerm(t.a)} ${MINUS} ${fmtTerm(inner)}.`,
      );
    if (answer !== 0 && answer === -evalBracket(t))
      return loc(
        'Fast – nur das *Vorzeichen* stimmt nicht. Rechne Schritt für Schritt, die Klammer zuerst.',
        'Almost – only the *sign* is wrong. Work it out step by step, the bracket first.',
      );
    return null;
  }
  const step = wallSteps(w).find((s) => s.k === k);
  if (!step) return null;
  const va = w.values[step.a];
  const vb = w.values[step.b];
  const diff = `${fmtTerm(va)} ${MINUS} ${fmtTerm(vb)}`;
  if (step.kind === 'sum') {
    if (answer === va - vb || answer === vb - va)
      return loc('Die beiden Steine darunter werden *addiert*, nicht subtrahiert.', 'The two bricks below are *added*, not subtracted.');
    const sum = va + vb;
    if (sum !== 0 && answer === -sum) return sumSignMistake(va, vb);
    return null;
  }
  if (answer === va + vb && vb < 0)
    return loc(
      `Rechne ${diff}. Eine negative Zahl subtrahieren heißt ihre *Gegenzahl addieren*: ${diff} = ${fmtTerm(va)} + ${-vb}.`,
      `Calculate ${diff}. Subtracting a negative number means *adding its opposite*: ${diff} = ${fmtTerm(va)} + ${-vb}.`,
    );
  if (answer === va + vb)
    return loc(
      `Gesucht ist die Zahl, die zusammen mit ${fmt(vb)} genau ${fmt(va)} ergibt. Dafür musst du *subtrahieren*: ${diff}.`,
      `You are looking for the number that gives exactly ${fmt(va)} together with ${fmt(vb)}. So you have to *subtract*: ${diff}.`,
    );
  if (answer === vb - va)
    return loc(
      `Verkehrt herum! Der obere Stein ist die Summe – rechne *oben minus Nachbar*: ${diff}.`,
      `The wrong way round! The upper brick is the sum – calculate *top minus neighbour*: ${diff}.`,
    );
  return null;
}
