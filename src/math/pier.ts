import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import {
  dirWord,
  effectiveDelta,
  evalOp,
  fmt,
  fmtExpr,
  fmtWalk,
  plankWord,
  stepWord,
  type Op,
} from './integers';

export const PIER_MIN = -10;
export const PIER_MAX = 10;

export type PierTask =
  | { kind: 'locate'; target: number }
  | { kind: 'opposite'; of: number }
  | { kind: 'abs'; abs: number }
  | { kind: 'move'; start: number; delta: number }
  | { kind: 'term'; a: number; op: Op; b: number };

export type PierKind = PierTask['kind'];

/** Round plan for Opa Tortuga's pier: from reading the number line to calculating on it. */
export const PIER_ROUNDS: { kind: PierKind; variant: number }[] = [
  { kind: 'locate', variant: 0 },
  { kind: 'opposite', variant: 0 },
  { kind: 'abs', variant: 0 },
  { kind: 'move', variant: 0 },
  { kind: 'term', variant: 0 },
  { kind: 'term', variant: 1 },
  { kind: 'term', variant: 2 },
];

const inPier = (x: number) => x >= PIER_MIN && x <= PIER_MAX;

/** Plank where Poly is placed before the round starts (null = free choice). */
export function pierStart(t: PierTask): number | null {
  if (t.kind === 'move') return t.start;
  if (t.kind === 'term') return t.a;
  return null;
}

export function pierSolutions(t: PierTask): number[] {
  switch (t.kind) {
    case 'locate':
      return [t.target];
    case 'opposite':
      return [-t.of];
    case 'abs':
      return [-t.abs, t.abs];
    case 'move':
      return [t.start + t.delta];
    case 'term':
      return [evalOp(t.a, t.op, t.b)];
  }
}

export function pierAccepts(t: PierTask, x: number): boolean {
  return pierSolutions(t).includes(x);
}

/** Signed walking distance of the round (for move/term), else 0. */
export function pierDelta(t: PierTask): number {
  if (t.kind === 'move') return t.delta;
  if (t.kind === 'term') return effectiveDelta(t.op, t.b);
  return 0;
}

export function genPierTask(rng: Rng, kind: PierKind, variant = 0): PierTask {
  switch (kind) {
    case 'locate':
      return { kind, target: -rng.int(2, 9) };
    case 'opposite': {
      const n = rng.int(3, 9);
      return { kind, of: rng.bool(0.7) ? n : -n };
    }
    case 'abs':
      return { kind, abs: rng.int(3, 9) };
    case 'move': {
      for (;;) {
        const start = rng.int(-8, 6);
        const delta = (rng.bool(0.6) ? 1 : -1) * rng.int(3, 9);
        const end = start + delta;
        // Negative numbers must be involved, and it is nicer if zero is crossed.
        if (!inPier(end) || (start >= 0 && end >= 0)) continue;
        return { kind, start, delta };
      }
    }
    case 'term': {
      for (;;) {
        let a: number;
        let b: number;
        let op: Op;
        if (variant === 0) {
          // (−7) + 10 : negative plus positive
          a = -rng.int(3, 9);
          b = rng.int(3, 12);
          op = '+';
        } else if (variant === 1) {
          // 3 − 8 or (−2) − 6 : subtracting into the negatives
          a = rng.int(-5, 6);
          b = rng.int(3, 9);
          op = '-';
          if (a - b >= 0) continue;
        } else {
          // 4 + (−9) : adding a negative number
          a = rng.int(-4, 7);
          b = -rng.int(3, 9);
          op = '+';
        }
        const r = evalOp(a, op, b);
        if (!inPier(a) || !inPier(r) || r === a) continue;
        return { kind, a, op, b };
      }
    }
  }
}

export function pierInstruction(t: PierTask): Loc {
  switch (t.kind) {
    case 'locate':
      return loc(`Geh zur Zahl ${fmt(t.target)}.`, `Walk to the number ${fmt(t.target)}.`);
    case 'opposite':
      return loc(`Geh zur Gegenzahl von ${fmt(t.of)}.`, `Walk to the opposite number of ${fmt(t.of)}.`);
    case 'abs':
      return loc(
        `Geh zu einer Zahl mit dem Betrag ${t.abs}.`,
        `Walk to a number with the absolute value ${t.abs}.`,
      );
    case 'move': {
      const n = Math.abs(t.delta);
      const d = dirWord(t.delta);
      const towards = t.delta > 0 ? loc('Richtung Plus', 'towards plus') : loc('Richtung Minus', 'towards minus');
      return loc(
        `Du stehst auf ${fmt(t.start)}. Geh ${n} ${plankWord(n).de} nach ${d.de} (${towards.de}). Wo landest du?`,
        `You are standing on ${fmt(t.start)}. Walk ${n} ${plankWord(n).en} to ${d.en} (${towards.en}). Where do you end up?`,
      );
    }
    case 'term':
      return loc(
        `Rechne mit dem Steg: ${fmtExpr(t.a, t.op, t.b)} = ?  Du startest bei ${fmt(t.a)}.`,
        `Calculate with the pier: ${fmtExpr(t.a, t.op, t.b)} = ?  You start at ${fmt(t.a)}.`,
      );
  }
}

/** Escalating hints: index 0 = idea, 1 = concrete help. */
export function pierHints(t: PierTask): Loc[] {
  switch (t.kind) {
    case 'locate': {
      const n = Math.abs(t.target);
      return [
        loc(
          'Negative Zahlen liegen links von der Null, positive rechts.',
          'Negative numbers are to the left of zero, positive numbers to the right.',
        ),
        loc(
          `${fmt(t.target)} liegt ${n} ${plankWord(n).de} links von der 0.`,
          `${fmt(t.target)} is ${n} ${plankWord(n).en} to the left of 0.`,
        ),
      ];
    }
    case 'opposite': {
      const n = Math.abs(t.of);
      const side = dirWord(t.of);
      const other = dirWord(-t.of);
      return [
        loc(
          'Die Gegenzahl ist genauso weit von der Null entfernt – nur auf der anderen Seite.',
          'The opposite number is just as far from zero – only on the other side.',
        ),
        loc(
          `${fmt(t.of)} liegt ${n} Planken ${side.de} von der 0. Die Gegenzahl liegt ${n} Planken ${other.de} von der 0.`,
          `${fmt(t.of)} is ${n} planks to ${side.en} of 0. Its opposite is ${n} planks to ${other.en} of 0.`,
        ),
      ];
    }
    case 'abs':
      return [
        loc(
          'Der Betrag ist der Abstand einer Zahl zur Null – die Richtung ist egal.',
          'The absolute value is the distance of a number from zero – the direction does not matter.',
        ),
        loc(
          `Geh von der 0 aus ${t.abs} Planken weit – nach links oder nach rechts.`,
          `Walk ${t.abs} planks away from 0 – to the left or to the right.`,
        ),
      ];
    case 'move':
    case 'term': {
      const start = pierStart(t)!;
      const delta = pierDelta(t);
      const n = Math.abs(delta);
      const idea =
        t.kind === 'term' && t.op === '+' && t.b < 0
          ? loc(
              'Eine negative Zahl addieren heißt: nach links gehen.',
              'Adding a negative number means: walk to the left.',
            )
          : t.kind === 'term' && t.op === '-'
            ? loc(
                'Eine positive Zahl subtrahieren heißt: nach links gehen.',
                'Subtracting a positive number means: walk to the left.',
              )
            : delta > 0
              ? loc('Nach rechts werden die Zahlen größer.', 'To the right, the numbers get bigger.')
              : loc('Nach links werden die Zahlen kleiner.', 'To the left, the numbers get smaller.');
      return [
        idea,
        loc(
          `Starte bei ${fmt(start)} und zähle ${n} ${stepWord(n).de} nach ${dirWord(delta).de}: ${fmt(start + Math.sign(delta))}, ${fmt(start + 2 * Math.sign(delta))}, …`,
          `Start at ${fmt(start)} and count ${n} ${stepWord(n).en} to ${dirWord(delta).en}: ${fmt(start + Math.sign(delta))}, ${fmt(start + 2 * Math.sign(delta))}, …`,
        ),
      ];
    }
  }
}

/** Worked solution shown after three wrong tries. */
export function pierSolutionText(t: PierTask): Loc {
  switch (t.kind) {
    case 'locate':
      return loc(
        `${fmt(t.target)} findest du ${-t.target} Planken links von der Null.`,
        `You find ${fmt(t.target)} ${-t.target} planks to the left of zero.`,
      );
    case 'opposite':
      return loc(
        `Die Gegenzahl von ${fmt(t.of)} ist ${fmt(-t.of)}. Beide sind ${Math.abs(t.of)} Planken von der 0 entfernt.`,
        `The opposite of ${fmt(t.of)} is ${fmt(-t.of)}. Both are ${Math.abs(t.of)} planks away from 0.`,
      );
    case 'abs':
      return loc(
        `${t.abs} und ${fmt(-t.abs)} haben beide den Betrag ${t.abs}: |${t.abs}| = |${fmt(-t.abs)}| = ${t.abs}.`,
        `${t.abs} and ${fmt(-t.abs)} both have the absolute value ${t.abs}: |${t.abs}| = |${fmt(-t.abs)}| = ${t.abs}.`,
      );
    case 'move':
    case 'term': {
      const start = pierStart(t)!;
      const delta = pierDelta(t);
      const end = start + delta;
      const n = Math.abs(delta);
      const head =
        t.kind === 'term'
          ? `${fmtExpr(t.a, t.op, t.b)} = ${fmt(end)}. `
          : '';
      return loc(
        `${head}Von ${fmt(start)} aus ${n} ${stepWord(n).de} nach ${dirWord(delta).de}: ${fmtWalk(start, end)}.`,
        `${head}From ${fmt(start)}, ${n} ${stepWord(n).en} to ${dirWord(delta).en}: ${fmtWalk(start, end)}.`,
      );
    }
  }
}

/** Short praise line that names the result, used after a correct answer. */
export function pierSuccessText(t: PierTask, x: number): Loc {
  switch (t.kind) {
    case 'abs':
      return loc(
        `Richtig! |${fmt(x)}| = ${t.abs}. Übrigens: ${fmt(-x)} wäre auch richtig gewesen!`,
        `Correct! |${fmt(x)}| = ${t.abs}. By the way: ${fmt(-x)} would have been correct, too!`,
      );
    case 'term':
      return loc(`Richtig! ${fmtExpr(t.a, t.op, t.b)} = ${fmt(x)}`, `Correct! ${fmtExpr(t.a, t.op, t.b)} = ${fmt(x)}`);
    case 'move':
      return loc(
        `Richtig! ${fmtExpr(t.start, t.delta > 0 ? '+' : '-', Math.abs(t.delta))} = ${fmt(x)}`,
        `Correct! ${fmtExpr(t.start, t.delta > 0 ? '+' : '-', Math.abs(t.delta))} = ${fmt(x)}`,
      );
    default:
      return loc(`Richtig! Das ist ${fmt(x)}.`, `Correct! That is ${fmt(x)}.`);
  }
}

/** Feedback for a wrong plank that names the typical mistake (wrong side, wrong direction, miscounted). */
export function pierMistake(t: PierTask, x: number): Loc {
  const generic = loc(`${fmt(x)} stimmt leider nicht.`, `${fmt(x)} is not right, I'm afraid.`);
  switch (t.kind) {
    case 'locate':
      if (x === -t.target)
        return loc(
          `Das ist ${fmt(x)}. Gesucht ist ${fmt(t.target)} – auf der anderen Seite der Null!`,
          `That is ${fmt(x)}. You are looking for ${fmt(t.target)} – on the other side of zero!`,
        );
      return generic;
    case 'opposite':
      if (x === t.of)
        return loc(
          `Das ist ${fmt(t.of)} selbst. Die Gegenzahl liegt auf der anderen Seite der Null.`,
          `That is ${fmt(t.of)} itself. Its opposite is on the other side of zero.`,
        );
      if (Math.sign(x) === -Math.sign(t.of))
        return loc(
          'Richtige Seite! Aber der Abstand zur Null stimmt noch nicht.',
          'Right side! But the distance from zero is not right yet.',
        );
      return generic;
    case 'abs':
      return loc(
        `${fmt(x)} ist ${Math.abs(x)} ${plankWord(Math.abs(x)).de} von der Null entfernt, nicht ${t.abs}.`,
        `${fmt(x)} is ${Math.abs(x)} ${plankWord(Math.abs(x)).en} away from zero, not ${t.abs}.`,
      );
    case 'move':
    case 'term': {
      const start = pierStart(t)!;
      const delta = pierDelta(t);
      const end = start + delta;
      if (x === start)
        return loc('Du stehst ja noch am Start!', 'You are still at the start!');
      if (x === start - delta)
        return loc(
          `Falsche Richtung! Du bist nach ${dirWord(-delta).de} gegangen – es geht aber nach ${dirWord(delta).de}.`,
          `Wrong direction! You walked to ${dirWord(-delta).en} – but you have to go to ${dirWord(delta).en}.`,
        );
      if (Math.sign(x - start) !== Math.sign(delta))
        return loc(
          `Falsche Richtung! Es geht nach ${dirWord(delta).de}.`,
          `Wrong direction! You have to go to ${dirWord(delta).en}.`,
        );
      if (Math.abs(x - end) <= 2)
        return loc('Knapp daneben! Zähl die Schritte noch einmal genau.', 'Close! Count the steps again carefully.');
      return generic;
    }
  }
}
