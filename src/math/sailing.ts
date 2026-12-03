import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { fmt, fmtSigned } from './integers';

export interface SailLeg {
  start: number;
  target: number;
  /** Signed card values: wind pushes to plus, current pushes to minus. */
  cards: number[];
  /** Exactly this many cards have to be played. */
  picks: number;
  /** The raft must not stop on these positions. */
  reefs: number[];
  min: number;
  max: number;
}

export interface RouteResult {
  /** Stops after each card (without the start). */
  positions: number[];
  final: number;
  reefHit: number | null;
  offChart: boolean;
  ok: boolean;
}

export function runRoute(leg: SailLeg, cardIdx: readonly number[]): RouteResult {
  const positions: number[] = [];
  let pos = leg.start;
  let reefHit: number | null = null;
  let offChart = false;
  for (const i of cardIdx) {
    pos += leg.cards[i];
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
  const ok = !offChart && reefHit === null && cardIdx.length === leg.picks && pos === leg.target;
  return { positions, final: pos, reefHit, offChart, ok };
}

/** All index sequences that solve the leg (brute force – at most 6·5·4 = 120 routes). */
export function solveLeg(leg: SailLeg): number[][] {
  const out: number[][] = [];
  const rec = (seq: number[]) => {
    if (seq.length === leg.picks) {
      if (runRoute(leg, seq).ok) out.push([...seq]);
      return;
    }
    for (let i = 0; i < leg.cards.length; i++) {
      if (seq.includes(i)) continue;
      seq.push(i);
      rec(seq);
      seq.pop();
    }
  };
  rec([]);
  return out;
}

function permutations<T>(arr: T[]): T[][] {
  if (arr.length <= 1) return [arr];
  return arr.flatMap((x, i) => permutations([...arr.slice(0, i), ...arr.slice(i + 1)]).map((p) => [x, ...p]));
}

const LEG_PLAN = [
  { picks: 2, cards: 5, reefs: 1 },
  { picks: 3, cards: 6, reefs: 2 },
  { picks: 3, cards: 6, reefs: 2 },
];

export function genSailLeg(rng: Rng, legNo: number): SailLeg {
  const plan = LEG_PLAN[Math.min(legNo, LEG_PLAN.length - 1)];
  const min = -10;
  const max = 15;
  for (;;) {
    const start = legNo === 0 ? 0 : rng.int(-6, 2);
    const sol: number[] = [];
    for (let i = 0; i < plan.picks; i++) sol.push((rng.bool(0.6) ? 1 : -1) * rng.int(2, 9));
    if (!sol.some((v) => v < 0) || !sol.some((v) => v > 0)) continue;
    const target = start + sol.reduce((s, v) => s + v, 0);
    if (Math.abs(target - start) < 3 || target < min + 1 || target > max - 1) continue;

    // Reefs sit on stops of *other* orders of the same cards, so the order matters.
    const solStops = new Set<number>();
    let p = start;
    let inside = true;
    for (const v of sol) {
      p += v;
      solStops.add(p);
      if (p < min || p > max) inside = false;
    }
    if (!inside) continue;
    const candidates = new Set<number>();
    for (const perm of permutations(sol)) {
      let q = start;
      for (const v of perm.slice(0, -1)) {
        q += v;
        if (!solStops.has(q) && q !== start && q !== target && q >= min && q <= max) candidates.add(q);
      }
    }
    const reefs = rng.shuffle([...candidates]).slice(0, plan.reefs);
    while (reefs.length < plan.reefs) {
      const r = rng.int(min + 1, max - 1);
      if (!solStops.has(r) && r !== start && !reefs.includes(r)) reefs.push(r);
    }

    const cards = [...sol];
    while (cards.length < plan.cards) {
      const v = (rng.bool(0.5) ? 1 : -1) * rng.int(2, 9);
      if (!cards.includes(v)) cards.push(v);
    }
    const leg: SailLeg = { start, target, cards: rng.shuffle(cards), picks: plan.picks, reefs: reefs.sort((a, b) => a - b), min, max };
    if (solveLeg(leg).length === 0) continue;
    return leg;
  }
}

export function sailHint(leg: SailLeg, lastTry: readonly number[] | null): Loc[] {
  const hints: Loc[] = [
    loc(
      `Rechne Schritt für Schritt: Du startest bei ${fmt(leg.start)}. Wo bist du nach der ersten Karte? Wo nach der zweiten?`,
      `Calculate step by step: you start at ${fmt(leg.start)}. Where are you after the first card? After the second?`,
    ),
  ];
  if (lastTry && lastTry.length) {
    const r = runRoute(leg, lastTry);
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
        `Die Karten müssen zusammen ${fmtSigned(leg.target - leg.start)} ergeben. Und die Reihenfolge entscheidet, wo du zwischendurch anhältst.`,
        `Together the cards must add up to ${fmtSigned(leg.target - leg.start)}. And the order decides where you stop on the way.`,
      ),
    );
  }
  return hints;
}

export function sailSolutionText(leg: SailLeg): { seq: number[]; text: Loc } {
  const seq = solveLeg(leg)[0];
  const stops = [leg.start];
  for (const i of seq) stops.push(stops[stops.length - 1] + leg.cards[i]);
  const cards = seq.map((i) => fmtSigned(leg.cards[i])).join(', ');
  const path = stops.map(fmt).join(' → ');
  return {
    seq,
    text: loc(`Eine Lösung: ${cards}. Kurs: ${path}.`, `One solution: ${cards}. Course: ${path}.`),
  };
}
