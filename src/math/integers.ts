import { loc, type Loc } from '../loc';

/** Typographic minus sign (U+2212) – looks like a real minus, not a hyphen. */
export const MINUS = '\u2212';

export type Op = '+' | '-';

/** −3, 0, 5 */
export function fmt(n: number): string {
  return n < 0 ? MINUS + Math.abs(n) : String(n);
}

/** Negative numbers in terms get brackets, as in German textbooks: (−3) + 5 */
export function fmtTerm(n: number): string {
  return n < 0 ? `(${fmt(n)})` : fmt(n);
}

/** Signed amount for movements / cards: +5, −3 */
export function fmtSigned(n: number): string {
  return n > 0 ? `+${n}` : fmt(n);
}

export function opSym(op: Op): string {
  return op === '+' ? '+' : MINUS;
}

export function evalOp(a: number, op: Op, b: number): number {
  return op === '+' ? a + b : a - b;
}

export function fmtExpr(a: number, op: Op, b: number): string {
  return `${fmtTerm(a)} ${opSym(op)} ${fmtTerm(b)}`;
}

/** Effective movement on the number line: a + b → b, a − b → −b. */
export function effectiveDelta(op: Op, b: number): number {
  return op === '+' ? b : -b;
}

/** Numbers visited when walking from a to b one step at a time (without a, with b). */
export function stepsBetween(a: number, b: number): number[] {
  const out: number[] = [];
  const dir = Math.sign(b - a);
  for (let x = a; x !== b; ) {
    x += dir;
    out.push(x);
  }
  return out;
}

export function dirWord(delta: number): Loc {
  return delta > 0 ? loc('rechts', 'the right') : loc('links', 'the left');
}

export function plankWord(n: number): Loc {
  return n === 1 ? loc('Planke', 'plank') : loc('Planken', 'planks');
}

export function stepWord(n: number): Loc {
  return n === 1 ? loc('Schritt', 'step') : loc('Schritte', 'steps');
}

/** "−6 → −5 → −4" (shortened with … for long walks) */
export function fmtWalk(a: number, b: number, max = 12): string {
  const steps = [a, ...stepsBetween(a, b)];
  if (steps.length <= max) return steps.map(fmt).join(' → ');
  const head = steps.slice(0, 4).map(fmt).join(' → ');
  const tail = steps.slice(-2).map(fmt).join(' → ');
  return `${head} → … → ${tail}`;
}
