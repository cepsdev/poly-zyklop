import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { MINUS, fmt, fmtSigned, fmtTerm, type Op } from './integers';

/** Depth scale at the Blue Hole: sea level = 0, in metres. */
export const BELL_MIN = -12;
export const BELL_MAX = 0;

/**
 * Egon's bell is balanced so that it floats exactly at the surface when nothing hangs on it:
 * its depth is the sum of everything attached. Floats are positive, weights negative.
 */
export interface BellAction {
  kind: 'attach' | 'remove';
  item: number;
}

export const bellDelta = (a: BellAction): number => (a.kind === 'attach' ? a.item : -a.item);
export const applyAction = (pos: number, a: BellAction): number => pos + bellDelta(a);

/** "(−7) − (−3)" */
export function actionTerm(pos: number, a: BellAction): string {
  return `${fmtTerm(pos)} ${a.kind === 'attach' ? '+' : MINUS} ${fmtTerm(a.item)}`;
}

/** The same move written as an addition: "(−7) + 3" */
export function additionTerm(pos: number, a: BellAction): string {
  return `${fmtTerm(pos)} + ${fmtTerm(bellDelta(a))}`;
}

export function itemName(item: number): Loc {
  return item > 0 ? loc(`Schwimmer ${fmtSigned(item)}`, `float ${fmtSigned(item)}`) : loc(`Gewicht ${fmt(item)}`, `weight ${fmt(item)}`);
}

export function actionName(a: BellAction): Loc {
  const n = itemName(a.item);
  return a.kind === 'attach' ? loc(`${n.de} dranhängen`, `attach ${n.en}`) : loc(`${n.de} abnehmen`, `remove ${n.en}`);
}

export type BellTask =
  /** Where does the bell end up after this action? The start is the sum of the attached items. */
  | { kind: 'predict'; start: number; attached: number[]; action: BellAction }
  /** Exactly two of the offered actions bring the bell to the target. */
  | { kind: 'twoWays'; start: number; target: number; attached: number[]; stock: number[] }
  /** Technical terms: tap Minuend, Subtrahend, Differenz. */
  | { kind: 'names'; a: number; op: Op; b: number; ask: TermName[] }
  /** Raise the sunken ship: attach floats and/or remove ballast to reach the target depth exactly. */
  | { kind: 'raise'; start: number; target: number; floats: number[]; ballast: number[] };

export type TermName = 'minuend' | 'subtrahend' | 'difference' | 'summand' | 'sum';

export const TERM_NAMES: Record<TermName, Loc> = {
  minuend: loc('Minuend', 'minuend'),
  subtrahend: loc('Subtrahend', 'subtrahend'),
  difference: loc('Differenz', 'difference'),
  summand: loc('Summand', 'addend'),
  sum: loc('Summe', 'sum'),
};

export type BellKind = 'attachWeight' | 'removeWeight' | 'removeFloat' | 'twoWays' | 'names';

/**
 * Egon's diving lesson: from the familiar (attaching) to the new (taking away), then the technical terms;
 * the last round (two ways to the same depth) brings back Poly's hat.
 */
export const BELL_ROUNDS: BellKind[] = ['attachWeight', 'removeWeight', 'removeFloat', 'names', 'twoWays'];

const inScale = (v: number) => v >= BELL_MIN && v <= BELL_MAX;
const total = (items: readonly number[]) => items.reduce((s, v) => s + v, 0);
const distinct = (items: readonly number[]) => new Set(items).size === items.length;
/** The wrong-direction answer must be tappable too, so that it gets its own explanation. */
const mistakeOnScale = (start: number, a: BellAction) => inScale(start - bellDelta(a));

export function genBellTask(rng: Rng, kind: BellKind): BellTask {
  for (;;) {
    switch (kind) {
      case 'attachWeight': {
        const attached = rng.bool() ? [-rng.int(2, 5)] : rng.shuffle([-rng.int(3, 7), rng.int(1, 2)]);
        const start = total(attached);
        const w = -rng.int(2, 7);
        const action: BellAction = { kind: 'attach', item: w };
        if (start >= 0 || !inScale(start + w) || attached.includes(w) || !mistakeOnScale(start, action)) continue;
        return { kind: 'predict', start, attached, action };
      }
      case 'removeWeight': {
        const w = -rng.int(2, 6);
        const attached = rng.shuffle([w, ...(rng.bool() ? [-rng.int(1, 6)] : [-rng.int(3, 7), rng.int(1, 3)])]);
        const start = total(attached);
        const action: BellAction = { kind: 'remove', item: w };
        if (!distinct(attached) || !inScale(start) || start - w >= 0 || !mistakeOnScale(start, action)) continue;
        return { kind: 'predict', start, attached, action };
      }
      case 'removeFloat': {
        const f = rng.int(2, 5);
        const attached = rng.shuffle([f, -rng.int(3, 8), ...(rng.bool() ? [-rng.int(1, 4)] : [])]);
        const start = total(attached);
        const action: BellAction = { kind: 'remove', item: f };
        if (!distinct(attached) || start >= 0 || !inScale(start - f) || !mistakeOnScale(start, action)) continue;
        return { kind: 'predict', start, attached, action };
      }
      case 'twoWays': {
        // Taking away −d and attaching d lead to the same place: a − (−d) = a + d.
        const d = (rng.bool(0.6) ? -1 : 1) * rng.int(2, 6);
        const rest = -rng.int(1, 7);
        const attached = rng.shuffle([-d, rest]);
        const start = total(attached);
        const target = start + d;
        if (!distinct(attached) || !inScale(start) || start === 0 || target >= 0) continue;
        const other = (rng.bool() ? 1 : -1) * rng.int(1, 6);
        if (other === d || other === -d) continue;
        const t: BellTask = { kind: 'twoWays', start, target, attached, stock: rng.shuffle([d, -d, other]) };
        if (twoWaysOptions(t).filter((a) => applyAction(start, a) === target).length !== 2) continue;
        return t;
      }
      case 'names': {
        const a = rng.int(-9, 6);
        const b = -rng.int(2, 8);
        if (a === b || a - b === 0 || a === 0) continue;
        return { kind: 'names', a, op: '-', b, ask: rng.shuffle<TermName>(['minuend', 'subtrahend', 'difference']) };
      }
    }
  }
}

/** All actions offered in a two-ways task: remove anything attached, attach anything from the stock. */
export function twoWaysOptions(t: Extract<BellTask, { kind: 'twoWays' }>): BellAction[] {
  return [...t.attached.map((item) => ({ kind: 'remove' as const, item })), ...t.stock.map((item) => ({ kind: 'attach' as const, item }))];
}

/** Explains a predict task, with the rule "subtracting = adding the opposite number". */
export function predictExplain(start: number, a: BellAction, attached: readonly number[] = []): Loc {
  const end = applyAction(start, a);
  const name = actionName(a);
  if (a.kind === 'attach')
    return loc(
      `${name.de}: ${actionTerm(start, a)} = ${fmt(end)}.`,
      `${capital(name.en)}: ${actionTerm(start, a)} = ${fmt(end)}.`,
    );
  const opp = -a.item;
  const rest = [...attached];
  rest.splice(rest.indexOf(a.item), 1);
  const check =
    attached.includes(a.item) && rest.length
      ? loc(
          ` Probe: Übrig bleiben ${rest.map(fmtSigned).join(' und ')}, zusammen ${fmt(rest.reduce((s, v) => s + v, 0))}.`,
          ` Check: ${rest.map(fmtSigned).join(' and ')} ${rest.length > 1 ? 'remain, together' : 'remains:'} ${fmt(rest.reduce((s, v) => s + v, 0))}.`,
        )
      : loc('', '');
  return loc(
    `${name.de} heißt *subtrahieren*: ${actionTerm(start, a)}. Eine Zahl subtrahieren ist dasselbe wie ihre *Gegenzahl addieren*: ${actionTerm(start, a)} = ${additionTerm(start, a)} = ${fmt(end)}. ${opp > 0 ? `Gewicht weg – die Glocke steigt um ${opp} m.` : `Schwimmer weg – die Glocke sinkt um ${-opp} m.`}${check.de}`,
    `To ${name.en} means to *subtract*: ${actionTerm(start, a)}. Subtracting a number is the same as *adding its opposite*: ${actionTerm(start, a)} = ${additionTerm(start, a)} = ${fmt(end)}. ${opp > 0 ? `Weight gone – the bell rises by ${opp} m.` : `Float gone – the bell sinks by ${-opp} m.`}${check.en}`,
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Explains a wrong prediction (null = no typical mistake recognised). */
export function predictMistake(start: number, a: BellAction, answer: number): Loc | null {
  const end = applyAction(start, a);
  if (answer === end) return null;
  if (answer === start)
    return loc('Die Glocke bleibt nicht stehen – irgendetwas ändert sich ja!', 'The bell does not stay put – something changes after all!');
  if (answer === start - bellDelta(a)) {
    if (a.kind === 'remove' && a.item < 0)
      return loc(
        'Falsche Richtung! Ein Gewicht *abnehmen* macht die Glocke leichter – sie steigt.',
        'Wrong direction! *Removing* a weight makes the bell lighter – it rises.',
      );
    if (a.kind === 'remove')
      return loc(
        'Falsche Richtung! Ohne den Schwimmer hat die Glocke weniger Auftrieb – sie sinkt.',
        'Wrong direction! Without the float the bell has less lift – it sinks.',
      );
    return a.item < 0
      ? loc('Falsche Richtung! Ein Gewicht zieht die Glocke nach unten.', 'Wrong direction! A weight pulls the bell down.')
      : loc('Falsche Richtung! Ein Schwimmer zieht die Glocke nach oben.', 'Wrong direction! A float pulls the bell up.');
  }
  if (Math.abs(answer - end) === 1)
    return loc('Knapp daneben! Zähle die Meter noch einmal genau.', 'Very close! Count the metres again carefully.');
  return null;
}

export function namesValue(t: Extract<BellTask, { kind: 'names' }>, part: TermName): number {
  const r = t.op === '+' ? t.a + t.b : t.a - t.b;
  if (part === 'minuend' || (part === 'summand' && t.op === '+')) return t.a;
  if (part === 'subtrahend') return t.b;
  return r;
}

export function raiseSum(t: Extract<BellTask, { kind: 'raise' }>, floats: readonly number[], ballast: readonly number[]): number {
  return t.start + floats.reduce((s, i) => s + t.floats[i], 0) - ballast.reduce((s, i) => s + t.ballast[i], 0);
}

/** "(−12) + 5 + 3 − (−4)" */
export function raiseTerm(t: Extract<BellTask, { kind: 'raise' }>, floats: readonly number[], ballast: readonly number[]): string {
  let s = fmtTerm(t.start);
  for (const i of floats) s += ` + ${fmtTerm(t.floats[i])}`;
  for (const i of ballast) s += ` ${MINUS} ${fmtTerm(t.ballast[i])}`;
  return s;
}

/** All subsets (as index lists) that raise the ship exactly to the target. */
export function raiseSolutions(t: Extract<BellTask, { kind: 'raise' }>): { floats: number[]; ballast: number[] }[] {
  const out: { floats: number[]; ballast: number[] }[] = [];
  const nf = t.floats.length;
  const nb = t.ballast.length;
  for (let fm = 0; fm < 1 << nf; fm++)
    for (let bm = 0; bm < 1 << nb; bm++) {
      const floats = [...Array(nf).keys()].filter((i) => fm & (1 << i));
      const ballast = [...Array(nb).keys()].filter((i) => bm & (1 << i));
      if (raiseSum(t, floats, ballast) === t.target) out.push({ floats, ballast });
    }
  return out;
}

/**
 * Raising the Minus Zwei: stage 0 lifts her off the ground onto the ledge, stage 1 brings her to the surface.
 * Every solution needs both: a lift bag (+4) and ballast thrown out (−(−4) = +4).
 */
export function genRaiseTask(rng: Rng, stage: number): Extract<BellTask, { kind: 'raise' }> {
  const [start, target] = stage === 0 ? [BELL_MIN, -6] : [-6, 0];
  const nf = stage === 0 ? 2 : 3;
  const nb = stage === 0 ? 2 : 3;
  for (;;) {
    const floats = rng.shuffle([2, 3, 4, 5, 6]).slice(0, nf);
    const ballast = rng.shuffle([-2, -3, -4, -5, -6]).slice(0, nb);
    const t = { kind: 'raise' as const, start, target, floats, ballast };
    const all = floats.reduce((s, v) => s + v, 0) - ballast.reduce((s, v) => s + v, 0);
    if (all === target - start) continue;
    const sols = raiseSolutions(t);
    if (!sols.length || sols.length > 2) continue;
    if (sols.some((s) => !s.ballast.length || !s.floats.length)) continue;
    return t;
  }
}
