/**
 * Rechenfechten (Piratenhafen): duels in the style of insult sword fighting. The foe attacks with a boast that hides
 * a maths mistake (or a challenge); the right comeback has the right maths – either a card to pick or a sentence
 * with a blank for the number. The final duel with Captain Minusbeard mixes chapters 1–3.
 */
import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { MINUS, fmt, fmtTerm, opSym, type Op } from './integers';
import { compareExplain } from './ordering';
import {
  TERM_KIND,
  fmtPart,
  fmtT,
  genTreeTerm,
  leftToRight,
  nameExplain,
  node,
  opMistake,
  pickVariants,
  termSteps,
  termValue,
  termWords,
  valueMistake,
  type TermNode,
} from './terms';

export type Foe = 'minusbart' | 'espadon';

export type DuelKind = 'compare' | 'sum' | 'subNeg' | 'structure' | 'equation' | 'words' | 'bracket' | 'debt';

/** The final duel: mixed review, cards and blanks alternating (the first four: chapter 1, 2, the fencing school, Ip's riddles). */
export const DUEL_KINDS: DuelKind[] = ['compare', 'subNeg', 'structure', 'equation', 'words', 'sum', 'debt', 'bracket'];
/** Maestro Espadon's practice bout: the fencing school's topics. */
export const PRACTICE_KINDS: DuelKind[] = ['structure', 'bracket', 'words'];

export type Comeback =
  | { mode: 'cards'; options: Loc[]; right: number }
  /** A sentence with a blank for a number: pre ___ post. */
  | { mode: 'blank'; pre: Loc; post: Loc; answer: number };

export interface Exchange {
  kind: DuelKind;
  attack: Loc;
  comeback: Comeback;
  /** Pi's tip at a time-out (the idea). */
  hint: Loc;
  /** A more concrete second tip. */
  tip: Loc;
  /** The maths behind the right comeback (after a wrong one). */
  explain: Loc;
  /** For a blank: what went wrong with a typed number (null if no typical mistake is recognised). */
  mistake?: (answer: number) => Loc | null;
}

const nz = (rng: Rng, lo: number, hi: number) => rng.pick([-1, 1]) * rng.int(lo, hi);

function cards(rng: Rng, right: Loc, ...wrong: Loc[]): Comeback {
  const options = rng.shuffle([right, ...wrong]);
  return { mode: 'cards', options, right: options.indexOf(right) };
}

const blank = (pre: Loc, answer: number, post: Loc = loc('!', '!')): Comeback => ({ mode: 'blank', pre, post, answer });

function genCompare(rng: Rng): Exchange {
  let p: number, q: number;
  do {
    p = -rng.int(4, 15);
    q = rng.bool(0.7) ? -rng.int(1, 9) : rng.int(1, 9);
  } while (p >= q || Math.abs(p) <= Math.abs(q));
  const P = fmt(p);
  const Q = fmt(q);
  return {
    kind: 'compare',
    attack: loc(`${P} ist größer als ${Q} – so sicher, wie mein Bart ein Minus ist!`, `${P} is bigger than ${Q} – as sure as my beard is a minus!`),
    comeback: cards(
      rng,
      loc(`Dein Bart irrt: ${P} < ${Q}. ${P} liegt weiter *links* auf dem Zahlenstrahl!`, `Your beard is wrong: ${P} < ${Q}. ${P} lies further *left* on the number line!`),
      loc(`Stimmt: ${P} > ${Q}. ${Math.abs(p)} ist ja auch mehr als ${Math.abs(q)}!`, `True: ${P} > ${Q}. After all, ${Math.abs(p)} is more than ${Math.abs(q)}!`),
      loc(`Stimmt: ${P} und ${Q} sind gleich groß – nur anders angezogen!`, `True: ${P} and ${Q} are equal – just dressed differently!`),
    ),
    hint: loc('Je weiter *links* eine Zahl auf dem Zahlenstrahl liegt, desto *kleiner* ist sie.', 'The further *left* a number lies on the number line, the *smaller* it is.'),
    tip: loc(
      `${P} liegt ${Math.abs(p)} Schritte links von 0. Und ${Q}? Welche der beiden Zahlen liegt weiter links?`,
      `${P} lies ${Math.abs(p)} steps left of 0. And ${Q}? Which of the two lies further left?`,
    ),
    explain: compareExplain(p, q),
  };
}

function genSum(rng: Rng): Exchange {
  let a: number, b: number;
  do {
    a = nz(rng, 3, 12);
    b = nz(rng, 3, 12);
  } while (Math.sign(a) === Math.sign(b) || a + b === 0);
  const s = a + b;
  const term = `${fmtTerm(a)} + ${fmtTerm(b)}`;
  return {
    kind: 'sum',
    attack: loc(`${term} = ${fmt(-s)}! Ich rechne wie ein Admiral!`, `${term} = ${fmt(-s)}! I calculate like an admiral!`),
    comeback: blank(loc(`Eher wie ein Ruderboot! ${term} =`, `More like a rowing boat! ${term} =`), s),
    hint: loc('Plus und Minus heben sich teilweise auf. Wer hat den größeren *Betrag*? Der bestimmt das Vorzeichen.', 'Plus and minus partly cancel out. Which number has the bigger *absolute value*? It decides the sign.'),
    tip: loc(
      `Start bei ${fmt(a)} auf dem Zahlenstrahl, dann ${Math.abs(b)} Schritte nach ${b > 0 ? 'rechts' : 'links'}.`,
      `Start at ${fmt(a)} on the number line, then go ${Math.abs(b)} steps to the ${b > 0 ? 'right' : 'left'}.`,
    ),
    explain: loc(`${term} = ${fmt(s)}`, `${term} = ${fmt(s)}`),
    mistake: (v) => opMistake(a, '+', b, v),
  };
}

function genSubNeg(rng: Rng): Exchange {
  const A = rng.int(6, 14);
  const B = rng.int(2, A - 2);
  const term = `${fmtTerm(-A)} ${MINUS} ${fmtTerm(-B)}`;
  return {
    kind: 'subNeg',
    attack: loc(
      `Ich schulde Penny ${A} Gold. Streicht sie mir ${B} Gold Schulden, schulde ich ihr ${A + B}!`,
      `I owe Penny ${A} gold. If she cancels ${B} gold of my debt, I owe her ${A + B}!`,
    ),
    comeback: blank(loc(`Rechne lieber nach: ${term} =`, `Better check your sums: ${term} =`), B - A, loc('– gestrichene Schulden machen *reicher*!', '– cancelled debt makes you *richer*!')),
    hint: loc('Eine negative Zahl subtrahieren heißt: ihre *Gegenzahl* addieren.', 'Subtracting a negative number means adding its *opposite*.'),
    tip: loc(`${term} = ${fmtTerm(-A)} + ${B} = ?`, `${term} = ${fmtTerm(-A)} + ${B} = ?`),
    explain: loc(`${term} = ${fmtTerm(-A)} + ${B} = ${fmt(B - A)}`, `${term} = ${fmtTerm(-A)} + ${B} = ${fmt(B - A)}`),
    mistake: (v) => opMistake(-A, '-', -B, v),
  };
}

function genEquation(rng: Rng): Exchange {
  let x: number, a: number;
  do {
    x = nz(rng, 2, 12);
    a = nz(rng, 2, 9);
  } while (x + a === 0 || Math.abs(x + a) > 15);
  const b = x + a;
  return {
    kind: 'equation',
    attack: loc(
      `Ich denke mir eine Zahl und addiere ${fmt(a)}. Heraus kommt ${fmt(b)}. Die errätst du nie!`,
      `I think of a number and add ${fmt(a)}. The result is ${fmt(b)}. You’ll never guess it!`,
    ),
    comeback: blank(loc('Raten? Ich rechne rückwärts! Deine Zahl ist', 'Guess? I work backwards! Your number is'), x),
    hint: loc(`x + ${fmtTerm(a)} = ${fmt(b)}: Die Umkehraufgabe ist x = ${fmtTerm(b)} ${MINUS} ${fmtTerm(a)}.`, `x + ${fmtTerm(a)} = ${fmt(b)}: the inverse task is x = ${fmtTerm(b)} ${MINUS} ${fmtTerm(a)}.`),
    tip: loc(
      `x = ${fmtTerm(b)} ${MINUS} ${fmtTerm(a)} = ${fmtTerm(b)} + ${fmtTerm(-a)} = ? Mach danach die Probe!`,
      `x = ${fmtTerm(b)} ${MINUS} ${fmtTerm(a)} = ${fmtTerm(b)} + ${fmtTerm(-a)} = ? Then check your answer!`,
    ),
    explain: loc(
      `x = ${fmtTerm(b)} ${MINUS} ${fmtTerm(a)} = ${fmt(x)}. Probe: ${fmtTerm(x)} + ${fmtTerm(a)} = ${fmt(b)}`,
      `x = ${fmtTerm(b)} ${MINUS} ${fmtTerm(a)} = ${fmt(x)}. Check: ${fmtTerm(x)} + ${fmtTerm(a)} = ${fmt(b)}`,
    ),
    mistake: (v) =>
      v === b + a
        ? loc(
            `Die Umkehraufgabe zu „+ ${fmtTerm(a)}“ ist „${MINUS} ${fmtTerm(a)}“: x = ${fmtTerm(b)} ${MINUS} ${fmtTerm(a)}.`,
            `The inverse of “+ ${fmtTerm(a)}” is “${MINUS} ${fmtTerm(a)}”: x = ${fmtTerm(b)} ${MINUS} ${fmtTerm(a)}.`,
          )
        : loc(`Probe: ${fmtTerm(v)} + ${fmtTerm(a)} = ${fmt(v + a)} – nicht ${fmt(b)}.`, `Check: ${fmtTerm(v)} + ${fmtTerm(a)} = ${fmt(v + a)} – not ${fmt(b)}.`),
  };
}

function genDebt(rng: Rng): Exchange {
  const A = rng.int(9, 20);
  const B = rng.int(2, A - 3);
  return {
    kind: 'debt',
    attack: loc(
      `Ich habe ${A} Gold Schulden, du nur ${B}. ${A} ist mehr als ${B} – also bin ich der Reichere!`,
      `I owe ${A} gold, you only owe ${B}. ${A} is more than ${B} – so I’m the richer one!`,
    ),
    comeback: cards(
      rng,
      loc(`Schulden zählen negativ: ${fmt(-A)} < ${fmt(-B)}. *Du* bist der Ärmere!`, `Debt counts negative: ${fmt(-A)} < ${fmt(-B)}. *You* are the poorer one!`),
      loc(`Stimmt: ${fmt(-A)} > ${fmt(-B)}. Mehr ist mehr!`, `True: ${fmt(-A)} > ${fmt(-B)}. More is more!`),
      loc('Stimmt: Schulden sind auch eine Art Schatz!', 'True: debt is a kind of treasure too!'),
    ),
    hint: loc('Wer *mehr Schulden* hat, ist *ärmer*. Auf dem Zahlenstrahl liegt er weiter links.', 'Whoever has *more debt* is *poorer*. On the number line he lies further left.'),
    tip: loc(
      `${A} Gold Schulden sind ${fmt(-A)}, ${B} Gold Schulden sind ${fmt(-B)}. Welche Zahl ist kleiner?`,
      `Owing ${A} gold is ${fmt(-A)}, owing ${B} gold is ${fmt(-B)}. Which number is smaller?`,
    ),
    explain: loc(`${fmt(-A)} < ${fmt(-B)}: ${A} Gold Schulden sind schlimmer als ${B}.`, `${fmt(-A)} < ${fmt(-B)}: owing ${A} gold is worse than owing ${B}.`),
  };
}

/** a − (b op c), where ignoring the brackets gives a different value. */
function bracketTerm(rng: Rng): TermNode {
  for (;;) {
    const op: Op = rng.pick(['+', '-'] as const);
    const t = node(nz(rng, 1, 9), '-', node(nz(rng, 1, 9), op, nz(rng, 1, 9)));
    const inner = termValue(t.r);
    const v = termValue(t);
    if (inner === 0 || v === 0 || Math.abs(v) > 20) continue;
    return t;
  }
}

function genBracket(rng: Rng, foe: Foe): Exchange {
  const t = bracketTerm(rng);
  const v = termValue(t);
  const T = fmtT(t);
  return {
    kind: 'bracket',
    attack:
      foe === 'espadon'
        ? loc(`Attacke! ${T}! Welchen Wert hat mein Hieb?`, `Attack! ${T}! What is my blow worth?`)
        : loc(`Klammern sind was für Landratten! ${T} = ${fmt(leftToRight(t))}!`, `Brackets are for landlubbers! ${T} = ${fmt(leftToRight(t))}!`),
    comeback:
      foe === 'espadon'
        ? blank(loc('Pariert! Klammer zuerst – das ergibt', 'Parried! Brackets first – that makes'), v)
        : blank(loc(`Und darum gehst du baden: Klammer zuerst! ${T} =`, `And that’s why you’ll get wet: brackets first! ${T} =`), v),
    hint: loc('Was in *Klammern* steht, wird *zuerst* berechnet.', 'What stands in *brackets* is worked out *first*.'),
    tip: loc(
      `Erst die Klammer: ${fmtPart(t.r)} = ${fmt(termValue(t.r))}. Dann ${fmtTerm(t.l as number)} ${MINUS} ${fmtTerm(termValue(t.r))} = ?`,
      `The bracket first: ${fmtPart(t.r)} = ${fmt(termValue(t.r))}. Then ${fmtTerm(t.l as number)} ${MINUS} ${fmtTerm(termValue(t.r))} = ?`,
    ),
    explain: loc(termSteps(t), termSteps(t)),
    mistake: (v) => valueMistake(t, v),
  };
}

const LAST_VERB: Record<Op, Loc> = { '+': loc('addiert', 'added'), '-': loc('subtrahiert', 'subtracted') };

function genStructure(rng: Rng, foe: Foe): Exchange {
  const t = genTreeTerm(rng);
  const T = fmtT(t);
  const kind = TERM_KIND[t.op];
  const other = TERM_KIND[t.op === '+' ? '-' : '+'];
  const otherSym = opSym(t.op === '+' ? '-' : '+');
  const verb = LAST_VERB[t.op];
  const right =
    foe === 'espadon'
      ? loc(`Parade: eine *${kind.de}* – zuletzt wird ${verb.de}!`, `Parry: a *${kind.en}* – the last step is ${verb.en}!`)
      : loc(`Ein Einäugiger sieht’s besser: Zuletzt wird ${verb.de} – eine *${kind.de}*!`, `A one-eyed man sees better: the last step is ${verb.en} – a *${kind.en}*!`);
  return {
    kind: 'structure',
    attack:
      foe === 'espadon'
        ? loc(`En garde! Mein Hieb: ${T}. Summe oder Differenz?`, `En garde! My blow: ${T}. Sum or difference?`)
        : loc(`Mein Hieb: ${T}! Das ist eine ${other.de}, das sieht doch ein Blinder!`, `My blow: ${T}! That’s a ${other.en}, even a blind man can see it!`),
    comeback: cards(
      rng,
      right,
      loc(`Eine *${other.de}* – da steht doch ein ${otherSym}!`, `A *${other.en}* – there’s a ${otherSym} in it!`),
      loc('Weder noch – das ist Seemannsgarn!', 'Neither – that’s just a sailor’s yarn!'),
    ),
    hint: loc('Was wird *zuletzt* gerechnet? Danach heißt der Term Summe oder Differenz.', 'What is worked out *last*? That gives the term its name: sum or difference.'),
    tip: loc(
      `Die Klammer in ${T} wird zuerst gerechnet. Welches Rechenzeichen steht *außerhalb* der Klammer?`,
      `The bracket in ${T} is worked out first. Which operation sign stands *outside* the brackets?`,
    ),
    explain: nameExplain(t),
  };
}

function genWords(rng: Rng, foe: Foe): Exchange {
  if (foe === 'espadon') {
    let t: TermNode;
    let wrong: TermNode[];
    do {
      t = genTreeTerm(rng);
      wrong = pickVariants(rng, t, 2);
    } while (t.op !== '-' || wrong.length < 2);
    return {
      kind: 'words',
      attack: loc(`Ich fechte mit Worten: „${termWords(t, 'verb').de}“ Welcher Term ist das?`, `I fence with words: “${termWords(t, 'verb').en}” Which term is that?`),
      comeback: cards(rng, loc(fmtT(t), fmtT(t)), ...wrong.map((w) => loc(fmtT(w), fmtT(w)))),
      hint: loc('„Subtrahiere A von B“ heißt B − A: Zuerst kommt das, *wovon* abgezogen wird.', '“Subtract A from B” means B − A: first comes what is subtracted *from*.'),
      tip: loc(
        `Der Minuend ist ${fmtPart(t.l)}, der Subtrahend ${fmtPart(t.r)}. Achte auch auf die Klammern!`,
        `The minuend is ${fmtPart(t.l)}, the subtrahend ${fmtPart(t.r)}. Mind the brackets too!`,
      ),
      explain: loc(`${termWords(t, 'verb').de}\n= ${fmtT(t)}`, `${termWords(t, 'verb').en}\n= ${fmtT(t)}`),
    };
  }
  let a: number, b: number;
  do {
    a = nz(rng, 2, 9);
    b = nz(rng, 2, 9);
  } while (a === b || (a > 0 && b > 0));
  // "subtract b from a" = a − b; Minusbeard says b − a
  const right = `${fmtTerm(a)} ${MINUS} ${fmtTerm(b)}`;
  const swapped = `${fmtTerm(b)} ${MINUS} ${fmtTerm(a)}`;
  const plus = `${fmtTerm(a)} + ${fmtTerm(b)}`;
  return {
    kind: 'words',
    attack: loc(
      `„Subtrahiere ${fmt(b)} von ${fmt(a)}“ – das ist ${swapped} = ${fmt(b - a)}! Hab ich auf der Kapitänsschule gelernt!`,
      `“Subtract ${fmt(b)} from ${fmt(a)}” – that’s ${swapped} = ${fmt(b - a)}! I learnt that at captain school!`,
    ),
    comeback: cards(
      rng,
      loc(`Dann schwänz weiter! Es heißt ${right} = ${fmt(a - b)}.`, `Then keep skipping school! It means ${right} = ${fmt(a - b)}.`),
      loc(`Stimmt genau: ${swapped} = ${fmt(b - a)}!`, `Exactly right: ${swapped} = ${fmt(b - a)}!`),
      loc(`Falsch, es heißt ${plus} = ${fmt(a + b)}!`, `Wrong, it means ${plus} = ${fmt(a + b)}!`),
    ),
    hint: loc('„Subtrahiere A von B“ heißt B − A: Zuerst kommt das, *wovon* abgezogen wird.', '“Subtract A from B” means B − A: first comes what is subtracted *from*.'),
    tip: loc(`Von ${fmt(a)} wird ${fmt(b)} abgezogen. Was steht also vorne?`, `${fmt(b)} is taken away from ${fmt(a)}. So which number comes first?`),
    explain: loc(`Subtrahiere ${fmt(b)} von ${fmt(a)}: ${right} = ${fmt(a - b)}`, `Subtract ${fmt(b)} from ${fmt(a)}: ${right} = ${fmt(a - b)}`),
  };
}

export function genExchange(rng: Rng, kind: DuelKind, foe: Foe = 'minusbart'): Exchange {
  switch (kind) {
    case 'compare':
      return genCompare(rng);
    case 'sum':
      return genSum(rng);
    case 'subNeg':
      return genSubNeg(rng);
    case 'equation':
      return genEquation(rng);
    case 'debt':
      return genDebt(rng);
    case 'bracket':
      return genBracket(rng, foe);
    case 'structure':
      return genStructure(rng, foe);
    case 'words':
      return genWords(rng, foe);
  }
}

/** The kind of the n-th exchange of a duel (the list repeats if the duel lasts longer). */
export const duelKind = (kinds: readonly DuelKind[], n: number) => kinds[n % kinds.length];

/**
 * The duel on the plank: the point where the blades meet starts at board 0 and moves one board per exchange
 * (towards the sea for a right comeback, towards the quay for a wrong one). Poly stands one board behind it,
 * Minusbeard one board in front. At PLANK_MIN Poly's back is at the quay (he cannot give way any further);
 * at PLANK_MAX Minusbeard has run out of plank – he falls into the water.
 */
export const PLANK_MIN = -3;
export const PLANK_MAX = 4;
