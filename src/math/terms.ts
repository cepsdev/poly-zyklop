/**
 * Maestro Espadon's fencing school (Piratenhafen): the structure of terms. A blow is a term, the parry its value.
 * What is calculated *last* names the term (sum or difference); words ↔ terms with the technical terms.
 */
import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { evalOp, fmt, fmtTerm, opSym, type Op } from './integers';

export interface TermNode {
  op: Op;
  l: Term;
  r: Term;
}
export type Term = number | TermNode;

export const isNum = (t: Term): t is number => typeof t === 'number';
export const node = (l: Term, op: Op, r: Term): TermNode => ({ op, l, r });

export function termValue(t: Term): number {
  return isNum(t) ? t : evalOp(termValue(t.l), t.op, termValue(t.r));
}

function f(t: Term, firstInBracket: boolean): string {
  if (isNum(t)) return firstInBracket ? fmt(t) : fmtTerm(t);
  const l = isNum(t.l) ? f(t.l, firstInBracket) : `(${f(t.l, true)})`;
  const r = isNum(t.r) ? f(t.r, false) : `(${f(t.r, true)})`;
  return `${l} ${opSym(t.op)} ${r}`;
}

/** "(−3) − (5 + (−8))": compound parts always in brackets, negative numbers too (except first in a bracket). */
export const fmtT = (t: Term) => f(t, false);

/** A part of a term as it is written on its own: "5 + (−8)". */
export const fmtPart = (t: Term) => (isNum(t) ? fmt(t) : f(t, true));

export const TERM_KIND: Record<Op, Loc> = { '+': loc('Summe', 'sum'), '-': loc('Differenz', 'difference') };

/** "(−3) − (5 + (−8)) = (−3) − (−3) = 0"; the result without brackets: "… = −16" */
export function termSteps(t: Term): string {
  const out = [fmtT(t)];
  let cur = t;
  while (!isNum(cur)) {
    cur = reduceOnce(cur);
    out.push(isNum(cur) ? fmt(cur) : fmtT(cur));
  }
  return out.join(' = ');
}

/** Works out the innermost brackets (all parts that are already numbers on both sides). */
function reduceOnce(t: TermNode): Term {
  if (isNum(t.l) && isNum(t.r)) return evalOp(t.l, t.op, t.r);
  return node(isNum(t.l) ? t.l : reduceOnce(t.l), t.op, isNum(t.r) ? t.r : reduceOnce(t.r));
}

/** Names of the two parts of the term: minuend/subtrahend or the two addends. */
export function partNames(op: Op): [Loc, Loc] {
  return op === '-'
    ? [loc('Minuend', 'minuend'), loc('Subtrahend', 'subtrahend')]
    : [loc('1. Summand', '1st addend'), loc('2. Summand', '2nd addend')];
}

/** "Zuletzt wird subtrahiert: (−3) − (…) ist eine Differenz." */
export function nameExplain(t: TermNode): Loc {
  const [n1, n2] = partNames(t.op);
  const verb = t.op === '+' ? loc('addiert', 'added') : loc('subtrahiert', 'subtracted');
  const kind = TERM_KIND[t.op];
  let s = loc(
    `Zuletzt wird *${verb.de}* – also ist der Term eine *${kind.de}*. ${n1.de}: ${fmtPart(t.l)}, ${n2.de}: ${fmtPart(t.r)}.`,
    `The last step is *${verb.en}* – so the term is a *${kind.en}*. ${n1.en}: ${fmtPart(t.l)}, ${n2.en}: ${fmtPart(t.r)}.`,
  );
  const neg = isNum(t.r) && t.r < 0;
  if (neg)
    s = loc(
      `${s.de}\nDas Minus in ${fmtTerm(t.r as number)} ist nur ein *Vorzeichen*, kein Rechenzeichen.`,
      `${s.en}\nThe minus in ${fmtTerm(t.r as number)} is only a *sign* of the number, not an operation.`,
    );
  return s;
}

// ---------- words ----------

export type Style = 'noun' | 'verb';

function phraseDe(t: Term, dat: boolean): string {
  if (isNum(t)) return fmt(t);
  return `${dat ? 'der' : 'die'} ${t.op === '+' ? 'Summe' : 'Differenz'} aus ${phraseDe(t.l, true)} und ${phraseDe(t.r, true)}`;
}

function phraseEn(t: Term): string {
  if (isNum(t)) return fmt(t);
  return `the ${t.op === '+' ? 'sum' : 'difference'} of ${phraseEn(t.l)} and ${phraseEn(t.r)}`;
}

/** "zu −7" / "zur Summe aus …" */
const zuDe = (t: Term) => (isNum(t) ? `zu ${fmt(t)}` : `zur ${phraseDe(t, true).slice(4)}`);

/** The term in words: "Subtrahiere die Summe aus 5 und −8 von −3." / "Berechne die Differenz aus −3 und …" */
export function termWords(t: TermNode, style: Style): Loc {
  if (style === 'noun') return loc(`Berechne ${phraseDe(t, false)}.`, `Work out ${phraseEn(t)}.`);
  return t.op === '+'
    ? loc(`Addiere ${phraseDe(t.r, false)} ${zuDe(t.l)}.`, `Add ${phraseEn(t.r)} to ${phraseEn(t.l)}.`)
    : loc(`Subtrahiere ${phraseDe(t.r, false)} von ${phraseDe(t.l, true)}.`, `Subtract ${phraseEn(t.r)} from ${phraseEn(t.l)}.`);
}

// ---------- generating ----------

const num = (rng: Rng, neg: boolean) => (neg ? -rng.int(1, 9) : rng.int(1, 9));
const anyNum = (rng: Rng) => num(rng, rng.bool(0.5));

/** Two or three numbers; `vz`: a negative number right after the operator (sign vs operation). */
export function genNameTerm(rng: Rng, op: Op, shape: 'two' | 'vz' | 'three'): TermNode {
  if (shape === 'two') return node(anyNum(rng), op, num(rng, false));
  if (shape === 'vz') return node(anyNum(rng), op, num(rng, true));
  const inner = node(anyNum(rng), op === '+' ? '-' : '+', anyNum(rng));
  return rng.bool(0.5) ? node(anyNum(rng), op, inner) : node(inner, op, anyNum(rng));
}

/** Four terms to name: two sums and two differences, with the sign-vs-operation traps. */
export function genNameQuiz(rng: Rng): TermNode[] {
  const ops = rng.shuffle<Op>(['+', '+', '-', '-']);
  const shapes = rng.shuffle<'two' | 'vz' | 'three'>(['vz', 'vz', 'three', rng.pick(['two', 'three'] as const)]);
  for (;;) {
    const terms = ops.map((op, i) => genNameTerm(rng, op, shapes[i]));
    if (new Set(terms.map(fmtT)).size < 4) continue;
    return terms;
  }
}

/** Three numbers with brackets; the inner operation differs from the last one. */
export function genTreeTerm(rng: Rng): TermNode {
  for (;;) {
    const op: Op = rng.pick(['+', '-'] as const);
    const inOp: Op = op === '+' ? '-' : rng.pick(['+', '-'] as const);
    const inner = node(anyNum(rng), inOp, anyNum(rng));
    const t = rng.bool(0.6) ? node(anyNum(rng), op, inner) : node(inner, op, anyNum(rng));
    const iv = termValue(inner);
    const v = termValue(t);
    if (iv === 0 || v === 0 || Math.abs(iv) > 15 || Math.abs(v) > 20) continue;
    // at least two negative numbers in the term
    const nums = leaves(t);
    if (nums.filter((n) => n < 0).length < 2) continue;
    return t;
  }
}

export function leaves(t: Term): number[] {
  return isNum(t) ? [t] : [...leaves(t.l), ...leaves(t.r)];
}

/** Typical wrong readings of a term: Minuend and Subtrahend swapped, brackets moved, operation changed. */
export function variants(t: TermNode): TermNode[] {
  const out: TermNode[] = [];
  const swap = (n: TermNode): TermNode => node(n.r, n.op, n.l);
  if (t.op === '-') out.push(swap(t));
  if (!isNum(t.r) && t.r.op === '-') out.push(node(t.l, t.op, swap(t.r)));
  if (!isNum(t.l) && t.l.op === '-') out.push(node(swap(t.l), t.op, t.r));
  // brackets moved: a op (b op2 c) ↔ (a op b) op2 c
  if (!isNum(t.r)) out.push(node(node(t.l, t.op, t.r.l), t.r.op, t.r.r));
  if (!isNum(t.l)) out.push(node(t.l.l, t.l.op, node(t.l.r, t.op, t.r)));
  out.push(node(t.l, t.op === '+' ? '-' : '+', t.r));
  return out;
}

export function pickVariants(rng: Rng, t: TermNode, n: number): TermNode[] {
  const seen = new Set([fmtT(t)]);
  const out: TermNode[] = [];
  for (const v of rng.shuffle(variants(t))) {
    const s = fmtT(v);
    if (seen.has(s)) continue;
    seen.add(s);
    out.push(v);
    if (out.length === n) break;
  }
  return out;
}

export type FenceKind = 'name' | 'tree' | 'toTerm' | 'toWords';
export const FENCE_ROUNDS: FenceKind[] = ['name', 'tree', 'toTerm', 'toWords'];

export type FenceTask =
  | { kind: 'name'; terms: TermNode[] }
  | { kind: 'tree'; term: TermNode }
  /** Words given, pick the matching term (options[right] is the term). */
  | { kind: 'toTerm'; term: TermNode; style: Style; options: TermNode[]; right: number }
  /** Term given, pick the matching words. */
  | { kind: 'toWords'; term: TermNode; style: Style; options: TermNode[]; right: number };

function withOptions(rng: Rng, kind: 'toTerm' | 'toWords', n: number): FenceTask {
  for (;;) {
    const term = genTreeTerm(rng);
    const wrong = pickVariants(rng, term, n - 1);
    if (wrong.length < n - 1) continue;
    // the verb style (with the order trap) needs a difference at the end
    const style: Style = term.op === '-' && rng.bool(0.7) ? 'verb' : rng.pick(['noun', 'verb'] as const);
    const options = rng.shuffle([term, ...wrong]);
    return { kind, term, style, options, right: options.indexOf(term) };
  }
}

export function genFenceTask(rng: Rng, kind: FenceKind): FenceTask {
  switch (kind) {
    case 'name':
      return { kind, terms: genNameQuiz(rng) };
    case 'tree':
      return { kind, term: genTreeTerm(rng) };
    case 'toTerm':
      return withOptions(rng, kind, 4);
    case 'toWords':
      return withOptions(rng, kind, 3);
  }
}

const same = (a: Term, b: Term) => fmtT(a) === fmtT(b);

/** b is a with minuend and subtrahend swapped somewhere. */
function swapOnly(a: Term, b: Term): boolean {
  if (isNum(a) || isNum(b) || a.op !== b.op) return false;
  if (a.op === '-' && same(a.l, b.r) && same(a.r, b.l)) return true;
  return (same(a.l, b.l) && swapOnly(a.r, b.r)) || (same(a.r, b.r) && swapOnly(a.l, b.l));
}

/** Why the player's term (for words → term) does not match. */
export function readingMistake(right: TermNode, chosen: TermNode): Loc | null {
  if (same(right, chosen)) return null;
  if (swapOnly(right, chosen))
    return loc(
      '*Minuend* und *Subtrahend* sind vertauscht. „Subtrahiere A von B“ heißt B − A – erst kommt das, *wovon* abgezogen wird.',
      'The *minuend* and the *subtrahend* are swapped. “Subtract A from B” means B − A – first comes what is subtracted *from*.',
    );
  if (right.op !== chosen.op && same(right.l, chosen.l) && same(right.r, chosen.r))
    return loc('Die *letzte* Rechnung stimmt nicht: Summe heißt +, Differenz heißt −.', 'The *last* operation is wrong: sum means +, difference means −.');
  return loc(
    'Die *Klammern* sitzen anders: Was zusammengehört, steht in einer Klammer und wird zuerst berechnet.',
    'The *brackets* are in a different place: what belongs together stands in brackets and is worked out first.',
  );
}

// ---------- mistakes while working out ----------

/** The operations of a term in reading order. */
function opsInOrder(t: Term): Op[] {
  return isNum(t) ? [] : [...opsInOrder(t.l), t.op, ...opsInOrder(t.r)];
}

/** The value when the brackets are ignored and the term is simply worked out from left to right. */
export function leftToRight(t: Term): number {
  const nums = leaves(t);
  const ops = opsInOrder(t);
  return ops.reduce((v, op, i) => evalOp(v, op, nums[i + 1]), nums[0]);
}

/** A typical mistake in one step of a term tree, a op b (null if none recognised). */
export function opMistake(a: number, op: Op, b: number, answer: number): Loc | null {
  const v = evalOp(a, op, b);
  if (answer === v) return null;
  const term = `${fmtTerm(a)} ${opSym(op)} ${fmtTerm(b)}`;
  if (op === '+') {
    if (v !== 0 && answer === -v)
      return a < 0 !== b < 0
        ? loc(
            `Das *Vorzeichen* stimmt nicht: Bei ${term} gibt die Zahl mit dem größeren Betrag (${fmt(Math.abs(a) > Math.abs(b) ? a : b)}) das Vorzeichen vor.`,
            `The *sign* is wrong: in ${term} the number with the larger absolute value (${fmt(Math.abs(a) > Math.abs(b) ? a : b)}) decides the sign.`,
          )
        : loc('Fast – nur das *Vorzeichen* stimmt nicht.', 'Almost – only the *sign* is wrong.');
    if (answer === a - b) return loc(`Hier wird *addiert*: ${term}.`, `This step is an *addition*: ${term}.`);
    return null;
  }
  if (b < 0 && answer === a + b)
    return loc(
      `Eine negative Zahl subtrahieren heißt: ihre *Gegenzahl* addieren. ${term} = ${fmtTerm(a)} + ${-b}.`,
      `Subtracting a negative number means adding its *opposite*. ${term} = ${fmtTerm(a)} + ${-b}.`,
    );
  if (v !== 0 && answer === -v)
    return loc(
      `Fast – nur das *Vorzeichen* stimmt nicht. Achte auf die Reihenfolge: ${term}, erst der Minuend, dann wird abgezogen.`,
      `Almost – only the *sign* is wrong. Mind the order: ${term}, first the minuend, then subtract.`,
    );
  if (b > 0 && answer === a + b) return loc(`Hier wird *subtrahiert*: ${term}.`, `This step is a *subtraction*: ${term}.`);
  return null;
}

/** A typical mistake in the value of a whole term (null if none recognised). */
export function valueMistake(t: TermNode, answer: number): Loc | null {
  const v = termValue(t);
  if (answer === v) return null;
  const lr = leftToRight(t);
  if (lr !== v && answer === lr)
    return loc(
      `Klammer zuerst! Du hast einfach von links nach rechts gerechnet. Was in der Klammer steht, gehört zusammen.`,
      `Brackets first! You simply worked from left to right. What stands in the brackets belongs together.`,
    );
  if (v !== 0 && answer === -v) return loc('Fast – nur das *Vorzeichen* stimmt nicht.', 'Almost – only the *sign* is wrong.');
  const lv = termValue(t.l);
  const rv = termValue(t.r);
  const inner = isNum(t.r) ? t.l : t.r;
  const iv = termValue(inner);
  const withInner = (x: number) => (inner === t.l ? evalOp(x, t.op, rv) : evalOp(lv, t.op, x));
  if (!isNum(inner) && answer === iv) {
    const last = inner === t.l ? `${fmtTerm(iv)} ${opSym(t.op)} ${fmtTerm(rv)}` : `${fmtTerm(lv)} ${opSym(t.op)} ${fmtTerm(iv)}`;
    return loc(`Das ist erst der Wert der Klammer. Jetzt noch die letzte Rechnung: ${last} = ?`, `That’s only the bracket’s value. Now the last step: ${last} = ?`);
  }
  if (!isNum(inner) && iv !== 0 && answer === withInner(-iv))
    return loc(`Prüf die Klammer noch einmal: ${fmtPart(inner)} = ?`, `Check the bracket again: ${fmtPart(inner)} = ?`);
  if (t.op === '-' && answer === lv + rv)
    return loc(
      `Zuletzt wird *subtrahiert*: ${fmtTerm(lv)} ${opSym('-')} ${fmtTerm(rv)}. Eine negative Zahl subtrahieren heißt: ihre Gegenzahl addieren.`,
      `The last step *subtracts*: ${fmtTerm(lv)} ${opSym('-')} ${fmtTerm(rv)}. Subtracting a negative number means adding its opposite.`,
    );
  return null;
}

/** Why a blow of the name quiz is not what the player called it – without giving the answer away. */
export function nameMistake(t: TermNode): Loc {
  if (!isNum(t.l) || !isNum(t.r))
    return loc(
      'Was in der Klammer steht, wird *zuerst* gerechnet. Die *letzte* Rechnung steht außerhalb der Klammer.',
      'What stands in the brackets is worked out *first*. The *last* operation stands outside the brackets.',
    );
  const neg = t.r < 0 ? t.r : t.l < 0 ? t.l : null;
  if (neg !== null)
    return loc(
      `Das Minus in ${fmtTerm(neg)} ist nur ein *Vorzeichen* – es gehört zur Zahl. Das Rechenzeichen steht *zwischen* den Zahlen.`,
      `The minus in ${fmtTerm(neg)} is only the *sign* of the number. The operation stands *between* the numbers.`,
    );
  return loc('Das Rechenzeichen steht *zwischen* den beiden Zahlen.', 'The operation sign stands *between* the two numbers.');
}
