/**
 * Ip's backwards riddles (Piratenhafen): equations x + a = b, x − a = b, a − x = b – first by systematic trying,
 * then with the inverse task and the check; finally two-step riddles that are worked backwards.
 */
import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { MINUS, evalOp, fmt, fmtTerm, opSym, type Op } from './integers';

/** plus: x + a = b · minus: x − a = b · from: a − x = b */
export type Form = 'plus' | 'minus' | 'from';

export interface OneStep {
  kind: 'one';
  form: Form;
  a: number;
  b: number;
}

export interface Step {
  op: Op;
  n: number;
}

/** x op₁ n₁ op₂ n₂ = b */
export interface Chain {
  kind: 'chain';
  steps: Step[];
  b: number;
}

export type Riddle = OneStep | Chain;

export type RiddleKind = 'tryPlus' | 'invMinus' | 'invFrom' | 'chain' | 'chain2';
/** One riddle per perch: trying, two inverse tasks (the second with the trap), two chains worked backwards. */
export const RIDDLE_ROUNDS: RiddleKind[] = ['tryPlus', 'invMinus', 'invFrom', 'chain', 'chain2'];

/** Left side of the equation for a value of x. */
export function lhs(r: OneStep, x: number): number {
  return r.form === 'plus' ? x + r.a : r.form === 'minus' ? x - r.a : r.a - x;
}

export function solveOne(r: OneStep): number {
  return r.form === 'plus' ? r.b - r.a : r.form === 'minus' ? r.b + r.a : r.a - r.b;
}

/** "x + 7 = −3", "x − (−4) = 2", "5 − x = −3" */
export function oneEquation(r: OneStep, x = 'x'): string {
  const left = r.form === 'from' ? `${fmtTerm(r.a)} ${MINUS} ${x}` : `${x} ${r.form === 'plus' ? '+' : MINUS} ${fmtTerm(r.a)}`;
  return `${left} = ${fmt(r.b)}`;
}

/** The left side with a number for x: "(−2) + 7" */
export function tryTerm(r: OneStep, x: number): string {
  return r.form === 'from' ? `${fmtTerm(r.a)} ${MINUS} ${fmtTerm(x)}` : `${fmtTerm(x)} ${r.form === 'plus' ? '+' : MINUS} ${fmtTerm(r.a)}`;
}

export type Verdict = 'big' | 'small' | 'right';

/** Too big / too small: compares the left side for the try with the right side b. */
export function tryVerdict(r: OneStep, x: number): Verdict {
  const v = lhs(r, x);
  return v === r.b ? 'right' : v > r.b ? 'big' : 'small';
}

/** Which way to change the try: for x + a and x − a a bigger x gives more, for a − x it gives less. */
export function nextDirection(r: OneStep, x: number): -1 | 0 | 1 {
  const v = tryVerdict(r, x);
  if (v === 'right') return 0;
  const up = r.form === 'from' ? v === 'big' : v === 'small';
  return up ? 1 : -1;
}

/** The inverse task as text: "x = (−3) − 7" */
export function inverseText(r: OneStep): string {
  switch (r.form) {
    case 'plus':
      return `x = ${fmtTerm(r.b)} ${MINUS} ${fmtTerm(r.a)}`;
    case 'minus':
      return `x = ${fmtTerm(r.b)} + ${fmtTerm(r.a)}`;
    case 'from':
      return `x = ${fmtTerm(r.a)} ${MINUS} ${fmtTerm(r.b)}`;
  }
}

/** Card options for the inverse task: the right one first (shuffle before showing). */
export function inverseOptions(r: OneStep): string[] {
  const { a, b } = r;
  const sub = (p: number, q: number) => `x = ${fmtTerm(p)} ${MINUS} ${fmtTerm(q)}`;
  const add = (p: number, q: number) => `x = ${fmtTerm(p)} + ${fmtTerm(q)}`;
  switch (r.form) {
    case 'plus':
      return [sub(b, a), add(b, a), sub(a, b)];
    case 'minus':
      return [add(b, a), sub(b, a), sub(a, b)];
    case 'from':
      return [sub(a, b), sub(b, a), add(b, a)];
  }
}

/** The check: "(−10) + 7 = −3 ✓" */
export function probeText(r: OneStep, x: number): string {
  return `${tryTerm(r, x)} = ${fmt(lhs(r, x))}`;
}

function inRange(...vs: number[]): boolean {
  return vs.every((v) => v !== 0 && Math.abs(v) <= 15);
}

export function genOneStep(rng: Rng, form: Form): OneStep {
  for (;;) {
    const x = rng.int(-12, 12);
    const a = form === 'from' ? rng.int(-6, 9) : rng.pick([-1, 1, 1]) * rng.int(2, 9);
    const r: OneStep = { kind: 'one', form, a, b: 0 };
    r.b = lhs(r, x);
    if (!inRange(x, a, r.b) || r.b === x || Math.abs(x) < 2) continue;
    // the trap needs a negative result or a negative x
    if (form === 'from' && x > 0 && r.b > 0) continue;
    // the try table: the answer should be negative half of the time at least
    if (form === 'plus' && (x > 0) === (r.b > 0) && rng.bool(0.6)) continue;
    // distinct card values
    const { a: p, b: q } = r;
    if (new Set([q - p, q + p, p - q]).size < 3) continue;
    return r;
  }
}

// ---------- chains ----------

export function applyStep(v: number, s: Step): number {
  return evalOp(v, s.op, s.n);
}

/** Values along the chain: [x, after step 1, …, b]. */
export function chainValues(c: Chain, x: number): number[] {
  const out = [x];
  for (const s of c.steps) out.push(applyStep(out[out.length - 1], s));
  return out;
}

/** The step that undoes s: − 4 → + 4, + (−6) → − (−6). */
export const undo = (s: Step): Step => ({ op: s.op === '+' ? '-' : '+', n: s.n });

/** Values when working backwards: [b, …, x]. */
export function backValues(c: Chain): number[] {
  const out = [c.b];
  for (const s of [...c.steps].reverse()) out.push(applyStep(out[out.length - 1], undo(s)));
  return out;
}

export const solveChain = (c: Chain) => backValues(c)[c.steps.length];

/** "− 4", "+ (−6)" */
export const stepText = (s: Step) => `${opSym(s.op)} ${fmtTerm(s.n)}`;

/** Ip's riddle in words (forwards): "I think of a number. I subtract 4, then I add −6. The result is −3." */
export function chainWords(c: Chain): Loc {
  const de = c.steps.map((s, i) => `${i ? 'dann ' : ''}${s.op === '+' ? 'addiere' : 'subtrahiere'} ich ${fmt(s.n)}`);
  const en = c.steps.map((s, i) => `${i ? 'then ' : ''}I ${s.op === '+' ? 'add' : 'subtract'} ${fmt(s.n)}`);
  return loc(
    `Ich denke mir eine Zahl. Zuerst ${de.join(', ')}. Heraus kommt ${fmt(c.b)}.`,
    `I think of a number. First ${en.join(', ')}. The result is ${fmt(c.b)}.`,
  );
}

/** One-step riddles in words. */
export function oneWords(r: OneStep): Loc {
  switch (r.form) {
    case 'plus':
      return loc(
        `Ich denke mir eine Zahl und addiere ${fmt(r.a)}. Heraus kommt ${fmt(r.b)}.`,
        `I think of a number and add ${fmt(r.a)}. The result is ${fmt(r.b)}.`,
      );
    case 'minus':
      return loc(
        `Ich denke mir eine Zahl und subtrahiere ${fmt(r.a)}. Heraus kommt ${fmt(r.b)}.`,
        `I think of a number and subtract ${fmt(r.a)}. The result is ${fmt(r.b)}.`,
      );
    case 'from':
      return loc(
        `Ich subtrahiere meine Zahl von ${fmt(r.a)}. Heraus kommt ${fmt(r.b)}.`,
        `I subtract my number from ${fmt(r.a)}. The result is ${fmt(r.b)}.`,
      );
  }
}

export function genChain(rng: Rng, hard: boolean): Chain {
  for (;;) {
    const x = rng.int(-9, 9);
    const steps: Step[] = [0, 1].map(() => ({ op: rng.pick(['+', '-'] as const), n: rng.pick([-1, 1]) * rng.int(2, 9) }));
    const c: Chain = { kind: 'chain', steps, b: 0 };
    const vs = chainValues(c, x);
    c.b = vs[vs.length - 1];
    if (!vs.every((v) => v !== 0 && Math.abs(v) <= 18) || c.b === x) continue;
    if (!steps.some((s) => s.n < 0)) continue;
    const subNeg = steps.some((s) => s.op === '-' && s.n < 0);
    if (hard !== subNeg) continue;
    if (steps[0].op === steps[1].op && Math.sign(steps[0].n) === Math.sign(steps[1].n)) continue;
    return c;
  }
}

export function genRiddle(rng: Rng, kind: RiddleKind): Riddle {
  switch (kind) {
    case 'tryPlus':
      return genOneStep(rng, 'plus');
    case 'invMinus':
      return genOneStep(rng, 'minus');
    case 'invFrom':
      return genOneStep(rng, 'from');
    case 'chain':
      return genChain(rng, false);
    case 'chain2':
      return genChain(rng, true);
  }
}

/** Why an x is wrong (null: right). */
export function oneMistake(r: OneStep, x: number): Loc | null {
  const right = solveOne(r);
  if (x === right) return null;
  if (r.form === 'from' && x === r.b - r.a)
    return loc(
      `Vorsicht, Falle! Bei ${fmtTerm(r.a)} ${MINUS} x = ${fmt(r.b)} wird x *abgezogen*. Die Umkehraufgabe ist x = ${fmtTerm(r.a)} ${MINUS} ${fmtTerm(r.b)}.`,
      `Careful, a trap! In ${fmtTerm(r.a)} ${MINUS} x = ${fmt(r.b)}, x is *subtracted*. The inverse task is x = ${fmtTerm(r.a)} ${MINUS} ${fmtTerm(r.b)}.`,
    );
  if (r.form !== 'from' && x === (r.form === 'plus' ? r.b + r.a : r.b - r.a))
    return loc('Umkehren heißt: die *Gegenrechnung*. Aus + wird −, aus − wird +.', 'Inverting means doing the *opposite*: + becomes −, − becomes +.');
  return loc(`Probe: ${probeText(r, x)} – nicht ${fmt(r.b)}.`, `Check: ${probeText(r, x)} – not ${fmt(r.b)}.`);
}

/** Why a value on the way back is wrong. */
export function backMistake(prev: number, s: Step, answer: number): Loc | null {
  const u = undo(s);
  const right = applyStep(prev, u);
  if (answer === right) return null;
  if (answer === applyStep(prev, s))
    return loc(
      `Rückwärts wird jeder Schritt *umgekehrt*: Aus ${stepText(s)} wird ${stepText(u)}.`,
      `Going backwards, every step is *reversed*: ${stepText(s)} becomes ${stepText(u)}.`,
    );
  return loc(`${fmtTerm(prev)} ${stepText(u)} = ?`, `${fmtTerm(prev)} ${stepText(u)} = ?`);
}
