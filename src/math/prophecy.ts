import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { MINUS, fmt, fmtTerm } from './integers';

/** Range of the number wheels for counterexamples. */
export const WHEEL_MIN = -9;
export const WHEEL_MAX = 9;

export interface ProphecyShow {
  /** Calculations with the chosen numbers. */
  lines: string[];
  /** The claim with the results filled in – does it hold? */
  check: Loc;
}

/** One of Madame Oktavia's "prophecies": a claim about all numbers that may or may not be true. */
export interface Prophecy {
  id: string;
  text: Loc;
  formula: string;
  vars: string[];
  truth: boolean;
  /** Numbers for which the claim holds – Oktavia's "vision" and the start of the number wheels. */
  example: number[];
  /** Extra condition the numbers have to fulfil. */
  pre?: (v: readonly number[]) => boolean;
  preText?: Loc;
  holds: (v: readonly number[]) => boolean;
  show: (v: readonly number[]) => ProphecyShow;
  explain: Loc;
  /** Pi's second hint: where to look for a counterexample – or why there is none. */
  tip: Loc;
  /** For which numbers the claim is made (default: all integers). */
  domain?: Loc;
}

const M = MINUS;
const T = fmtTerm;
const same = (s: string): Loc => loc(s, s);

export const PROPHECIES: Prophecy[] = [
  {
    id: 'subComm',
    text: loc('Ich sehe … ich sehe: Beim Subtrahieren ist die Reihenfolge egal!', 'I see … I see: when subtracting, the order does not matter!'),
    formula: `a ${M} b = b ${M} a`,
    vars: ['a', 'b'],
    truth: false,
    example: [3, 3],
    holds: ([a, b]) => a - b === b - a,
    show: ([a, b]) => ({
      lines: [`a ${M} b = ${T(a)} ${M} ${T(b)} = ${fmt(a - b)}`, `b ${M} a = ${T(b)} ${M} ${T(a)} = ${fmt(b - a)}`],
      check: same(`${fmt(a - b)} = ${fmt(b - a)} ?`),
    }),
    explain: loc(
      `Vertauscht man Minuend und Subtrahend, kommt die *Gegenzahl* heraus: 7 ${M} 3 = 4, aber 3 ${M} 7 = ${fmt(-4)}. Nur wenn a und b gleich sind, klappt es zufällig.`,
      `Swapping minuend and subtrahend gives the *opposite number*: 7 ${M} 3 = 4, but 3 ${M} 7 = ${fmt(-4)}. It only works by chance when a and b are equal.`,
    ),
    tip: loc(
      'In Oktavias Vision sind a und b *gleich*. Nimm zwei *verschiedene* Zahlen und rechne beide Seiten aus – kommt wirklich dasselbe heraus?',
      'In Oktavia’s vision a and b are *equal*. Take two *different* numbers and work out both sides – do you really get the same?',
    ),
  },
  {
    id: 'addComm',
    text: loc('Ich sehe: Beim Addieren ist die Reihenfolge egal!', 'I see: when adding, the order does not matter!'),
    formula: 'a + b = b + a',
    vars: ['a', 'b'],
    truth: true,
    example: [5, -2],
    holds: ([a, b]) => a + b === b + a,
    show: ([a, b]) => ({
      lines: [`a + b = ${T(a)} + ${T(b)} = ${fmt(a + b)}`, `b + a = ${T(b)} + ${T(a)} = ${fmt(b + a)}`],
      check: same(`${fmt(a + b)} = ${fmt(b + a)} ?`),
    }),
    explain: loc(
      'Das stimmt immer – das *Kommutativgesetz* (Vertauschungsgesetz) der Addition. Auf der Zahlengeraden: Ob du erst a und dann b gehst oder umgekehrt, du landest am selben Punkt.',
      'This is always true – the *commutative law* of addition. On the number line: whether you walk a first and then b or the other way round, you end up at the same point.',
    ),
    tip: loc(
      'Denk an die Zahlengerade: a + b heißt, bei a starten und um b weitergehen. Ob du erst a und dann b gehst oder erst b und dann a – landest du nicht immer am selben Punkt?',
      'Think of the number line: a + b means starting at a and walking on by b. Whether you walk a first and then b, or b first and then a – don’t you always end up at the same point?',
    ),
  },
  {
    id: 'subSmaller',
    text: loc('Ich sehe: Subtrahieren macht immer kleiner!', 'I see: subtracting always makes things smaller!'),
    formula: `a ${M} b < a`,
    vars: ['a', 'b'],
    truth: false,
    example: [7, 3],
    holds: ([a, b]) => a - b < a,
    show: ([a, b]) => ({ lines: [`a ${M} b = ${T(a)} ${M} ${T(b)} = ${fmt(a - b)}`], check: same(`${fmt(a - b)} < ${fmt(a)} ?`) }),
    explain: loc(
      `Wer eine negative Zahl subtrahiert, addiert ihre Gegenzahl – das Ergebnis wird größer: 5 ${M} (${fmt(-3)}) = 5 + 3 = 8. Und 5 ${M} 0 = 5 ist auch nicht kleiner als 5.`,
      `Subtracting a negative number means adding its opposite – the result gets bigger: 5 ${M} (${fmt(-3)}) = 5 + 3 = 8. And 5 ${M} 0 = 5 is not smaller than 5 either.`,
    ),
    tip: loc(
      `Probier für b auch die *0* oder eine *negative* Zahl! Was ergibt zum Beispiel 5 ${M} (${fmt(-2)})?`,
      `Try *0* or a *negative* number for b too! What is 5 ${M} (${fmt(-2)}), for example?`,
    ),
  },
  {
    id: 'sumBigger',
    text: loc('Ich sehe: Eine Summe ist immer größer als jeder ihrer Summanden!', 'I see: a sum is always bigger than each of its addends!'),
    formula: 'a + b > a, a + b > b',
    vars: ['a', 'b'],
    truth: false,
    example: [4, 3],
    holds: ([a, b]) => a + b > a && a + b > b,
    show: ([a, b]) => ({
      lines: [`a + b = ${T(a)} + ${T(b)} = ${fmt(a + b)}`],
      check: loc(`${fmt(a + b)} > ${fmt(a)} und ${fmt(a + b)} > ${fmt(b)} ?`, `${fmt(a + b)} > ${fmt(a)} and ${fmt(a + b)} > ${fmt(b)} ?`),
    }),
    explain: loc(
      `Mit einem negativen Summanden wird die Summe kleiner als der andere Summand: 5 + (${fmt(-3)}) = 2, und 2 ist kleiner als 5.`,
      `With a negative addend the sum is smaller than the other addend: 5 + (${fmt(-3)}) = 2, and 2 is smaller than 5.`,
    ),
    tip: loc(
      'Was passiert, wenn einer der beiden Summanden *negativ* ist – oder 0? Stell ein Rad auf eine negative Zahl.',
      'What happens if one of the two addends is *negative* – or 0? Set one wheel to a negative number.',
    ),
  },
  {
    id: 'bracket',
    text: loc('Ich sehe: Klammern darf man einfach weglassen!', 'I see: you can simply leave out brackets!'),
    formula: `a ${M} (b ${M} c) = a ${M} b ${M} c`,
    vars: ['a', 'b', 'c'],
    truth: false,
    example: [5, 3, 0],
    holds: ([a, b, c]) => a - (b - c) === a - b - c,
    show: ([a, b, c]) => ({
      lines: [
        `a ${M} (b ${M} c) = ${T(a)} ${M} (${fmt(b)} ${M} ${T(c)}) = ${fmt(a - (b - c))}`,
        `a ${M} b ${M} c = ${T(a)} ${M} ${T(b)} ${M} ${T(c)} = ${fmt(a - b - c)}`,
      ],
      check: same(`${fmt(a - (b - c))} = ${fmt(a - b - c)} ?`),
    }),
    explain: loc(
      `Das Minus vor der Klammer zieht die *ganze* Klammer ab: 7 ${M} (3 ${M} 5) = 7 ${M} (${fmt(-2)}) = 9, aber 7 ${M} 3 ${M} 5 = ${fmt(-1)}. Nur wenn c = 0 ist, macht es keinen Unterschied.`,
      `The minus in front of the bracket takes away the *whole* bracket: 7 ${M} (3 ${M} 5) = 7 ${M} (${fmt(-2)}) = 9, but 7 ${M} 3 ${M} 5 = ${fmt(-1)}. It only makes no difference when c = 0.`,
    ),
    tip: loc(
      'In Oktavias Vision ist c = 0. Stell c auf eine andere Zahl und rechne beide Seiten genau aus. Achtung: Das Minus vor der Klammer zieht die *ganze* Klammer ab.',
      'In Oktavia’s vision c = 0. Set c to another number and work out both sides carefully. Careful: the minus in front of the bracket takes away the *whole* bracket.',
    ),
  },
  {
    id: 'addAssoc',
    text: loc('Ich sehe: Beim Addieren darf man Klammern setzen, wo man will!', 'I see: when adding, you may put the brackets wherever you like!'),
    formula: '(a + b) + c = a + (b + c)',
    vars: ['a', 'b', 'c'],
    truth: true,
    example: [2, -5, 4],
    holds: ([a, b, c]) => a + b + c === a + (b + c),
    show: ([a, b, c]) => ({
      lines: [
        `(a + b) + c = (${fmt(a)} + ${T(b)}) + ${T(c)} = ${T(a + b)} + ${T(c)} = ${fmt(a + b + c)}`,
        `a + (b + c) = ${T(a)} + (${fmt(b)} + ${T(c)}) = ${T(a)} + ${T(b + c)} = ${fmt(a + (b + c))}`,
      ],
      check: same(`${fmt(a + b + c)} = ${fmt(a + (b + c))} ?`),
    }),
    explain: loc(
      'Das stimmt immer – das *Assoziativgesetz* (Verbindungsgesetz) der Addition. Deshalb darfst du beim Addieren zuerst die bequemen Zahlen zusammenfassen.',
      'This is always true – the *associative law* of addition. That is why you may combine the handy numbers first when adding.',
    ),
    tip: loc(
      'Auf beiden Seiten werden *dieselben drei Zahlen* addiert – nur in anderen Schritten. Rechne für ein paar Zahlen beide Seiten aus: Kann da je etwas anderes herauskommen?',
      'Both sides add *the same three numbers* – just in different steps. Work out both sides for a few numbers: can the results ever differ?',
    ),
  },
  {
    id: 'negDiff',
    text: loc('Ich sehe: Die Differenz zweier negativer Zahlen ist immer negativ!', 'I see: the difference of two negative numbers is always negative!'),
    formula: `a ${M} b < 0`,
    vars: ['a', 'b'],
    truth: false,
    example: [-5, -2],
    pre: ([a, b]) => a < 0 && b < 0,
    preText: loc('Die Weissagung handelt von zwei *negativen* Zahlen: a und b müssen beide negativ sein.', 'The prophecy is about two *negative* numbers: a and b must both be negative.'),
    holds: ([a, b]) => a - b < 0,
    show: ([a, b]) => ({ lines: [`a ${M} b = ${T(a)} ${M} ${T(b)} = ${fmt(a - b)}`], check: same(`${fmt(a - b)} < 0 ?`) }),
    explain: loc(
      `(${fmt(-2)}) ${M} (${fmt(-5)}) = (${fmt(-2)}) + 5 = 3 ist positiv! Negativ wird die Differenz nur, wenn a weiter links liegt als b.`,
      `(${fmt(-2)}) ${M} (${fmt(-5)}) = (${fmt(-2)}) + 5 = 3 is positive! The difference is only negative if a lies further left than b.`,
    ),
    tip: loc(
      `Nimm für a eine negative Zahl *nahe bei 0*, zum Beispiel ${fmt(-1)}, und für b eine negative Zahl *weiter links*. Rechne dann a ${M} b genau aus.`,
      `Take a negative number *close to 0* for a, for example ${fmt(-1)}, and a negative number *further left* for b. Then work out a ${M} b carefully.`,
    ),
    domain: loc('für alle *negativen* Zahlen a und b', 'for all *negative* numbers a and b'),
  },
  {
    id: 'subNeg',
    text: loc('Ich sehe: Wer eine negative Zahl subtrahiert, bekommt immer etwas Größeres!', 'I see: subtracting a negative number always gives something bigger!'),
    formula: `a ${M} b > a`,
    vars: ['a', 'b'],
    truth: true,
    example: [4, -2],
    pre: ([, b]) => b < 0,
    preText: loc('Die Weissagung handelt vom Subtrahieren einer *negativen* Zahl: b muss negativ sein.', 'The prophecy is about subtracting a *negative* number: b must be negative.'),
    holds: ([a, b]) => a - b > a,
    show: ([a, b]) => ({ lines: [`a ${M} b = ${T(a)} ${M} ${T(b)} = ${fmt(a - b)}`], check: same(`${fmt(a - b)} > ${fmt(a)} ?`) }),
    explain: loc(
      'Das stimmt immer: Eine Zahl subtrahieren heißt ihre *Gegenzahl addieren* – und die Gegenzahl einer negativen Zahl ist positiv. Also geht es auf der Zahlengeraden nach rechts.',
      'This is always true: subtracting a number means *adding its opposite* – and the opposite of a negative number is positive. So you move to the right on the number line.',
    ),
    tip: loc(
      `Eine Zahl subtrahieren heißt, ihre *Gegenzahl* addieren: a ${M} (${fmt(-3)}) = a + 3. Ist die Gegenzahl einer negativen Zahl positiv oder negativ?`,
      `Subtracting a number means adding its *opposite*: a ${M} (${fmt(-3)}) = a + 3. Is the opposite of a negative number positive or negative?`,
    ),
    domain: loc('für alle ganzen Zahlen a und alle *negativen* Zahlen b', 'for all integers a and all *negative* numbers b'),
  },
  {
    id: 'selfOpp',
    text: loc('Ich sehe: Eine Zahl minus ihre Gegenzahl ergibt immer 0!', 'I see: a number minus its opposite is always 0!'),
    formula: `a ${M} (${M}a) = 0`,
    vars: ['a'],
    truth: false,
    example: [0],
    holds: ([a]) => a - -a === 0,
    show: ([a]) => ({ lines: [`a ${M} (${M}a) = ${T(a)} ${M} ${T(-a)} = ${fmt(2 * a)}`], check: same(`${fmt(2 * a)} = 0 ?`) }),
    explain: loc(
      `a ${M} (${M}a) = a + a, zum Beispiel 4 ${M} (${fmt(-4)}) = 4 + 4 = 8. Immer 0 ergibt dagegen a + (${M}a): Zahl *plus* Gegenzahl.`,
      `a ${M} (${M}a) = a + a, for example 4 ${M} (${fmt(-4)}) = 4 + 4 = 8. What always gives 0 is a + (${M}a): a number *plus* its opposite.`,
    ),
    tip: loc(
      `Oktavias Vision ist a = 0 – aber die 0 ist ein Sonderfall: die einzige Zahl, die ihre eigene Gegenzahl ist. Probier eine andere Zahl! a ${M} (${M}a) heißt: a *minus* Gegenzahl.`,
      `Oktavia’s vision is a = 0 – but 0 is a special case: the only number that is its own opposite. Try another number! a ${M} (${M}a) means: a *minus* its opposite.`,
    ),
  },
];

/** "for all integers a and b" – the caption under the formula. */
export function domainOf(p: Prophecy): Loc {
  if (p.domain) return p.domain;
  const n = p.vars.length;
  if (n === 1) return loc(`für jede ganze Zahl ${p.vars[0]}`, `for every integer ${p.vars[0]}`);
  const list = `${p.vars.slice(0, -1).join(', ')}`;
  const last = p.vars[n - 1];
  return loc(`für alle ganzen Zahlen ${list} und ${last}`, `for all integers ${list} and ${last}`);
}

export type CounterCheck = 'counter' | 'holds' | 'pre';

/** Is v a counterexample? 'pre': the numbers do not fit the claim at all. */
export function checkCounter(p: Prophecy, v: readonly number[]): CounterCheck {
  if (p.pre && !p.pre(v)) return 'pre';
  return p.holds(v) ? 'holds' : 'counter';
}

/** A counterexample within the wheel range (for the worked solution). */
export function findCounter(p: Prophecy): number[] | null {
  const preferred: Record<string, number[]> = {
    subComm: [7, 3],
    subSmaller: [5, -3],
    sumBigger: [5, -3],
    bracket: [7, 3, 5],
    negDiff: [-2, -5],
    selfOpp: [4],
  };
  const v = preferred[p.id];
  if (v && checkCounter(p, v) === 'counter') return v;
  const rec = (acc: number[]): number[] | null => {
    if (acc.length === p.vars.length) return checkCounter(p, acc) === 'counter' ? acc : null;
    for (let x = WHEEL_MIN; x <= WHEEL_MAX; x++) {
      const r = rec([...acc, x]);
      if (r) return r;
    }
    return null;
  };
  return rec([]);
}

/** The easy false prophecies – one of them opens every visit. */
export const EASY_PROPHECIES = ['subComm', 'subSmaller', 'selfOpp'];

export const isEasyProphecy = (i: number): boolean => EASY_PROPHECIES.includes(PROPHECIES[i].id);

/** Three prophecies per visit: an easy false one first, then a harder false one and a true one in random order. */
export function pickProphecies(rng: Rng): number[] {
  const all = PROPHECIES.map((_, i) => i);
  const first = rng.pick(all.filter(isEasyProphecy));
  const hard = all.filter((i) => !PROPHECIES[i].truth && !isEasyProphecy(i));
  const trues = all.filter((i) => PROPHECIES[i].truth);
  return [first, ...rng.shuffle([rng.pick(hard), rng.pick(trues)])];
}
