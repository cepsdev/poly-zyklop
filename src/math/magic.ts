import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { MINUS, fmt, fmtTerm } from './integers';

/** Lo Shu minus 5: the numbers −4 … 4, every row, column and diagonal adds up to 0. */
export const MAGIC_BASE: readonly number[] = [-3, 2, 1, 4, 0, -4, -1, -2, 3];

export const LINES: readonly (readonly number[])[] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export const lineSum = (sq: readonly number[], line: readonly number[]): number => line.reduce((s, i) => s + sq[i], 0);
export const magicSum = (sq: readonly number[]): number => lineSum(sq, LINES[0]);
export const isMagic = (sq: readonly number[]): boolean => LINES.every((l) => lineSum(sq, l) === magicSum(sq));

const ROTATE = [6, 3, 0, 7, 4, 1, 8, 5, 2];
const MIRROR = [2, 1, 0, 5, 4, 3, 8, 7, 6];

/** One of the 8 rotations / reflections (k = 0 … 7). */
export function symmetry(sq: readonly number[], k: number): number[] {
  let out = [...sq];
  for (let r = 0; r < k % 4; r++) out = ROTATE.map((i) => out[i]);
  if (k >= 4) out = MIRROR.map((i) => out[i]);
  return out;
}

/** Adding k to every stone adds 3·k = k + k + k to every line. */
export const shiftSquare = (sq: readonly number[], k: number): number[] => sq.map((v) => v + k);

export interface FillStep {
  cell: number;
  line: readonly number[];
}

/** The hidden cells can be found one at a time, each from a line in which only that cell is missing. */
export function fillSteps(hidden: readonly number[]): FillStep[] | null {
  const unknown = new Set(hidden);
  const steps: FillStep[] = [];
  for (let changed = true; changed && unknown.size; ) {
    changed = false;
    for (const l of LINES) {
      const u = l.filter((i) => unknown.has(i));
      if (u.length !== 1) continue;
      steps.push({ cell: u[0], line: l });
      unknown.delete(u[0]);
      changed = true;
    }
  }
  return unknown.size ? null : steps;
}

/** "0 − (−3) − 4 = −1": the missing stone is the magic sum minus the other two. */
export function fillTerm(sq: readonly number[], step: FillStep, sum: number): string {
  const [p, q] = step.line.filter((i) => i !== step.cell).map((i) => sq[i]);
  return `${fmtTerm(sum)} ${MINUS} ${fmtTerm(p)} ${MINUS} ${fmtTerm(q)} = ${fmt(sq[step.cell])}`;
}

export type MagicTask =
  /** Magic sum 0 is told, some stones are missing. */
  | { kind: 'missing'; square: number[]; hidden: number[] }
  /** Oktavia adds k to every stone of a zero square: enter the new magic sum and the missing stones. */
  | { kind: 'shift'; base: number[]; k: number; square: number[]; hidden: number[] }
  /** Add up a row of numbers cleverly by merging two at a time. */
  | { kind: 'clever'; nums: number[] };

export type MagicKind = MagicTask['kind'];
export const MAGIC_ROUNDS: MagicKind[] = ['missing', 'shift', 'clever'];

function pickHidden(rng: Rng, count: number): number[] {
  for (;;) {
    const hidden = rng.shuffle([...Array(9).keys()]).slice(0, count);
    if (fillSteps(hidden)) return hidden.sort((a, b) => a - b);
  }
}

export function genMagicTask(rng: Rng, kind: MagicKind): MagicTask {
  switch (kind) {
    case 'missing':
      return { kind, square: symmetry(MAGIC_BASE, rng.int(0, 7)), hidden: pickHidden(rng, 4) };
    case 'shift': {
      const base = symmetry(MAGIC_BASE, rng.int(0, 7));
      const k = rng.pick([-3, -2, 2, 3, 4]);
      return { kind, base, k, square: shiftSquare(base, k), hidden: pickHidden(rng, 5) };
    }
    case 'clever':
      return { kind, nums: genClever(rng) };
  }
}

/** Opposite numbers (sum 0) and round numbers (…, −10, 10, 20, …) make adding easy. */
export const isClever = (a: number, b: number): boolean => (a + b) % 10 === 0;

/** Two clever pairs plus one extra number, all mixed up. */
export function genClever(rng: Rng): number[] {
  const sign = () => (rng.bool() ? 1 : -1);
  for (;;) {
    const a = sign() * rng.int(6, 19);
    const round = sign() * rng.pick([10, 20]);
    const b = sign() * rng.int(3, 17);
    const c = sign() * rng.int(2, 9);
    const nums = [a, -a, b, round - b, c];
    if (nums.some((v) => v === 0 || Math.abs(v) > 19 || v % 10 === 0)) continue;
    if (new Set(nums).size !== nums.length) continue;
    // exactly the two intended clever pairs – no accidental extra ones
    let cleverCount = 0;
    for (let i = 0; i < nums.length; i++) for (let j = i + 1; j < nums.length; j++) if (isClever(nums[i], nums[j])) cleverCount++;
    if (cleverCount !== 2) continue;
    return rng.shuffle(nums);
  }
}

/** "(−7) + 13 + 7 + (−3) + 4" */
export const sumTerm = (nums: readonly number[]): string => nums.map(fmtTerm).join(' + ');

/** The clever pairs of a sum (each number used once) and the numbers left over. */
export function cleverPairs(nums: readonly number[]): { pairs: [number, number][]; rest: number[] } {
  const left = [...nums];
  const pairs: [number, number][] = [];
  // opposite numbers first, then round sums
  for (const want of [(a: number, b: number) => a + b === 0, isClever])
    for (let i = 0; i < left.length; i++)
      for (let j = i + 1; j < left.length; j++)
        if (want(left[i], left[j])) {
          pairs.push([left[i], left[j]]);
          left.splice(j, 1);
          left.splice(i, 1);
          i = -1;
          break;
        }
  return { pairs, rest: left };
}

export function cleverExplain(nums: readonly number[]): Loc {
  const { pairs, rest } = cleverPairs(nums);
  const parts = pairs.map(([a, b]) => `${fmtTerm(a)} + ${fmtTerm(b)} = ${fmt(a + b)}`).join(', ');
  const total = nums.reduce((s, v) => s + v, 0);
  const last = [...pairs.map(([a, b]) => a + b), ...rest].map(fmtTerm).join(' + ');
  return loc(
    `Beim Addieren darfst du die Reihenfolge ändern (*Kommutativgesetz*) und Klammern setzen, wie du willst (*Assoziativgesetz*). Also erst die bequemen Paare: ${parts}. Dann bleibt ${last} = ${fmt(total)}.`,
    `When adding you may change the order (*commutative law*) and group the numbers as you like (*associative law*). So the handy pairs first: ${parts}. That leaves ${last} = ${fmt(total)}.`,
  );
}

/** Comment on one merge: praise opposite numbers and round sums. */
export function mergeComment(a: number, b: number): Loc | null {
  if (a === 0 || b === 0) return null;
  if (a + b === 0)
    return loc(`${fmt(a)} und ${fmt(b)} sind Gegenzahlen – sie heben sich auf!`, `${fmt(a)} and ${fmt(b)} are opposite numbers – they cancel out!`);
  if (isClever(a, b)) return loc(`Eine runde Zahl – schön bequem!`, `A round number – nice and handy!`);
  return null;
}
