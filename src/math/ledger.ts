/**
 * Penny Pelican's book of debts (Piratenhafen): credit and debt with gold coins (+1) and debt notes (−1).
 * A coin and a note together are worth nothing – a zero pair – so pairs may be laid down or cleared away at will.
 * That explains why taking away debt makes you richer: 2 − (−3) = 5.
 */
import { loc, type Loc } from '../loc';
import { Rng } from './rng';
import { MINUS, fmt, fmtSigned, fmtTerm, sumSignMistake } from './integers';
import { genDistinct, isSortedAsc, isSortedByAbs } from './ordering';

export type LedgerKind = 'purse' | 'takeAway' | 'bookings' | 'blots' | 'poorest';
export const LEDGER_ROUNDS: LedgerKind[] = ['purse', 'takeAway', 'bookings', 'blots', 'poorest'];

// ---------- purse: coins and notes ----------

export interface PurseTask {
  kind: 'purse';
  coins: number;
  notes: number;
}

export const purseValue = (t: { coins: number; notes: number }) => t.coins - t.notes;

export function genPurse(rng: Rng): PurseTask {
  for (;;) {
    const coins = rng.int(2, 9);
    const notes = rng.int(2, 9);
    const v = coins - notes;
    if (v === 0 || Math.abs(v) > 6 || coins + notes < 9) continue;
    return { kind: 'purse', coins, notes };
  }
}

export function purseMistake(t: PurseTask, answer: number): Loc | null {
  const v = purseValue(t);
  if (answer === v) return null;
  if (answer === -v)
    return v < 0
      ? loc('Es sind mehr *Schuldscheine* als Münzen – der Beutel ist also *negativ*.', 'There are more *debt notes* than coins – so the purse is *negative*.')
      : loc('Es sind mehr *Münzen* als Schuldscheine – der Beutel ist also *positiv*.', 'There are more *coins* than debt notes – so the purse is *positive*.');
  if (Math.abs(answer) === t.coins + t.notes)
    return loc(
      'Nicht alles zusammenzählen: Eine Münze und ein Schuldschein *heben sich auf* – sie sind zusammen 0 wert.',
      'Don’t count everything together: a coin and a debt note *cancel out* – together they are worth 0.',
    );
  return null;
}

// ---------- taking away with zero pairs ----------

/** Take `take` chips (coins if positive, notes if negative) from a purse worth `start` (only coins or only notes). */
export interface TakeTask {
  kind: 'takeAway';
  start: number;
  take: number;
}

export const takeResult = (t: { start: number; take: number }) => t.start - t.take;
export const takeTerm = (t: { start: number; take: number }) => `${fmtTerm(t.start)} ${MINUS} ${fmtTerm(t.take)}`;

/** Zero pairs that must be laid down before there are enough chips of the kind to take away. */
export function pairsNeeded(start: number, take: number): number {
  const have = Math.sign(start) === Math.sign(take) ? Math.abs(start) : 0;
  return Math.max(0, Math.abs(take) - have);
}

export function genTake(rng: Rng): TakeTask {
  for (;;) {
    const start = rng.int(-4, 5);
    // mostly debt notes – taking away debt is the new idea
    const take = rng.bool(0.75) ? -rng.int(2, 6) : rng.int(2, 7);
    const r = start - take;
    if (pairsNeeded(start, take) < 2 || Math.abs(r) > 9 || r === 0) continue;
    return { kind: 'takeAway', start, take };
  }
}

/** "Lay down 3 zero pairs, take away 3 debt notes: 2 coins + 3 coins = 5" */
export function takeExplain(t: TakeTask): Loc {
  const p = pairsNeeded(t.start, t.take);
  const n = Math.abs(t.take);
  const notes = t.take < 0;
  const r = takeResult(t);
  const what = notes ? loc(n === 1 ? 'Schuldschein' : 'Schuldscheine', n === 1 ? 'debt note' : 'debt notes') : loc(n === 1 ? 'Münze' : 'Münzen', n === 1 ? 'coin' : 'coins');
  const left =
    r > 0 ? loc(`${r} ${r === 1 ? 'Münze' : 'Münzen'}`, `${r} ${r === 1 ? 'coin' : 'coins'}`) : loc(`${-r} ${r === -1 ? 'Schuldschein' : 'Schuldscheine'}`, `${-r} debt ${r === -1 ? 'note' : 'notes'}`);
  return loc(
    `Erst ${p} ${p === 1 ? 'Nullpaar' : 'Nullpaare'} hinlegen (das ändert den Wert nicht), dann ${n} ${what.de} wegnehmen. Übrig: ${left.de}.\n${takeTerm(t)} = ${fmt(r)}`,
    `First lay down ${p} zero ${p === 1 ? 'pair' : 'pairs'} (that does not change the value), then take away ${n} ${what.en}. Left: ${left.en}.\n${takeTerm(t)} = ${fmt(r)}`,
  );
}

export function takeMistake(t: TakeTask, answer: number): Loc | null {
  const r = takeResult(t);
  if (answer === r) return null;
  if (answer === t.start + t.take)
    return t.take < 0
      ? loc(
          'Du hast *Schuldscheine* weggenommen, nicht Münzen! Wer Schulden loswird, wird *reicher*.',
          'You took away *debt notes*, not coins! Getting rid of debt makes you *richer*.',
        )
      : loc('Du hast *Münzen* weggenommen – der Beutel wird also *ärmer*.', 'You took away *coins* – so the purse gets *poorer*.');
  if (answer === -r) return loc('Zähle nach, was übrig bleibt: Münzen oder Schuldscheine?', 'Count what is left: coins or debt notes?');
  return null;
}

// ---------- bookings: the running balance ----------

/** pay: + x · slate (put on the slate = new debt): + (−x) · cancel (debt cancelled): − (−x) · payout: − x */
export type BookingKind = 'pay' | 'slate' | 'cancel' | 'payout';

export interface Booking {
  kind: BookingKind;
  /** Always positive: the size of the amount. */
  amount: number;
}

export interface BookTask {
  kind: 'bookings';
  start: number;
  rows: Booking[];
}

export function bookingDelta(b: Booking): number {
  return b.kind === 'pay' || b.kind === 'cancel' ? b.amount : -b.amount;
}

/** The booking as an operation with a signed number: "+ (−4)", "− (−3)". */
export function bookingOp(b: Booking): string {
  switch (b.kind) {
    case 'pay':
      return `+ ${b.amount}`;
    case 'slate':
      return `+ (${MINUS}${b.amount})`;
    case 'cancel':
      return `${MINUS} (${MINUS}${b.amount})`;
    case 'payout':
      return `${MINUS} ${b.amount}`;
  }
}

export const bookingTerm = (before: number, b: Booking) => `${fmtTerm(before)} ${bookingOp(b)}`;

export function bookingText(b: Booking): Loc {
  const g = b.amount;
  switch (b.kind) {
    case 'pay':
      return loc(`zahlt ${g} Gold ein`, `pays in ${g} gold`);
    case 'slate':
      return loc(`lässt ${g} Gold anschreiben`, `puts ${g} gold on the slate`);
    case 'cancel':
      return loc(`Penny streicht ${g} Gold Schulden`, `Penny cancels ${g} gold of debt`);
    case 'payout':
      return loc(`lässt sich ${g} Gold auszahlen`, `takes out ${g} gold`);
  }
}

export function balances(t: BookTask): number[] {
  const out: number[] = [];
  let v = t.start;
  for (const b of t.rows) out.push((v += bookingDelta(b)));
  return out;
}

export function genBookings(rng: Rng): BookTask {
  const kinds: BookingKind[] = ['pay', 'slate', 'cancel', 'payout'];
  for (;;) {
    const start = rng.int(-8, 6);
    // every kind once, the new one (cancel) never first
    const order = rng.shuffle([...kinds]);
    if (order[0] === 'cancel') continue;
    const rows = order.map((kind) => ({ kind, amount: rng.int(2, 9) }));
    const t: BookTask = { kind: 'bookings', start, rows };
    const bs = balances(t);
    const all = [start, ...bs];
    if (all.some((v) => Math.abs(v) > 15)) continue;
    // at least two balances in the red and a change of sign
    if (bs.filter((v) => v < 0).length < 2 || !all.some((v, i) => i > 0 && Math.sign(v) * Math.sign(all[i - 1]) < 0)) continue;
    // the cancelled debt must start from a debt (that is where it is most surprising)
    const ci = order.indexOf('cancel');
    if (all[ci] >= 0) continue;
    return t;
  }
}

export function bookingMistake(before: number, b: Booking, answer: number): Loc | null {
  const right = before + bookingDelta(b);
  if (answer === right) return null;
  if (answer === before - bookingDelta(b)) {
    switch (b.kind) {
      case 'cancel':
        return loc(
          `Gestrichene Schulden machen *reicher*: ${MINUS} (${MINUS}${b.amount}) wirkt wie + ${b.amount}.`,
          `Cancelled debt makes you *richer*: ${MINUS} (${MINUS}${b.amount}) works like + ${b.amount}.`,
        );
      case 'slate':
        return loc(
          `Anschreiben heißt *Schulden machen*: + (${MINUS}${b.amount}) wirkt wie ${MINUS} ${b.amount}.`,
          `Putting it on the slate means *making debt*: + (${MINUS}${b.amount}) works like ${MINUS} ${b.amount}.`,
        );
      case 'pay':
        return loc('Wer einzahlt, hat danach *mehr* auf dem Konto.', 'Paying in leaves *more* in the account.');
      case 'payout':
        return loc('Wer sich Gold auszahlen lässt, hat danach *weniger* auf dem Konto.', 'Taking out gold leaves *less* in the account.');
    }
  }
  if (Math.abs(answer) === Math.abs(right) && right !== 0) return sumSignMistake(before, bookingDelta(b));
  return null;
}

// ---------- blotted entries: a + x = b ----------

export type BlotPart = 'before' | 'change' | 'after';

/** One line of the book: balance before, change (signed), balance after; one of them is blotted out. */
export interface BlotRow {
  before: number;
  change: number;
  blot: BlotPart;
}

export interface BlotTask {
  kind: 'blots';
  rows: BlotRow[];
}

export const blotAfter = (r: BlotRow) => r.before + r.change;

export function blotAnswer(r: BlotRow): number {
  return r.blot === 'before' ? r.before : r.blot === 'change' ? r.change : blotAfter(r);
}

/** The line as an equation with x for the blot: "(−4) + x = 3". */
export function blotEquation(r: BlotRow): string {
  const b = r.blot === 'before' ? 'x' : fmtTerm(r.before);
  const c = r.blot === 'change' ? 'x' : fmtTerm(r.change);
  const a = r.blot === 'after' ? 'x' : fmt(blotAfter(r));
  return `${b} + ${c} = ${a}`;
}

/** The inverse task: "x = 3 − (−4) = 7". */
export function blotInverse(r: BlotRow): string {
  const after = blotAfter(r);
  switch (r.blot) {
    case 'change':
      return `x = ${fmtTerm(after)} ${MINUS} ${fmtTerm(r.before)} = ${fmt(r.change)}`;
    case 'before':
      return `x = ${fmtTerm(after)} ${MINUS} ${fmtTerm(r.change)} = ${fmt(r.before)}`;
    case 'after':
      return `x = ${fmtTerm(r.before)} + ${fmtTerm(r.change)} = ${fmt(after)}`;
  }
}

export function genBlots(rng: Rng): BlotTask {
  for (;;) {
    const parts = rng.shuffle<BlotPart>(['change', 'change', 'before']);
    const rows: BlotRow[] = parts.map((blot) => ({ before: rng.int(-12, 10), change: rng.int(-9, 9), blot }));
    const ok = rows.every((r) => {
      const after = blotAfter(r);
      return r.change !== 0 && Math.abs(after) <= 12 && r.before !== 0 && after !== 0 && (r.before < 0 || after < 0 || r.change < 0);
    });
    if (!ok) continue;
    // at least one inverse task subtracts a negative number
    const subNeg = rows.some((r) => (r.blot === 'change' && r.before < 0) || (r.blot === 'before' && r.change < 0));
    if (!subNeg) continue;
    if (new Set(rows.map(blotAnswer)).size < rows.length) continue;
    return { kind: 'blots', rows };
  }
}

export function blotMistake(r: BlotRow, answer: number): Loc | null {
  const right = blotAnswer(r);
  if (answer === right) return null;
  const after = blotAfter(r);
  if (r.blot === 'change' && answer === r.before - after)
    return loc(
      'Andersherum: Die Änderung führt vom *alten* zum *neuen* Kontostand – also neu − alt.',
      'The other way round: the change leads from the *old* to the *new* balance – so new − old.',
    );
  if (r.blot === 'before' && answer === after + r.change)
    return loc(
      'Rückwärts rechnen heißt: die Änderung *rückgängig machen* – also vom neuen Kontostand die Änderung abziehen.',
      'Working backwards means *undoing* the change – so subtract the change from the new balance.',
    );
  if (answer === -right) return loc('Das *Vorzeichen* stimmt nicht. Mach die Probe!', 'The *sign* is wrong. Check it!');
  return null;
}

// ---------- the poorest guest ----------

/** Guests in Penny's book; 0 is Captain Minusbeard (always the poorest – that is the story). */
export const GUESTS: Loc[] = [
  loc('Käpt’n Minusbart', 'Captain Minusbeard'),
  loc('Einbein-Eddi', 'One-Leg Eddie'),
  loc('Rotbart-Rosi', 'Redbeard Rosie'),
  loc('Smutje Sam', 'Sam the Cook'),
  loc('Kanonen-Karla', 'Cannon Carla'),
  loc('Fass-Fritz', 'Barrel Fritz'),
];

export interface PoorTask {
  kind: 'poorest';
  /** Guest index (into GUESTS) in the order shown. */
  guests: number[];
  balances: number[];
}

export function genPoorest(rng: Rng): PoorTask {
  for (;;) {
    const others = genDistinct(rng, 4, -12, 12, { minNeg: 3, distinctAbs: true });
    const pos = others.filter((v) => v > 0);
    if (pos.length !== 1 || pos[0] < 3) continue;
    const low = Math.min(...others);
    const mb = low - rng.int(2, 6);
    if (mb < -18) continue;
    const guests = rng.shuffle([0, ...rng.shuffle([1, 2, 3, 4, 5]).slice(0, 4)]);
    let k = 0;
    const balances = guests.map((g) => (g === 0 ? mb : others[k++]));
    if (isSortedAsc(balances)) continue;
    return { kind: 'poorest', guests, balances };
  }
}

/** Why the order (balances from poorest to richest, as tapped) is wrong. */
export function poorMistake(order: readonly number[]): Loc | null {
  if (isSortedAsc(order)) return null;
  if (isSortedAsc([...order].reverse()))
    return loc('Andersherum: Der *Ärmste* kommt zuerst, der Reichste zuletzt.', 'The other way round: the *poorest* first, the richest last.');
  const negs = order.filter((v) => v < 0);
  if (negs.length > 1 && isSortedByAbs(negs) && !isSortedAsc(negs)) {
    const [a, b] = [Math.min(...negs), Math.max(...negs)];
    return loc(
      `Wer mehr Schulden hat, ist *ärmer*: ${fmt(a)} Gold ist weniger als ${fmt(b)} Gold, denn ${fmt(a)} < ${fmt(b)}.`,
      `More debt means *poorer*: ${fmt(a)} gold is less than ${fmt(b)} gold, because ${fmt(a)} < ${fmt(b)}.`,
    );
  }
  return null;
}

/** "Minusbeard owes 15 gold" / "Rosie has 4 gold credit" */
export function balanceWords(v: number): Loc {
  if (v < 0) return loc(`${-v} Gold Schulden`, `${-v} gold in debt`);
  if (v > 0) return loc(`${v} Gold Guthaben`, `${v} gold in credit`);
  return loc('ausgeglichen', 'even');
}

export const fmtChange = fmtSigned;

export type LedgerTask = PurseTask | TakeTask | BookTask | BlotTask | PoorTask;

export function genLedgerTask(rng: Rng, kind: LedgerKind): LedgerTask {
  switch (kind) {
    case 'purse':
      return genPurse(rng);
    case 'takeAway':
      return genTake(rng);
    case 'bookings':
      return genBookings(rng);
    case 'blots':
      return genBlots(rng);
    case 'poorest':
      return genPoorest(rng);
  }
}
