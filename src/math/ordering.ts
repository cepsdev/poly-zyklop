import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { fmt } from './integers';

export type Cmp = '<' | '>';

export function compare(a: number, b: number): Cmp | '=' {
  return a < b ? '<' : a > b ? '>' : '=';
}

/** "−7 liegt links von −3, also gilt −7 < −3." */
export function compareExplain(a: number, b: number): Loc {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const sym = a < b ? '<' : '>';
  return loc(
    `${fmt(lo)} liegt auf der Zahlengeraden links von ${fmt(hi)}, also gilt ${fmt(a)} ${sym} ${fmt(b)}.`,
    `${fmt(lo)} lies to the left of ${fmt(hi)} on the number line, so ${fmt(a)} ${sym} ${fmt(b)}.`,
  );
}

export function isSortedAsc(arr: readonly number[]): boolean {
  return arr.every((v, i) => i === 0 || arr[i - 1] < v);
}

export function isSortedByAbs(arr: readonly number[]): boolean {
  return arr.every((v, i) => i === 0 || Math.abs(arr[i - 1]) < Math.abs(v));
}

/** Index i of the first pair (i, i+1) that is out of order, or −1. */
export function firstDisorder(arr: readonly number[], key: (x: number) => number = (x) => x): number {
  for (let i = 0; i + 1 < arr.length; i++) if (key(arr[i]) >= key(arr[i + 1])) return i;
  return -1;
}

/**
 * Distinct integers in [min, max], shuffled and never already sorted.
 * minNeg: minimum count of negative numbers. distinctAbs: no two numbers share |x|.
 */
export function genDistinct(
  rng: Rng,
  count: number,
  min: number,
  max: number,
  opts: { minNeg?: number; distinctAbs?: boolean } = {},
): number[] {
  const { minNeg = 0, distinctAbs = false } = opts;
  for (;;) {
    const set = new Set<number>();
    const absSet = new Set<number>();
    let guard = 0;
    while (set.size < count && guard++ < 1000) {
      const needNeg = [...set].filter((x) => x < 0).length < minNeg && set.size >= count - minNeg;
      const v = needNeg ? rng.int(min, -1) : rng.int(min, max);
      if (set.has(v) || (distinctAbs && absSet.has(Math.abs(v)))) continue;
      set.add(v);
      absSet.add(Math.abs(v));
    }
    const arr = rng.shuffle([...set]);
    if (arr.length !== count) continue;
    if (arr.filter((x) => x < 0).length < minNeg) continue;
    const sorted = distinctAbs ? isSortedByAbs(arr) : isSortedAsc(arr);
    if (sorted || isSortedAsc(arr)) continue;
    return arr;
  }
}

/** Pairs that trigger typical misconceptions (−7 vs −3, −8 vs 2, 0 vs −5 …). */
export function genComparePairs(rng: Rng, n: number): [number, number][] {
  const makers: (() => [number, number])[] = [
    () => {
      // both negative
      const a = rng.int(2, 19);
      let b = rng.int(2, 19);
      while (b === a) b = rng.int(2, 19);
      return [-a, -b];
    },
    () => [-rng.int(5, 20), rng.int(1, 4)], // negative with larger |x| vs small positive
    () => [0, -rng.int(1, 15)],
    () => [rng.int(1, 9), -rng.int(10, 25)],
    () => {
      // same digits
      const a = rng.int(2, 30);
      return [a, -a];
    },
  ];
  const order = rng.shuffle([...makers.keys()]).slice(0, n);
  return order.map((k) => {
    const [a, b] = makers[k]();
    return rng.bool() ? [a, b] : [b, a];
  });
}

export interface Statement {
  text: Loc;
  truth: boolean;
  explain: Loc;
  /** For false statements: pick the example that disproves the statement. */
  counter?: { options: Loc[]; correct: number };
}

export const STATEMENTS: Statement[] = [
  {
    text: loc(
      'Von zwei ganzen Zahlen ist immer die mit dem größeren Betrag die größere Zahl.',
      'Of two integers, the one with the larger absolute value is always the larger number.',
    ),
    truth: false,
    explain: loc(
      `Gegenbeispiel: |${fmt(-8)}| = 8 ist größer als |3| = 3, aber trotzdem gilt ${fmt(-8)} < 3.`,
      `Counterexample: |${fmt(-8)}| = 8 is larger than |3| = 3, but still ${fmt(-8)} < 3.`,
    ),
    counter: {
      options: [loc('7 und 4', '7 and 4'), loc(`${fmt(-8)} und 3`, `${fmt(-8)} and 3`), loc('6 und 0', '6 and 0')],
      correct: 1,
    },
  },
  {
    text: loc('Jede negative Zahl ist kleiner als jede positive Zahl.', 'Every negative number is smaller than every positive number.'),
    truth: true,
    explain: loc(
      'Negative Zahlen liegen links von der Null, positive rechts. Links liegt immer die kleinere Zahl.',
      'Negative numbers are left of zero, positive ones right of it. The number further left is always smaller.',
    ),
  },
  {
    text: loc('Die Gegenzahl einer Zahl ist immer negativ.', 'The opposite of a number is always negative.'),
    truth: false,
    explain: loc(`Gegenbeispiel: Die Gegenzahl von ${fmt(-5)} ist 5 – und 5 ist positiv.`, `Counterexample: the opposite of ${fmt(-5)} is 5 – and 5 is positive.`),
    counter: {
      options: [
        loc(`Die Gegenzahl von 4 ist ${fmt(-4)}.`, `The opposite of 4 is ${fmt(-4)}.`),
        loc(`Die Gegenzahl von 9 ist ${fmt(-9)}.`, `The opposite of 9 is ${fmt(-9)}.`),
        loc(`Die Gegenzahl von ${fmt(-5)} ist 5.`, `The opposite of ${fmt(-5)} is 5.`),
      ],
      correct: 2,
    },
  },
  {
    text: loc('Der Betrag einer Zahl ist nie negativ.', 'The absolute value of a number is never negative.'),
    truth: true,
    explain: loc(
      'Der Betrag ist ein Abstand zur Null – und Abstände sind nie negativ.',
      'The absolute value is a distance from zero – and distances are never negative.',
    ),
  },
  {
    text: loc(`${fmt(-10)} ist größer als ${fmt(-2)}, weil 10 größer als 2 ist.`, `${fmt(-10)} is greater than ${fmt(-2)} because 10 is greater than 2.`),
    truth: false,
    explain: loc(
      `${fmt(-10)} liegt weiter links auf der Zahlengeraden als ${fmt(-2)}. Also gilt ${fmt(-10)} < ${fmt(-2)}.`,
      `${fmt(-10)} lies further left on the number line than ${fmt(-2)}. So ${fmt(-10)} < ${fmt(-2)}.`,
    ),
  },
  {
    text: loc('Null ist größer als jede negative Zahl.', 'Zero is greater than every negative number.'),
    truth: true,
    explain: loc('Alle negativen Zahlen liegen links von der Null.', 'All negative numbers lie to the left of zero.'),
  },
  {
    text: loc(
      'Wenn man zu einer Zahl etwas addiert, wird das Ergebnis immer größer.',
      'If you add something to a number, the result always gets bigger.',
    ),
    truth: false,
    explain: loc(
      `Gegenbeispiel: 5 + (${fmt(-3)}) = 2. Addiert man eine negative Zahl, wird das Ergebnis kleiner.`,
      `Counterexample: 5 + (${fmt(-3)}) = 2. Adding a negative number makes the result smaller.`,
    ),
    counter: {
      options: [loc('5 + 3 = 8', '5 + 3 = 8'), loc(`5 + (${fmt(-3)}) = 2`, `5 + (${fmt(-3)}) = 2`), loc('0 + 4 = 4', '0 + 4 = 4')],
      correct: 1,
    },
  },
  {
    text: loc(`Zwischen ${fmt(-3)} und 3 liegen genau fünf ganze Zahlen.`, `There are exactly five integers between ${fmt(-3)} and 3.`),
    truth: true,
    explain: loc(
      `Es sind ${fmt(-2)}, ${fmt(-1)}, 0, 1 und 2 – also genau fünf.`,
      `They are ${fmt(-2)}, ${fmt(-1)}, 0, 1 and 2 – exactly five.`,
    ),
  },
  {
    text: loc('Jede Zahl ist kleiner als ihre Gegenzahl.', 'Every number is smaller than its opposite.'),
    truth: false,
    explain: loc(
      `Gegenbeispiel: 7 ist größer als seine Gegenzahl ${fmt(-7)}.`,
      `Counterexample: 7 is greater than its opposite ${fmt(-7)}.`,
    ),
    counter: {
      options: [
        loc(`${fmt(-4)} und seine Gegenzahl 4`, `${fmt(-4)} and its opposite 4`),
        loc(`7 und seine Gegenzahl ${fmt(-7)}`, `7 and its opposite ${fmt(-7)}`),
        loc(`${fmt(-9)} und seine Gegenzahl 9`, `${fmt(-9)} and its opposite 9`),
      ],
      correct: 1,
    },
  },
];

export function pickStatement(rng: Rng, avoid: ReadonlySet<number> = new Set()): number {
  const pool = STATEMENTS.map((_, i) => i).filter((i) => !avoid.has(i));
  return rng.pick(pool.length ? pool : STATEMENTS.map((_, i) => i));
}
