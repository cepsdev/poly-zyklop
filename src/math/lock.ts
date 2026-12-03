import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { fmt, fmtExpr, fmtTerm, fmtWalk } from './integers';

export const WHEEL_MIN = -9;
export const WHEEL_MAX = 9;

export interface LockWheel {
  /** Riddle line on the captain's note. */
  label: Loc;
  answer: number;
  /** Concrete help for this wheel (second hint). */
  hint: Loc;
  /** Worked solution for this wheel. */
  explain: Loc;
}

type WheelKind = 'negPlusPos' | 'subIntoNeg' | 'opposite' | 'negMinusPos' | 'plusNeg' | 'absPlusNeg';

const STAGE_KINDS: WheelKind[][] = [
  ['negPlusPos', 'subIntoNeg', 'opposite'],
  ['negMinusPos', 'plusNeg', 'absPlusNeg'],
];

const inWheel = (x: number) => x >= WHEEL_MIN && x <= WHEEL_MAX;

function walkHint(a: number, delta: number, extra?: Loc): Loc {
  const n = Math.abs(delta);
  const dir = delta > 0 ? loc('rechts', 'the right') : loc('links', 'the left');
  const de = `Starte bei ${fmt(a)} und geh ${n} ${n === 1 ? 'Schritt' : 'Schritte'} nach ${dir.de}.`;
  const en = `Start at ${fmt(a)} and walk ${n} ${n === 1 ? 'step' : 'steps'} to ${dir.en}.`;
  return extra ? loc(`${extra.de} ${de}`, `${extra.en} ${en}`) : loc(de, en);
}

function walkExplain(a: number, end: number, termText: string): Loc {
  const n = Math.abs(end - a);
  const dir = end > a ? loc('rechts', 'the right') : loc('links', 'the left');
  return loc(
    `${termText} = ${fmt(end)}  (von ${fmt(a)} aus ${n} nach ${dir.de}: ${fmtWalk(a, end, 6)})`,
    `${termText} = ${fmt(end)}  (from ${fmt(a)}, ${n} to ${dir.en}: ${fmtWalk(a, end, 6)})`,
  );
}

export function genWheel(rng: Rng, kind: WheelKind): LockWheel {
  for (;;) {
    switch (kind) {
      case 'negPlusPos': {
        const a = -rng.int(2, 9);
        const b = rng.int(2, 14);
        const r = a + b;
        if (!inWheel(r) || r === 0) continue;
        const t = fmtExpr(a, '+', b);
        return { label: loc(t, t), answer: r, hint: walkHint(a, b), explain: walkExplain(a, r, t) };
      }
      case 'subIntoNeg': {
        const a = rng.int(1, 8);
        const b = rng.int(a + 1, a + 9);
        const r = a - b;
        if (!inWheel(r)) continue;
        const t = fmtExpr(a, '-', b);
        return {
          label: loc(t, t),
          answer: r,
          hint: walkHint(a, -b, loc('Minus heißt: nach links – auch über die Null hinaus.', 'Minus means: to the left – even past zero.')),
          explain: walkExplain(a, r, t),
        };
      }
      case 'opposite': {
        const n = (rng.bool(0.6) ? 1 : -1) * rng.int(2, 9);
        return {
          label: loc(`die Gegenzahl von ${fmt(n)}`, `the opposite of ${fmt(n)}`),
          answer: -n,
          hint: loc(
            `${fmt(n)} ist ${Math.abs(n)} Schritte von der 0 entfernt. Die Gegenzahl ist genauso weit weg – auf der anderen Seite.`,
            `${fmt(n)} is ${Math.abs(n)} steps away from 0. Its opposite is just as far away – on the other side.`,
          ),
          explain: loc(
            `Die Gegenzahl von ${fmt(n)} ist ${fmt(-n)} – gleich weit weg von 0, nur auf der anderen Seite.`,
            `The opposite of ${fmt(n)} is ${fmt(-n)} – same distance from 0, other side.`,
          ),
        };
      }
      case 'negMinusPos': {
        const a = -rng.int(1, 6);
        const b = rng.int(1, 9);
        const r = a - b;
        if (!inWheel(r)) continue;
        const t = fmtExpr(a, '-', b);
        return { label: loc(t, t), answer: r, hint: walkHint(a, -b), explain: walkExplain(a, r, t) };
      }
      case 'plusNeg': {
        const a = rng.int(1, 9);
        const b = -rng.int(2, 9);
        const r = a + b;
        if (!inWheel(r) || r === 0) continue;
        const t = fmtExpr(a, '+', b);
        return {
          label: loc(t, t),
          answer: r,
          hint: walkHint(a, b, loc('Plus eine negative Zahl heißt: nach links gehen.', 'Adding a negative number means: walk to the left.')),
          explain: walkExplain(a, r, t),
        };
      }
      case 'absPlusNeg': {
        const n = rng.int(3, 9);
        const m = rng.int(2, 9);
        const r = n - m;
        if (!inWheel(r) || r === 0) continue;
        const t = `|${fmt(-n)}| + ${fmtTerm(-m)}`;
        return {
          label: loc(t, t),
          answer: r,
          hint: loc(
            `Rechne zuerst den Betrag aus: |${fmt(-n)}| ist der Abstand von ${fmt(-n)} zur Null. Dann geh ${m} Schritte nach links.`,
            `First work out the absolute value: |${fmt(-n)}| is the distance from ${fmt(-n)} to zero. Then walk ${m} steps to the left.`,
          ),
          explain: loc(
            `|${fmt(-n)}| = ${n}, also ${n} + ${fmtTerm(-m)} = ${fmt(r)}`,
            `|${fmt(-n)}| = ${n}, so ${n} + ${fmtTerm(-m)} = ${fmt(r)}`,
          ),
        };
      }
    }
  }
}

/** Stage 0 = outer lock, stage 1 = inner lock, later stages = mixed bonus locks. */
export function genLock(rng: Rng, stage: number): LockWheel[] {
  const all: WheelKind[] = ['negPlusPos', 'subIntoNeg', 'opposite', 'negMinusPos', 'plusNeg', 'absPlusNeg'];
  const kinds = STAGE_KINDS[stage] ?? rng.shuffle([...all]).slice(0, 3);
  return kinds.map((k) => genWheel(rng, k));
}

export function wrapWheel(v: number): number {
  const span = WHEEL_MAX - WHEEL_MIN + 1;
  return ((((v - WHEEL_MIN) % span) + span) % span) + WHEEL_MIN;
}
