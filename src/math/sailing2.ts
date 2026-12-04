import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { MINUS, fmt, fmtSigned, fmtTerm } from './integers';

/**
 * Sail 2.0: some of Minusbart's cards already lie on the chart, the ship's position includes them.
 * Playing a card from the hand adds its value, taking one of Minusbart's cards away subtracts it:
 * removing a current −3 moves the ship by −(−3) = +3.
 */
export interface Sail2Leg {
  start: number;
  target: number;
  hand: number[];
  laid: number[];
  /** Exactly this many moves have to be made. */
  picks: number;
  reefs: number[];
  min: number;
  max: number;
}

export interface SailMove {
  from: 'hand' | 'laid';
  idx: number;
}

export const moveValue = (leg: Sail2Leg, m: SailMove): number => (m.from === 'hand' ? leg.hand[m.idx] : leg.laid[m.idx]);
export const moveDelta = (leg: Sail2Leg, m: SailMove): number => (m.from === 'hand' ? leg.hand[m.idx] : -leg.laid[m.idx]);
export const sameMove = (a: SailMove, b: SailMove): boolean => a.from === b.from && a.idx === b.idx;

/** "2 − (−3) = 5" for taking a card away, "2 + (−4) = −2" for playing one. */
export function moveTerm(leg: Sail2Leg, pos: number, m: SailMove): string {
  return `${fmtTerm(pos)} ${m.from === 'hand' ? '+' : MINUS} ${fmtTerm(moveValue(leg, m))} = ${fmt(pos + moveDelta(leg, m))}`;
}

export function moveName(leg: Sail2Leg, m: SailMove): Loc {
  const v = fmtSigned(moveValue(leg, m));
  return m.from === 'hand' ? loc(`Karte ${v} ausspielen`, `play card ${v}`) : loc(`Karte ${v} wegnehmen`, `take away card ${v}`);
}

export interface Route2Result {
  /** Stops after each move (without the start). */
  positions: number[];
  final: number;
  reefHit: number | null;
  offChart: boolean;
  ok: boolean;
}

export function runRoute2(leg: Sail2Leg, moves: readonly SailMove[]): Route2Result {
  const positions: number[] = [];
  let pos = leg.start;
  let reefHit: number | null = null;
  let offChart = false;
  for (const m of moves) {
    pos += moveDelta(leg, m);
    positions.push(pos);
    if (pos < leg.min || pos > leg.max) {
      offChart = true;
      break;
    }
    if (leg.reefs.includes(pos)) {
      reefHit = pos;
      break;
    }
  }
  const ok = !offChart && reefHit === null && moves.length === leg.picks && pos === leg.target;
  return { positions, final: pos, reefHit, offChart, ok };
}

export function allMoves(leg: Sail2Leg): SailMove[] {
  return [...leg.hand.map((_, idx) => ({ from: 'hand' as const, idx })), ...leg.laid.map((_, idx) => ({ from: 'laid' as const, idx }))];
}

/** All move sequences that solve the leg (brute force – at most 7·6·5 = 210 routes). */
export function solveLeg2(leg: Sail2Leg): SailMove[][] {
  const moves = allMoves(leg);
  const out: SailMove[][] = [];
  const rec = (seq: SailMove[]) => {
    if (seq.length === leg.picks) {
      if (runRoute2(leg, seq).ok) out.push([...seq]);
      return;
    }
    for (const m of moves) {
      if (seq.some((s) => sameMove(s, m))) continue;
      seq.push(m);
      rec(seq);
      seq.pop();
    }
  };
  rec([]);
  return out;
}

export const removesCurrent = (leg: Sail2Leg, seq: readonly SailMove[]): boolean => seq.some((m) => m.from === 'laid' && leg.laid[m.idx] < 0);

function permutations<T>(arr: T[]): T[][] {
  if (arr.length <= 1) return [arr];
  return arr.flatMap((x, i) => permutations([...arr.slice(0, i), ...arr.slice(i + 1)]).map((p) => [x, ...p]));
}

const LEG_PLAN = [
  { picks: 2, hand: 3, laid: 2, reefs: 1 },
  { picks: 3, hand: 4, laid: 2, reefs: 2 },
  { picks: 3, hand: 4, laid: 3, reefs: 2 },
];

export const SAIL2_LEGS = LEG_PLAN.length;

export function genSail2Leg(rng: Rng, legNo: number): Sail2Leg {
  const plan = LEG_PLAN[Math.min(legNo, LEG_PLAN.length - 1)];
  const min = -10;
  const max = 15;
  const card = () => (rng.bool() ? 1 : -1) * rng.int(2, 9);
  for (;;) {
    const start = legNo === 0 ? 0 : rng.int(-6, 4);
    const nRemove = plan.picks === 2 ? 1 : rng.int(1, 2);
    const removed = Array.from({ length: nRemove }, () => -rng.int(2, 8));
    const played = Array.from({ length: plan.picks - nRemove }, card);
    const deltas = [...played, ...removed.map((v) => -v)];
    const target = start + deltas.reduce((s, v) => s + v, 0);
    if (Math.abs(target - start) < 3 || target < min + 1 || target > max - 1) continue;

    const laid = [...removed];
    // on the first leg both of Minusbart's cards are currents: Pi demonstrates taking away the one that is not the answer
    while (laid.length < plan.laid) laid.push(legNo === 0 ? -rng.int(2, 9) : card());
    const hand = [...played];
    while (hand.length < plan.hand) hand.push(card());
    if (new Set(laid).size !== laid.length || new Set(hand).size !== hand.length) continue;

    // Reefs sit on stops of other orders of the same moves, so the order matters.
    const stops = new Set<number>();
    let p = start;
    for (const d of deltas) stops.add((p += d));
    const candidates = new Set<number>();
    for (const perm of permutations(deltas)) {
      let q = start;
      for (const d of perm.slice(0, -1)) {
        q += d;
        if (!stops.has(q) && q !== start && q !== target && q > min && q < max) candidates.add(q);
      }
    }
    const reefs = rng.shuffle([...candidates]).slice(0, plan.reefs);
    while (reefs.length < plan.reefs) {
      const r = rng.int(min + 1, max - 1);
      if (!stops.has(r) && r !== start && !reefs.includes(r)) reefs.push(r);
    }

    const leg: Sail2Leg = { start, target, hand: rng.shuffle(hand), laid: rng.shuffle(laid), picks: plan.picks, reefs: reefs.sort((a, b) => a - b), min, max };
    const sols = solveLeg2(leg);
    // Every way to the goal has to take away one of Minusbart's currents: −(−a) = +a.
    if (!sols.length || sols.length > 8 || !sols.every((s) => removesCurrent(leg, s))) continue;
    return leg;
  }
}

export function sail2Hint(leg: Sail2Leg, lastTry: readonly SailMove[] | null): Loc[] {
  const hints: Loc[] = [
    loc(
      `Karten aus deiner Hand werden *addiert*. Nimmst du eine von Minusbarts Karten weg, wird sie *subtrahiert*: Strömung ${fmt(-3)} weg heißt ${MINUS}(${fmt(-3)}) = +3.`,
      `Cards from your hand are *added*. If you take away one of Minusbeard’s cards, it is *subtracted*: removing current ${fmt(-3)} means ${MINUS}(${fmt(-3)}) = +3.`,
    ),
  ];
  if (lastTry && lastTry.length) {
    const r = runRoute2(leg, lastTry);
    const path = [leg.start, ...r.positions].map(fmt).join(' → ');
    hints.push(
      loc(
        `Dein letzter Kurs: ${path}. Das Ziel ist ${fmt(leg.target)}. Achte auch auf die Riffe bei ${leg.reefs.map(fmt).join(' und ')}!`,
        `Your last course: ${path}. The goal is ${fmt(leg.target)}. Mind the reefs at ${leg.reefs.map(fmt).join(' and ')}!`,
      ),
    );
  } else {
    hints.push(
      loc(
        `Deine ${leg.picks} Züge müssen das Schiff zusammen um ${fmtSigned(leg.target - leg.start)} bewegen. Und die Reihenfolge entscheidet, wo du zwischendurch anhältst.`,
        `Together your ${leg.picks} moves must move the ship by ${fmtSigned(leg.target - leg.start)}. And the order decides where you stop on the way.`,
      ),
    );
  }
  return hints;
}

export function sail2SolutionText(leg: Sail2Leg): { seq: SailMove[]; text: Loc } {
  const seq = solveLeg2(leg)[0];
  let pos = leg.start;
  const terms = seq.map((m) => {
    const s = moveTerm(leg, pos, m);
    pos += moveDelta(leg, m);
    return s;
  });
  const names = seq.map((m) => moveName(leg, m));
  return {
    seq,
    text: loc(
      `Eine Lösung: ${names.map((n) => n.de).join(', dann ')}. Rechnung: ${terms.join('; ')}.`,
      `One solution: ${names.map((n) => n.en).join(', then ')}. Calculation: ${terms.join('; ')}.`,
    ),
  };
}
