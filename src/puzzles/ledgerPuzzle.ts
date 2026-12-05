import { joinLoc, loc, type Loc } from '../loc';
import { tr } from '../i18n';
import { audio } from '../audio';
import { wait } from '../engine/tween';
import type { Rng } from '../math/rng';
import { MINUS, fmt, fmtSigned, fmtTerm } from '../math/integers';
import { firstDisorder, isSortedAsc } from '../math/ordering';
import {
  GUESTS,
  LEDGER_ROUNDS,
  balanceWords,
  balances,
  blotAfter,
  blotAnswer,
  blotEquation,
  blotInverse,
  blotMistake,
  bookingDelta,
  bookingMistake,
  bookingOp,
  bookingTerm,
  bookingText,
  genBlots,
  genBookings,
  genPoorest,
  genPurse,
  genTake,
  pairsNeeded,
  poorMistake,
  purseMistake,
  purseValue,
  takeExplain,
  takeMistake,
  takeResult,
  takeTerm,
  type BlotPart,
  type BlotRow,
  type BlotTask,
  type BookTask,
  type Booking,
  type BookingKind,
  type LedgerKind,
  type PoorTask,
  type PurseTask,
  type TakeTask,
} from '../math/ledger';
import { button, el, nbspMath, numHtml, termHtml } from '../ui/dom';
import { numberLineSvg, type HintContent, type PuzzleCtx, type PuzzleResult } from './common';
import { Mentors } from './mentors';
import { NumEntry } from './numEntry';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask } from './panelPuzzle';

export interface LedgerOpts {
  rng: Rng;
  startRound?: number;
  onProgress?: (nextRound: number) => void;
  /** Scenes before/after a round (panel hidden). */
  before?: (round: number) => Promise<void>;
  after?: (round: number) => Promise<void>;
}

/** Penny Pelican's book of debts: coins and debt notes, taking away debt, bookings, ink blots and the poorest guest. */
export function runLedgerPuzzle(ctx: PuzzleCtx, opts: LedgerOpts): Promise<PuzzleResult> {
  const { rng, before, after } = opts;
  const m = new Mentors(ctx, 'penny');
  const make = (kind: LedgerKind, first: boolean): PanelTask => {
    switch (kind) {
      case 'purse':
        return new PurseRound(m, genPurse(rng));
      case 'takeAway':
        return new TakeRound(m, first ? genFirstTake(rng) : genTake(rng));
      case 'bookings':
        return new BookRound(m, genBookings(rng), rng.int(1, GUESTS.length - 1));
      case 'blots':
        return new BlotRound(m, genBlots(rng));
      case 'poorest':
        return new PoorRound(m, genPoorest(rng));
    }
  };
  const rounds: PanelRound[] = LEDGER_ROUNDS.map((kind, r) => ({
    make: (variant) => make(kind, !variant),
    before: before && (() => before(r)),
    after: after && (() => after(r)),
  }));
  return runPanelPuzzle(ctx, {
    title: loc('Pennys Schuldbuch', 'Penny’s Book of Debts'),
    width: 920,
    className: 'ledger-panel',
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
  });
}

/** Penny's first lesson takes debt notes out of a purse that only holds coins – the surprise is that it gets richer. */
function genFirstTake(rng: Rng): TakeTask {
  for (;;) {
    const t = genTake(rng);
    if (t.take < 0 && t.start > 0) return t;
  }
}

// ---------- shared pieces ----------

type ChipKind = 'coin' | 'note';

interface Chip {
  kind: ChipKind;
  el: HTMLButtonElement;
}

const coinsWord = (n: number): Loc => loc(n === 1 ? '1 Münze' : `${n} Münzen`, n === 1 ? '1 coin' : `${n} coins`);
const notesWord = (n: number): Loc => loc(n === 1 ? '1 Schuldschein' : `${n} Schuldscheine`, n === 1 ? '1 debt note' : `${n} debt notes`);
const pairsWord = (n: number): Loc => loc(n === 1 ? '1 Nullpaar' : `${n} Nullpaare`, n === 1 ? '1 zero pair' : `${n} zero pairs`);
const chipsWord = (kind: ChipKind, n: number): Loc => (kind === 'coin' ? coinsWord(n) : notesWord(n));

const chipFace = (kind: ChipKind): string => `<span>${kind === 'coin' ? '+1' : MINUS + '1'}</span>`;

/** A small tilt so a heap of chips looks thrown on the table, not printed. */
function scatter(e: HTMLElement): void {
  e.style.setProperty('--r', `${(Math.random() * 16 - 8).toFixed(1)}deg`);
  e.style.setProperty('--dy', `${(Math.random() * 8 - 4).toFixed(1)}px`);
}

function miniChip(kind: ChipKind): HTMLElement {
  const c = el('span', `lg-chip lg-${kind} mini`);
  c.innerHTML = chipFace(kind);
  return c;
}

/** Restarts a one-shot CSS animation class. */
function flash(e: HTMLElement, cls: string): void {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}

/** A copy of the element flies to the target and vanishes there (the original stays where it is). */
function fly(from: HTMLElement, to: HTMLElement, dur = 0.45): Promise<void> {
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const g = from.cloneNode(true) as HTMLElement;
  g.classList.remove('sel', 'gone', 'fresh');
  g.classList.add('lg-ghost');
  Object.assign(g.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.append(g);
  const r = from.style.getPropertyValue('--r') || '0deg';
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const s = a.width ? b.width / a.width : 1;
  const anim = g.animate([{ transform: `rotate(${r})` }, { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(${s})` }], {
    duration: dur * 1000,
    easing: 'cubic-bezier(.45, 0, .3, 1)',
    fill: 'forwards',
  });
  return anim.finished.then(
    () => g.remove(),
    () => g.remove(),
  );
}

/** Gold coins and debt notes lying on the purse's leather; taken chips leave a gap so the heap does not jump. */
class Pile {
  readonly el = el('div', 'lg-pile');
  readonly chips: Chip[] = [];
  sel: Chip | null = null;
  private enabled = true;

  constructor(private readonly onTap: (c: Chip) => void) {}

  add(kind: ChipKind, fresh = false): Chip {
    const chip = { kind } as Chip;
    chip.el = button(null, () => this.enabled && this.onTap(chip), `lg-chip lg-${kind}` + (fresh ? ' fresh' : ''));
    chip.el.disabled = !this.enabled;
    chip.el.innerHTML = chipFace(kind);
    chip.el.setAttribute('aria-label', kind === 'coin' ? '+1' : `${MINUS}1`);
    scatter(chip.el);
    this.chips.push(chip);
    this.el.append(chip.el);
    return chip;
  }

  count(kind: ChipKind): number {
    return this.chips.reduce((n, c) => n + (c.kind === kind ? 1 : 0), 0);
  }

  find(kind: ChipKind): Chip | undefined {
    return this.chips.find((c) => c.kind === kind);
  }

  remove(c: Chip): void {
    const i = this.chips.indexOf(c);
    if (i >= 0) this.chips.splice(i, 1);
    if (this.sel === c) this.sel = null;
    c.el.classList.remove('sel', 'fresh');
    c.el.classList.add('gone');
    c.el.disabled = true;
  }

  select(c: Chip | null): void {
    this.sel?.el.classList.remove('sel');
    this.sel = c;
    c?.el.classList.add('sel');
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    for (const c of this.chips) c.el.disabled = !on;
    this.el.classList.toggle('off', !on);
  }
}

/** The answer box: one NumEntry field as a tappable button. */
function fieldHtml(num: NumEntry, k: number): string {
  const v = num.value(k);
  if (v !== null) return numHtml(v);
  return num.entry[k] === MINUS ? '<span class="num neg">−</span>' : '<span class="q">?</span>';
}

/** Coloured term with the "x" of an equation in italics. */
const mathHtml = (s: string): string => termHtml(nbspMath(s)).replace(/\bx\b/g, '<i>x</i>');

/** "x = 3 − (−4) = 7" → "x = 3 − (−4) = ?" */
const openEnd = (s: string): string => s.replace(/ = [^=]+$/, ' = ?');

// ---------- round 1: what is the purse worth? ----------

class PurseRound implements PanelTask {
  readonly task = loc(
    'Eine *Goldmünze* ist +1 wert, ein *Schuldschein* −1. Wie viel ist der Beutel wert? Tipp eine Münze und einen Schuldschein an: Zusammen sind sie ein *Nullpaar* – weg damit!',
    'A *gold coin* is worth +1, a *debt note* −1. How much is the purse worth? Tap a coin and a debt note: together they make a *zero pair* – away with it!',
  );
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.tip()];
  private readonly num = new NumEntry(1, () => this.edited());
  private readonly pile = new Pile((c) => this.tap(c));
  private readonly pairs = el('div', 'lg-pairs');
  private readonly field = button(null, () => this.num.select(0), 'lg-field');
  private mark: 'wrong' | 'right' | null = null;
  /** Pairs on their way to the tray. */
  private flying = 0;

  constructor(
    private m: Mentors,
    private t: PurseTask,
  ) {}

  mount(content: HTMLElement): void {
    this.m.hide();
    const kinds: ChipKind[] = [...Array<ChipKind>(this.t.coins).fill('coin'), ...Array<ChipKind>(this.t.notes).fill('note')];
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
    }
    for (const k of kinds) this.pile.add(k);
    const purse = el('div', 'lg-purse');
    purse.append(this.pile.el);
    const tray = el('div', 'lg-tray');
    tray.append(el('div', 'lg-label', loc('Nullpaare – jedes ist 0 wert:', 'Zero pairs – each is worth 0:')), this.pairs);
    const answer = el('div', 'lg-answer');
    answer.append(el('span', '', loc('Wert des Beutels:', 'Value of the purse:')), this.field);
    const left = el('div', 'lg-left');
    left.append(purse, tray, answer);
    const layout = el('div', 'lg-layout');
    layout.append(left, this.num.pad);
    content.append(layout, this.m.npc.el, this.m.pi.el);
    this.num.select(0);
    this.render();
  }

  private render(): void {
    this.field.innerHTML = fieldHtml(this.num, 0);
    this.field.classList.toggle('sel', this.num.sel === 0);
    this.field.classList.toggle('wrong', this.mark === 'wrong');
    this.field.classList.toggle('right', this.mark === 'right');
  }

  private edited(): void {
    this.mark = null;
    this.render();
  }

  private tap(c: Chip): void {
    const s = this.pile.sel;
    if (s && s.kind !== c.kind) void this.pairUp(s, c);
    else this.pile.select(s === c ? null : c);
  }

  /** The coin and the note fly to the tray together. */
  private async pairUp(a: Chip, b: Chip, dur = 0.45): Promise<void> {
    const [coin, note] = a.kind === 'coin' ? [a, b] : [b, a];
    this.pile.select(null);
    this.pile.remove(coin);
    this.pile.remove(note);
    const zp = el('div', 'lg-zp pending');
    const c = miniChip('coin');
    const n = miniChip('note');
    zp.append(c, n);
    this.pairs.append(zp);
    this.flying++;
    audio.whoosh();
    await Promise.all([fly(coin.el, c, dur), fly(note.el, n, dur)]);
    this.flying--;
    zp.classList.remove('pending');
    flash(zp, 'pop');
    audio.click();
  }

  /** Clears away all pairs that are left (the solution, or after a right answer typed without pairing). */
  private async clearPairs(gap: number): Promise<void> {
    this.pile.select(null);
    for (;;) {
      const coin = this.pile.find('coin');
      const note = this.pile.find('note');
      if (!coin || !note) break;
      void this.pairUp(coin, note, 0.4);
      await wait(gap);
    }
    while (this.flying) await wait(0.05);
  }

  key(e: KeyboardEvent): boolean {
    if (this.num.key(e)) return true;
    if (e.code === 'KeyN') {
      const coin = this.pile.find('coin');
      const note = this.pile.find('note');
      if (coin && note) void this.pairUp(coin, note);
      return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.pile.setEnabled(on);
    this.num.setEnabled(on);
    this.field.disabled = !on;
  }

  async evaluate(): Promise<EvalResult> {
    this.m.hide();
    const v = this.num.value(0);
    if (v === null) return { kind: 'incomplete', msg: loc('Gib ein, wie viel der Beutel wert ist.', 'Enter how much the purse is worth.') };
    if (v === purseValue(this.t)) {
      this.mark = 'right';
      this.render();
      await this.clearPairs(0.18);
      return { kind: 'ok', explain: { text: this.explain() } };
    }
    this.mark = 'wrong';
    this.render();
    flash(this.field, 'shake');
    this.num.select(0);
    return {
      kind: 'wrong',
      msg:
        purseMistake(this.t, v) ??
        loc('Das stimmt noch nicht. Räum die Nullpaare weg und zähl, was übrig bleibt.', 'Not right yet. Clear away the zero pairs and count what is left.'),
    };
  }

  private explain(): Loc {
    const { coins, notes } = this.t;
    const v = purseValue(this.t);
    const p = Math.min(coins, notes);
    const left = v > 0 ? coinsWord(v) : notesWord(-v);
    const calc = `${coins} + (${MINUS}${notes}) = ${fmt(v)}`;
    return loc(
      `${coinsWord(coins).de} und ${notesWord(notes).de}: ${pairsWord(p).de} heben sich auf. Übrig bleiben ${left.de} – der Beutel ist ${fmt(v)} wert.\n${calc}`,
      `${coinsWord(coins).en} and ${notesWord(notes).en}: ${pairsWord(p).en} cancel out. What is left is ${left.en} – the purse is worth ${fmt(v)}.\n${calc}`,
    );
  }

  private idea(): HintContent {
    this.m.hide();
    return {
      text: loc(
        'Eine Münze und ein Schuldschein heben sich auf: 1 + (−1) = 0. Räum Nullpaare weg, bis nur noch *eine Sorte* übrig ist – die zählst du. Sind es Schuldscheine, ist der Beutel *negativ*.',
        'A coin and a debt note cancel out: 1 + (−1) = 0. Clear away zero pairs until only *one kind* is left – then count those. If they are debt notes, the purse is *negative*.',
      ),
    };
  }

  private tip(): HintContent {
    this.m.hide();
    const { coins, notes } = this.t;
    const p = Math.min(coins, notes);
    return {
      text: loc(
        `Im Beutel sind ${coinsWord(coins).de} und ${notesWord(notes).de}. Das sind ${pairsWord(p).de}. Was bleibt übrig, wenn sie weg sind? Als Rechnung: ${coins} + (${MINUS}${notes}) = ?`,
        `The purse holds ${coinsWord(coins).en} and ${notesWord(notes).en}. That makes ${pairsWord(p).en}. What is left when they are gone? As a calculation: ${coins} + (${MINUS}${notes}) = ?`,
      ),
    };
  }

  async solve(): Promise<HintContent> {
    this.m.hide();
    await this.clearPairs(0.3);
    this.num.set(0, purseValue(this.t));
    this.mark = 'right';
    this.num.sel = -1;
    this.render();
    return { text: this.explain() };
  }

  async intro(): Promise<void> {
    const { m } = this;
    await m.say(
      'penny',
      loc(
        'Willkommen in meinem Schuldbuch! Jeder Gast hat hier ein Konto. Wer Gold bei mir hat, hat *Guthaben*. Wer anschreiben lässt, hat *Schulden*.',
        'Welcome to my book of debts! Every guest has an account here. If you have gold with me, you have *credit*. If you put things on the slate, you have *debt*.',
      ),
    );
    await m.say(
      'penny',
      loc(
        'Eine *Goldmünze* ist +1 wert, ein *Schuldschein* −1 – den muss man irgendwann bezahlen. Eine Münze bezahlt genau einen Schein: Zusammen sind sie *nichts* wert. Ein *Nullpaar*!',
        'A *gold coin* is worth +1, a *debt note* −1 – some day you have to pay it. One coin pays exactly one note: together they are worth *nothing*. A *zero pair*!',
      ),
    );
    await m.say('pi', loc('Kraah! Nichts wert? Dann kann man die ja einfach wegräumen!', 'Squawk! Worth nothing? Then you can just clear them away!'));
    const coin = this.pile.find('coin')!;
    const note = this.pile.find('note')!;
    this.pile.select(coin);
    await wait(0.6);
    await this.pairUp(coin, note, 0.6);
    m.show(
      'penny',
      loc(
        'Genau so! Am Wert ändert das nichts. Jetzt du: Räum die Nullpaare weg – und sag mir, wie viel der Beutel wert ist.',
        'Exactly! That does not change the value. Your turn: clear away the zero pairs – and tell me what the purse is worth.',
      ),
    );
  }
}

// ---------- round 2: taking away what is not there ----------

const MAX_CHIPS = 24;

class TakeRound implements PanelTask {
  readonly task: Loc;
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.tip()];
  private readonly num = new NumEntry(1, () => this.edited());
  private readonly pile = new Pile((c) => this.tap(c));
  private readonly field = button(null, () => this.num.select(0), 'lg-field');
  private readonly pairBtn = button(loc('+ Nullpaar hinlegen', '+ Lay down a zero pair'), () => this.layPair(), 'btn lg-tool');
  private readonly takeBtn: HTMLButtonElement;
  private readonly slots: HTMLElement[] = [];
  private readonly want: ChipKind;
  private readonly n: number;
  private taken = 0;
  private laid = 0;
  private busy = 0;
  private mark: 'wrong' | 'right' | null = null;

  constructor(
    private m: Mentors,
    private t: TakeTask,
  ) {
    this.want = t.take < 0 ? 'note' : 'coin';
    this.n = Math.abs(t.take);
    const what = chipsWord(this.want, this.n);
    this.task =
      this.want === 'note'
        ? loc(
            `Penny streicht Schulden: Sie nimmt *${what.de}* aus dem Beutel. Wie viel ist er danach wert? Fehlen Scheine, leg *Nullpaare* dazu – die ändern den Wert nicht.`,
            `Penny cancels debt: she takes *${what.en}* out of the purse. What is it worth afterwards? If there aren’t enough notes, lay down *zero pairs* – they don’t change the value.`,
          )
        : loc(
            `Penny kassiert: Sie nimmt *${what.de}* aus dem Beutel. Wie viel ist er danach wert? Fehlen Münzen, leg *Nullpaare* dazu – die ändern den Wert nicht.`,
            `Penny collects: she takes *${what.en}* out of the purse. What is it worth afterwards? If there aren’t enough coins, lay down *zero pairs* – they don’t change the value.`,
          );
    this.takeBtn = button(
      this.want === 'note' ? loc('Schuldschein wegnehmen', 'Take away a debt note') : loc('Münze wegnehmen', 'Take away a coin'),
      () => this.takeOne(),
      'btn lg-tool',
    );
  }

  mount(content: HTMLElement): void {
    this.m.hide();
    const { start } = this.t;
    for (let i = 0; i < Math.abs(start); i++) this.pile.add(start > 0 ? 'coin' : 'note');
    const purse = el('div', 'lg-purse');
    const cap = el('div', 'lg-cap');
    const v = el('span');
    v.innerHTML = numHtml(start);
    cap.append(el('span', '', loc('Am Anfang:', 'At the start:')), v);
    purse.append(cap, this.pile.el);
    this.pairBtn.title = 'N';
    this.takeBtn.title = 'W';
    const tools = el('div', 'lg-tools');
    tools.append(this.pairBtn, this.takeBtn);
    const takenBox = el('div', 'lg-taken');
    const row = el('div', 'lg-slots');
    for (let i = 0; i < this.n; i++) {
      const s = el('div', 'lg-slot');
      this.slots.push(s);
      row.append(s);
    }
    takenBox.append(el('div', 'lg-label', loc('Weggenommen:', 'Taken away:')), row);
    const answer = el('div', 'lg-answer term');
    const term = el('span', 'lg-term');
    term.innerHTML = `${mathHtml(takeTerm(this.t))} =`;
    answer.append(term, this.field);
    const left = el('div', 'lg-left');
    left.append(purse, tools, takenBox, answer);
    const layout = el('div', 'lg-layout');
    layout.append(left, this.num.pad);
    content.append(layout, this.m.npc.el, this.m.pi.el);
    this.num.select(0);
    this.render();
  }

  private render(): void {
    this.field.innerHTML = fieldHtml(this.num, 0);
    this.field.classList.toggle('sel', this.num.sel === 0);
    this.field.classList.toggle('wrong', this.mark === 'wrong');
    this.field.classList.toggle('right', this.mark === 'right');
  }

  private edited(): void {
    this.mark = null;
    this.render();
  }

  private say(text: Loc): void {
    this.m.show('penny', text);
  }

  private tap(c: Chip): void {
    if (this.taken >= this.n) return this.enough();
    if (c.kind !== this.want)
      return this.say(
        this.want === 'note'
          ? loc('Ich nehme *Schuldscheine* weg, keine Münzen!', 'I take away *debt notes*, not coins!')
          : loc('Ich nehme *Münzen* weg, keine Schuldscheine!', 'I take away *coins*, not debt notes!'),
      );
    void this.take(c);
  }

  private enough(): void {
    this.say(
      loc(
        `Genug – ${chipsWord(this.want, this.n).de} sind weg. Wie viel ist der Beutel jetzt wert?`,
        `That’s enough – ${chipsWord(this.want, this.n).en} are gone. What is the purse worth now?`,
      ),
    );
  }

  private takeOne(): void {
    if (this.taken >= this.n) return this.enough();
    const c = this.pile.find(this.want);
    if (c) {
      void this.take(c);
      return;
    }
    this.say(
      this.want === 'note'
        ? loc('Hier ist kein Schuldschein mehr! Leg ein *Nullpaar* hin – das ändert den Wert nicht.', 'There is no debt note left! Lay down a *zero pair* – that doesn’t change the value.')
        : loc('Hier ist keine Münze mehr! Leg ein *Nullpaar* hin – das ändert den Wert nicht.', 'There is no coin left! Lay down a *zero pair* – that doesn’t change the value.'),
    );
  }

  private async take(c: Chip, dur = 0.45): Promise<void> {
    const slot = this.slots[this.taken++];
    this.pile.remove(c);
    const mini = miniChip(c.kind);
    mini.classList.add('pending');
    slot.append(mini);
    this.busy++;
    audio.whoosh();
    await fly(c.el, mini, dur);
    this.busy--;
    mini.classList.remove('pending');
    slot.classList.add('full');
    flash(mini, 'pop');
    audio.click();
  }

  private layPair(): void {
    if (this.pile.chips.length + 2 > MAX_CHIPS) return this.say(loc('Mehr passt nicht in den Beutel!', 'No more room in the purse!'));
    this.pile.add('coin', true);
    this.pile.add('note', true);
    audio.pickup();
    if (++this.laid === 1 && this.taken === 0)
      this.say(
        loc(
          `Ein Nullpaar ist 0 wert: Der Beutel ist immer noch ${fmt(this.t.start)} wert. Aber jetzt ist ${this.want === 'note' ? 'ein Schuldschein' : 'eine Münze'} mehr da!`,
          `A zero pair is worth 0: the purse is still worth ${fmt(this.t.start)}. But now there is one more ${this.want === 'note' ? 'debt note' : 'coin'}!`,
        ),
      );
  }

  /** Lays down the missing pairs and takes away the rest (solution, or to show a right answer in the purse). */
  private async finishModel(gap: number): Promise<void> {
    const missing = this.n - this.taken - this.pile.count(this.want);
    for (let i = 0; i < missing; i++) {
      this.pile.add('coin', true);
      this.pile.add('note', true);
      audio.pickup();
      await wait(gap);
    }
    while (this.taken < this.n) {
      void this.take(this.pile.find(this.want)!, 0.4);
      await wait(gap);
    }
    while (this.busy) await wait(0.05);
  }

  key(e: KeyboardEvent): boolean {
    if (this.num.key(e)) return true;
    if (e.code === 'KeyN') {
      audio.click();
      this.layPair();
      return true;
    }
    if (e.code === 'KeyW' || e.code === 'KeyT') {
      audio.click();
      this.takeOne();
      return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.pile.setEnabled(on);
    this.num.setEnabled(on);
    this.field.disabled = !on;
    this.pairBtn.disabled = !on;
    this.takeBtn.disabled = !on;
  }

  async evaluate(): Promise<EvalResult> {
    this.m.hide();
    const v = this.num.value(0);
    if (v === null) return { kind: 'incomplete', msg: loc('Gib ein, wie viel der Beutel danach wert ist.', 'Enter what the purse is worth afterwards.') };
    if (v === takeResult(this.t)) {
      this.mark = 'right';
      this.render();
      await this.finishModel(0.3);
      return { kind: 'ok', explain: { text: takeExplain(this.t) } };
    }
    this.mark = 'wrong';
    this.render();
    flash(this.field, 'shake');
    this.num.select(0);
    return {
      kind: 'wrong',
      msg:
        takeMistake(this.t, v) ??
        loc('Das stimmt noch nicht. Leg Nullpaare hin, nimm weg und zähl, was übrig bleibt.', 'Not right yet. Lay down zero pairs, take away and count what is left.'),
    };
  }

  private idea(): HintContent {
    this.m.hide();
    const w = this.want === 'note' ? loc('Schuldscheine', 'debt notes') : loc('Münzen', 'coins');
    return {
      text: loc(
        `Sind nicht genug ${w.de} da, legst du *Nullpaare* dazu: je eine Münze und einen Schuldschein. Zusammen sind sie 0 wert – am Wert des Beutels ändert sich nichts. Dann kannst du wegnehmen.`,
        `If there aren’t enough ${w.en}, lay down *zero pairs*: one coin and one debt note each. Together they are worth 0 – the value of the purse does not change. Then you can take away.`,
      ),
    };
  }

  private tip(): HintContent {
    this.m.hide();
    const p = pairsNeeded(this.t.start, this.t.take);
    const have = this.n - p;
    const what = chipsWord(this.want, this.n);
    const none = this.want === 'note' ? loc('ist aber kein einziger', 'holds none') : loc('ist aber keine einzige', 'holds none');
    const inside = have ? loc(`sind aber nur ${have}`, `holds only ${have}`) : none;
    return {
      text: loc(
        `Du sollst ${what.de} wegnehmen, im Beutel ${inside.de}. Leg also ${pairsWord(p).de} hin und nimm dann ${what.de} weg. Was bleibt übrig?`,
        `You need to take away ${what.en}, but the purse ${inside.en}. So lay down ${pairsWord(p).en} and then take away ${what.en}. What is left?`,
      ),
    };
  }

  async solve(): Promise<HintContent> {
    this.m.hide();
    await this.finishModel(0.45);
    this.num.set(0, takeResult(this.t));
    this.mark = 'right';
    this.num.sel = -1;
    this.render();
    return { text: takeExplain(this.t) };
  }

  async intro(): Promise<void> {
    const { m, t } = this;
    const what = notesWord(this.n);
    await m.say(
      'penny',
      loc(
        `Jetzt streiche ich Schulden: Ich nehme ${what.de} aus diesem Beutel. Aber Moment … da ist ja gar kein Schuldschein drin!`,
        `Now I cancel debt: I take ${what.en} out of this purse. But wait … there isn’t a single debt note in it!`,
      ),
    );
    await m.say(
      'penny',
      loc(
        'Kein Problem! Ein *Nullpaar* ist 0 wert – davon darf ich so viele dazulegen, wie ich will. Der Beutel ist danach genauso viel wert wie vorher.',
        'No problem! A *zero pair* is worth 0 – I may add as many as I like. Afterwards the purse is worth exactly as much as before.',
      ),
    );
    this.pile.add('coin', true);
    this.pile.add('note', true);
    this.laid++;
    audio.pickup();
    await wait(0.6);
    m.show(
      'penny',
      loc(
        `Ein Nullpaar liegt schon da. Leg weitere hin, bis du ${what.de} wegnehmen kannst. Wie viel ist der Beutel danach wert? ${takeTerm(t)} = ?`,
        `One zero pair is already there. Lay down more until you can take away ${what.en}. What is the purse worth afterwards? ${takeTerm(t)} = ?`,
      ),
    );
  }
}

// ---------- round 3: bookings, line by line ----------

/** What a booking does to the balance: "+ (−4) works like − 4: 4 gold more debt – poorer." */
function bookingWhy(b: Booking): Loc {
  const a = b.amount;
  switch (b.kind) {
    case 'pay':
      return loc(`*+ ${a}*: ${a} Gold mehr – das Konto wird *reicher*.`, `*+ ${a}*: ${a} gold more – the account gets *richer*.`);
    case 'slate':
      return loc(
        `*+ (${MINUS}${a})* wirkt wie *${MINUS} ${a}*: ${a} Gold mehr Schulden – das Konto wird *ärmer*.`,
        `*+ (${MINUS}${a})* works like *${MINUS} ${a}*: ${a} gold more debt – the account gets *poorer*.`,
      );
    case 'cancel':
      return loc(
        `*${MINUS} (${MINUS}${a})* wirkt wie *+ ${a}*: ${a} Gold weniger Schulden – das Konto wird *reicher*.`,
        `*${MINUS} (${MINUS}${a})* works like *+ ${a}*: ${a} gold less debt – the account gets *richer*.`,
      );
    case 'payout':
      return loc(`*${MINUS} ${a}*: ${a} Gold weniger – das Konto wird *ärmer*.`, `*${MINUS} ${a}*: ${a} gold less – the account gets *poorer*.`);
  }
}

/** "Sam the Cook puts 4 gold on the slate" (a cancelled debt is Penny's doing). */
function bookingSentence(name: Loc, b: Booking): Loc {
  const t = bookingText(b);
  return b.kind === 'cancel' ? t : loc(`${name.de} ${t.de}`, `${name.en} ${t.en}`);
}

class BookRound implements PanelTask {
  readonly task: Loc;
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.tip()];
  private readonly bal: number[];
  private readonly num: NumEntry;
  private readonly fields: HTMLButtonElement[];
  private readonly trs: HTMLTableRowElement[] = [];
  /** The line being filled in; the ones above are written in ink. */
  private cur = 0;
  private wrong = false;
  private enabled = true;

  constructor(
    private m: Mentors,
    private t: BookTask,
    private g: number,
  ) {
    this.bal = balances(t);
    this.num = new NumEntry(t.rows.length, () => this.edited());
    this.fields = t.rows.map((_, k) => button(null, () => this.pick(k), 'lg-field'));
    const name = GUESTS[g];
    this.task = loc(
      `Das Konto von *${name.de}*: Rechne Zeile für Zeile den neuen *Kontostand* aus.`,
      `*${name.en}*’s account: work out the new *balance* line by line.`,
    );
  }

  mount(content: HTMLElement): void {
    this.m.hide();
    const { t } = this;
    const name = GUESTS[this.g];
    const book = el('div', 'lg-book');
    book.append(el('div', 'lg-head', loc(`Konto: ${name.de}`, `Account: ${name.en}`)));
    const table = el('table', 'lg-table');
    const head = el('tr');
    head.append(el('th', '', loc('Buchung', 'Booking')), el('th', '', loc('Rechnung', 'Calculation')), el('th', 'bal', loc('Kontostand', 'Balance')));
    const open = el('tr', 'start');
    const v0 = el('td', 'bal');
    v0.innerHTML = numHtml(t.start);
    open.append(el('td', 'txt', loc('Anfangsstand', 'Opening balance')), el('td', 'op'), v0);
    table.append(head, open);
    t.rows.forEach((b, k) => {
      const tr = el('tr');
      const op = el('td', 'op');
      op.innerHTML = termHtml(nbspMath(bookingOp(b)));
      const cell = el('td', 'bal');
      cell.append(this.fields[k]);
      tr.append(el('td', 'txt', bookingText(b)), op, cell);
      tr.addEventListener('click', () => this.pick(k));
      this.trs.push(tr);
      table.append(tr);
    });
    book.append(table);
    const layout = el('div', 'lg-layout');
    layout.append(book, this.num.pad);
    content.append(layout, this.m.npc.el, this.m.pi.el);
    this.num.select(0);
    this.render();
  }

  private before(k: number): number {
    return k ? this.bal[k - 1] : this.t.start;
  }

  private pick(k: number): void {
    if (!this.enabled || k < this.cur) return;
    if (k > this.cur) {
      this.m.show('penny', loc('Eins nach dem anderen: Dafür brauchst du erst den Kontostand darüber!', 'One at a time: for that you first need the balance above it!'));
      return;
    }
    this.num.select(k);
    this.render();
  }

  private edited(): void {
    this.wrong = false;
    this.render();
  }

  private render(): void {
    this.fields.forEach((f, k) => {
      const done = k < this.cur;
      const now = k === this.cur;
      f.innerHTML = done ? numHtml(this.bal[k]) : now ? fieldHtml(this.num, k) : '';
      f.classList.toggle('ink', done);
      f.classList.toggle('future', k > this.cur);
      f.classList.toggle('sel', now && this.num.sel === k);
      f.classList.toggle('wrong', now && this.wrong);
      f.disabled = !now || !this.enabled;
      this.trs[k]?.classList.toggle('cur', now);
      this.trs[k]?.classList.toggle('future', k > this.cur);
    });
  }

  key(e: KeyboardEvent): boolean {
    return this.enabled && this.num.key(e);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.num.setEnabled(on);
    this.render();
  }

  async evaluate(): Promise<EvalResult> {
    this.m.hide();
    const k = this.cur;
    const v = this.num.value(k);
    if (v === null) return { kind: 'incomplete', msg: loc('Trag den neuen Kontostand ein.', 'Enter the new balance.') };
    if (v === this.bal[k]) {
      this.cur++;
      this.wrong = false;
      if (this.cur < this.fields.length) this.num.select(this.cur);
      else this.num.sel = -1;
      this.render();
      flash(this.fields[k], 'pop');
      if (this.cur === this.fields.length) return { kind: 'ok', explain: { text: this.explain() } };
      return { kind: 'progress', msg: loc('Stimmt! Weiter mit der nächsten Buchung.', 'Right! On to the next booking.') };
    }
    this.wrong = true;
    this.num.select(k);
    this.render();
    flash(this.fields[k], 'shake');
    return {
      kind: 'wrong',
      msg:
        bookingMistake(this.before(k), this.t.rows[k], v) ??
        loc(
          'Das stimmt noch nicht. Nimm den Kontostand aus der Zeile darüber und rechne die Buchung.',
          'Not right yet. Take the balance from the line above and do the booking.',
        ),
    };
  }

  private explain(): Loc {
    const lines = this.t.rows.map((b, k) => `${bookingTerm(this.before(k), b)} = ${fmt(this.bal[k])}`);
    const end = this.bal[this.bal.length - 1];
    const name = GUESTS[this.g];
    const last =
      end < 0
        ? loc(`Am Ende hat ${name.de} ${-end} Gold Schulden.`, `In the end ${name.en} is ${-end} gold in debt.`)
        : end > 0
          ? loc(`Am Ende hat ${name.de} ${end} Gold Guthaben.`, `In the end ${name.en} has ${end} gold in credit.`)
          : loc(`Am Ende ist das Konto von ${name.de} ausgeglichen.`, `In the end ${name.en}’s account is even.`);
    return loc([...lines, last.de].join('\n'), [...lines, last.en].join('\n'));
  }

  private idea(): HintContent {
    this.m.hide();
    const find = (kind: BookingKind) => this.t.rows.find((b) => b.kind === kind)!;
    return {
      text: joinLoc(
        [
          loc('Neuer Kontostand = der Kontostand darüber, dann die Rechnung der Zeile.', 'New balance = the balance above, then the line’s calculation.'),
          bookingWhy(find('slate')),
          bookingWhy(find('cancel')),
        ],
        '\n',
      ),
    };
  }

  private tip(): HintContent {
    this.m.hide();
    const k = Math.min(this.cur, this.fields.length - 1);
    const b = this.t.rows[k];
    const before = this.before(k);
    const right = bookingDelta(b) > 0;
    const go = loc(`Start bei ${fmt(before)} und geh ${b.amount} nach ${right ? 'rechts' : 'links'}.`, `Start at ${fmt(before)} and go ${b.amount} to the ${right ? 'right' : 'left'}.`);
    const text = bookingText(b);
    return {
      text: joinLoc([loc(`„${text.de}“: ${bookingTerm(before, b)} = ?`, `“${text.en}”: ${bookingTerm(before, b)} = ?`), bookingWhy(b), go], '\n'),
      svg: numberLineSvg(before - 10, before + 10, [{ v: before }]),
    };
  }

  async solve(): Promise<HintContent> {
    this.m.hide();
    this.wrong = false;
    while (this.cur < this.fields.length) {
      const k = this.cur;
      this.num.set(k, this.bal[k]);
      this.num.sel = k;
      this.render();
      audio.click();
      await wait(0.45);
      this.cur++;
      this.num.sel = -1;
      this.render();
      flash(this.fields[k], 'pop');
      await wait(0.25);
    }
    return { text: this.explain() };
  }

  async intro(): Promise<void> {
    const { m, t } = this;
    const name = GUESTS[this.g];
    const op = (kind: BookingKind) => bookingOp(t.rows.find((b) => b.kind === kind)!);
    await m.say(
      'penny',
      loc(
        `Hier ist das Konto von ${name.de}. Guthaben schreibe ich mit *blauer* Tinte, Schulden mit *roter*.`,
        `Here is ${name.en}’s account. I write credit in *blue* ink and debt in *red*.`,
      ),
    );
    await m.say(
      'penny',
      loc(
        `Es gibt vier Sorten Buchungen: *Einzahlen* ist ${op('pay')}. *Anschreiben* sind neue Schulden: ${op('slate')}. *Auszahlen* ist ${op('payout')}. Und wenn ich Schulden *streiche*, nehme ich Schulden weg: ${op('cancel')}.`,
        `There are four kinds of booking: *paying in* is ${op('pay')}. *Putting it on the slate* is new debt: ${op('slate')}. *Taking out* is ${op('payout')}. And when I *cancel* debt, I take debt away: ${op('cancel')}.`,
      ),
    );
    const b = t.rows[0];
    await wait(0.3);
    this.num.set(0, this.bal[0]);
    this.render();
    audio.click();
    await wait(0.7);
    this.cur = 1;
    this.num.select(1);
    this.render();
    flash(this.fields[0], 'pop');
    const said = bookingSentence(name, b);
    const calc = `${bookingTerm(t.start, b)} = ${fmt(this.bal[0])}`;
    m.show(
      'penny',
      loc(`${said.de}:\n${calc}\nJetzt du: die nächste Zeile!`, `${said.en}:\n${calc}\nYour turn: the next line!`),
    );
  }
}

// ---------- round 4: ink blots ----------

/** A splash of ink hiding a number. */
const BLOT_SVG =
  '<svg viewBox="0 0 64 48" aria-hidden="true"><g fill="#1b2340">' +
  '<path d="M32 6C38 5 41 10 45 9C50 8 54 12 52 17C51 20 57 22 56 27C55 32 50 32 50 36C50 41 44 43 40 41C36 39 33 44 28 43C23 42 22 37 18 37C13 37 9 33 11 28C12 24 7 21 10 17C13 13 18 15 20 11C22 7 27 7 32 6Z"/>' +
  '<circle cx="58" cy="10" r="2.6"/><circle cx="6" cy="38" r="2.2"/><circle cx="55" cy="43" r="1.8"/><circle cx="9" cy="9" r="1.5"/></g></svg>';

const checkSum = (r: BlotRow) => `${fmtTerm(r.before)} + ${fmtTerm(r.change)} = ${fmt(blotAfter(r))}`;

/** The check with the player's x: "Check: (−4) + 5 = 1 – but the book says 3." */
function probeLine(r: BlotRow, x: number): Loc {
  const after = blotAfter(r);
  if (r.blot === 'after') return loc(`Probe: ${checkSum(r)}, nicht ${fmt(x)}.`, `Check: ${checkSum(r)}, not ${fmt(x)}.`);
  const [a, c] = r.blot === 'before' ? [x, r.change] : [r.before, x];
  const s = `${fmtTerm(a)} + ${fmtTerm(c)} = ${fmt(a + c)}`;
  return loc(`Probe: ${s} – im Buch steht aber ${fmt(after)}.`, `Check: ${s} – but the book says ${fmt(after)}.`);
}

class BlotRound implements PanelTask {
  readonly task = loc(
    'Tintenkleckse im Schuldbuch! Unter jedem Klecks steckt eine Zahl *x*. Finde sie mit der *Umkehraufgabe* – und mach die *Probe*.',
    'Ink blots in the book of debts! Under each blot hides a number *x*. Find it with the *inverse calculation* – and *check* it.',
  );
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.tip()];
  private readonly num: NumEntry;
  private readonly fields: HTMLButtonElement[];
  private readonly trs: HTMLTableRowElement[] = [];
  /** The table cell under each line's blot. */
  private readonly blots: HTMLElement[] = [];
  private readonly solved: boolean[];
  private readonly wrong: boolean[];
  private enabled = true;

  constructor(
    private m: Mentors,
    private t: BlotTask,
  ) {
    this.num = new NumEntry(t.rows.length, (k) => this.edited(k));
    this.fields = t.rows.map((_, k) => button(null, () => this.pick(k), 'lg-field'));
    this.solved = t.rows.map(() => false);
    this.wrong = t.rows.map(() => false);
  }

  mount(content: HTMLElement): void {
    this.m.hide();
    const book = el('div', 'lg-book');
    book.append(el('div', 'lg-head', loc('Alte Buchungen', 'Old bookings')));
    const table = el('table', 'lg-table blots');
    const head = el('tr');
    head.append(
      el('th', '', loc('alter Stand', 'old balance')),
      el('th', '', loc('Änderung', 'change')),
      el('th', '', loc('neuer Stand', 'new balance')),
      el('th'),
    );
    table.append(head);
    this.t.rows.forEach((r, k) => {
      const tr = el('tr');
      const parts: BlotPart[] = ['before', 'change', 'after'];
      for (const part of parts) {
        const td = el('td', 'v');
        if (part === r.blot) {
          td.classList.add('blotted');
          td.innerHTML = `<span class="lg-blot">${BLOT_SVG}<i>x</i></span>`;
          this.blots[k] = td;
        } else td.innerHTML = part === 'change' ? termHtml(fmtSigned(r.change)) : numHtml(part === 'before' ? r.before : blotAfter(r));
        tr.append(td);
      }
      const xs = el('td', 'xs');
      const lab = el('span', 'lg-x');
      lab.innerHTML = '<i>x</i> =';
      xs.append(lab, this.fields[k]);
      tr.append(xs);
      tr.addEventListener('click', () => this.pick(k));
      this.trs.push(tr);
      table.append(tr);
    });
    book.append(table);
    const layout = el('div', 'lg-layout');
    layout.append(book, this.num.pad);
    content.append(layout, this.m.npc.el, this.m.pi.el);
    this.num.select(0);
    this.render();
  }

  private open(): number[] {
    return this.solved.flatMap((s, k) => (s ? [] : [k]));
  }

  private pick(k: number): void {
    if (!this.enabled || this.solved[k]) return;
    this.num.select(k);
    this.render();
  }

  private edited(k: number): void {
    this.wrong[k] = false;
    this.render();
  }

  private render(): void {
    this.fields.forEach((f, k) => {
      const done = this.solved[k];
      const sel = !done && this.num.sel === k;
      f.innerHTML = done ? numHtml(blotAnswer(this.t.rows[k])) : fieldHtml(this.num, k);
      f.classList.toggle('sel', sel);
      f.classList.toggle('wrong', !done && this.wrong[k]);
      f.classList.toggle('right', done);
      f.disabled = done || !this.enabled;
      this.trs[k]?.classList.toggle('sel', sel);
      this.trs[k]?.classList.toggle('done', done);
    });
  }

  /** The blot washes away and shows the number. */
  private wash(k: number): void {
    this.solved[k] = true;
    this.wrong[k] = false;
    const r = this.t.rows[k];
    const td = this.blots[k];
    const under = el('span', 'lg-under');
    under.innerHTML = `<span>${r.blot === 'change' ? termHtml(fmtSigned(r.change)) : numHtml(blotAnswer(r))}</span>`;
    td.append(under);
    td.classList.add('washed');
    audio.splash();
  }

  private step(d: number): void {
    const open = this.open();
    if (!open.length) return;
    const i = open.indexOf(this.num.sel);
    this.num.select(open[i < 0 ? (d > 0 ? 0 : open.length - 1) : (i + d + open.length) % open.length]);
    this.render();
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    if (this.num.key(e)) return true;
    switch (e.code) {
      case 'Tab':
        this.step(e.shiftKey ? -1 : 1);
        return true;
      case 'ArrowDown':
        this.step(1);
        return true;
      case 'ArrowUp':
        this.step(-1);
        return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.num.setEnabled(on);
    this.render();
  }

  async evaluate(): Promise<EvalResult> {
    this.m.hide();
    const open = this.open();
    const empty = open.filter((k) => this.num.value(k) === null);
    if (empty.length) {
      this.num.select(empty[0]);
      this.render();
      return {
        kind: 'incomplete',
        msg:
          empty.length === 1
            ? loc('Unter einem Klecks fehlt noch dein x.', 'One blot is still missing your x.')
            : loc(`Unter ${empty.length} Klecksen fehlt noch dein x.`, `${empty.length} blots are still missing your x.`),
      };
    }
    const wrong: number[] = [];
    for (const k of open) {
      if (this.num.value(k) !== blotAnswer(this.t.rows[k])) {
        wrong.push(k);
        continue;
      }
      this.wash(k);
      this.render();
      await wait(0.45);
    }
    if (!wrong.length) {
      this.num.sel = -1;
      this.render();
      return { kind: 'ok', explain: { text: this.explain() } };
    }
    for (const k of wrong) this.wrong[k] = true;
    const k = wrong[0];
    this.num.select(k);
    this.render();
    for (const i of wrong) flash(this.fields[i], 'shake');
    const r = this.t.rows[k];
    const v = this.num.value(k)!;
    return {
      kind: 'wrong',
      msg: joinLoc([blotMistake(r, v) ?? loc('Das stimmt noch nicht.', 'Not right yet.'), probeLine(r, v)], '\n'),
    };
  }

  private explain(): Loc {
    const de = this.t.rows.map((r) => (r.blot === 'after' ? blotInverse(r) : `${blotInverse(r)}  –  Probe: ${checkSum(r)} ✓`));
    const en = this.t.rows.map((r) => (r.blot === 'after' ? blotInverse(r) : `${blotInverse(r)}  –  check: ${checkSum(r)} ✓`));
    return loc(de.join('\n'), en.join('\n'));
  }

  private idea(): HintContent {
    this.m.hide();
    return {
      text: loc(
        'Jede Zeile heißt: *alter Stand + Änderung = neuer Stand*.\nFehlt die Änderung: *neu − alt*.\nFehlt der alte Stand, mach die Änderung rückgängig: *neu − Änderung*.\nDann die *Probe*: x einsetzen und nachrechnen!',
        'Every line says: *old balance + change = new balance*.\nChange missing: *new − old*.\nOld balance missing: undo the change – *new − change*.\nThen *check*: put x in and work it out!',
      ),
    };
  }

  private tip(): HintContent {
    this.m.hide();
    const open = this.open();
    const k = open.find((i) => this.wrong[i]) ?? (open.includes(this.num.sel) ? this.num.sel : (open[0] ?? 0));
    const r = this.t.rows[k];
    return {
      text: loc(`${blotEquation(r)}\nUmkehraufgabe: ${openEnd(blotInverse(r))}`, `${blotEquation(r)}\nInverse: ${openEnd(blotInverse(r))}`),
    };
  }

  async solve(): Promise<HintContent> {
    this.m.hide();
    for (const k of this.open()) {
      this.num.set(k, blotAnswer(this.t.rows[k]));
      this.num.select(k);
      this.render();
      audio.click();
      await wait(0.4);
      this.wash(k);
      this.render();
      await wait(0.45);
    }
    this.num.sel = -1;
    this.render();
    return { text: this.explain() };
  }

  async intro(): Promise<void> {
    const { m } = this;
    await m.say('penny', loc('Oh nein! *Tintenkleckse* in meinem Buch! Unter jedem Klecks steckt eine Zahl.', 'Oh no! *Ink blots* in my book! Under each blot hides a number.'));
    await m.say('pi', loc('Kraah! Ich war’s nicht!', 'Squawk! It wasn’t me!'));
    await m.say(
      'penny',
      loc(
        'Jede Zeile heißt: *alter Stand + Änderung = neuer Stand*. Die Zahl unterm Klecks nennen wir *x*. Rückwärts rechnet man mit der *Umkehraufgabe* – und mit der *Probe* prüft man nach.',
        'Every line says: *old balance + change = new balance*. We call the number under the blot *x*. You work backwards with the *inverse calculation* – and *check* it afterwards.',
      ),
    );
    const k = Math.max(0, this.t.rows.findIndex((r) => r.blot === 'change'));
    const r = this.t.rows[k];
    this.num.select(k);
    this.render();
    await wait(0.5);
    this.num.set(k, blotAnswer(r));
    this.render();
    audio.click();
    await wait(0.6);
    this.wash(k);
    this.num.select(this.open()[0] ?? -1);
    this.render();
    m.show(
      'penny',
      loc(
        `${blotEquation(r)}\nUmkehraufgabe: ${blotInverse(r)}\nProbe: ${checkSum(r)} ✓\nJetzt du!`,
        `${blotEquation(r)}\nInverse: ${blotInverse(r)}\nCheck: ${checkSum(r)} ✓\nYour turn!`,
      ),
    );
  }
}

// ---------- round 5: the poorest guest ----------

/** Badge letters of the guests (Karla is Carla in English). */
const INITIALS: Loc[] = [loc('M', 'M'), loc('E', 'E'), loc('R', 'R'), loc('S', 'S'), loc('K', 'C'), loc('F', 'F')];
const GUEST_COLORS = ['#8e1f24', '#2f7a55', '#c0562b', '#3f5fb0', '#7a4bb0', '#9a6a1c'];

class PoorRound implements PanelTask {
  readonly task = loc(
    'Wer ist der *ärmste* Gast im Hafen? Tipp die Gäste der Reihe nach an: vom *ärmsten* zum *reichsten*.',
    'Who is the *poorest* guest in the harbour? Tap the guests one after another: from the *poorest* to the *richest*.',
  );
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.tip()];
  private readonly cards: HTMLButtonElement[];
  /** Each card's place in the pool, kept empty while the card is in the ranking. */
  private readonly spots: HTMLElement[];
  private readonly slots: HTMLElement[];
  /** Cards (indices into t.guests) in the ranking, poorest first. */
  private order: number[] = [];
  /** Keyboard focus among the cards still in the pool. */
  private focus = 0;
  private bad: number[] = [];
  private good = false;
  private enabled = true;

  constructor(
    private m: Mentors,
    private t: PoorTask,
  ) {
    this.cards = t.guests.map((g, i) => {
      const c = button(null, () => this.tap(i), 'lg-guest');
      c.style.setProperty('--gc', GUEST_COLORS[g]);
      const v = el('span', 'lg-bal');
      v.innerHTML = numHtml(t.balances[i]);
      c.append(el('span', 'lg-badge', INITIALS[g]), el('span', 'lg-name', GUESTS[g]), v, el('span', 'lg-words', balanceWords(t.balances[i])));
      return c;
    });
    this.spots = t.guests.map(() => el('div', 'lg-spot'));
    this.slots = t.guests.map(() => el('div', 'lg-rank'));
  }

  mount(content: HTMLElement): void {
    this.m.hide();
    const pool = el('div', 'lg-pool');
    this.spots.forEach((s, i) => {
      s.append(this.cards[i]);
      pool.append(s);
    });
    const ranking = el('div', 'lg-ranking');
    const row = el('div', 'lg-ranks');
    this.slots.forEach((s, i) => {
      s.dataset.n = String(i + 1);
      row.append(s);
    });
    const ends = el('div', 'lg-ends');
    ends.append(el('span', '', loc('← ärmster', '← poorest')), el('span', '', loc('reichster →', 'richest →')));
    ranking.append(row, ends);
    content.append(pool, ranking, this.m.npc.el, this.m.pi.el);
    this.render();
  }

  private free(): number[] {
    return this.cards.flatMap((_, i) => (this.order.includes(i) ? [] : [i]));
  }

  private render(): void {
    this.cards.forEach((c, i) => {
      const r = this.order.indexOf(i);
      const home = r >= 0 ? this.slots[r] : this.spots[i];
      if (c.parentElement !== home) home.append(c);
      c.classList.toggle('placed', r >= 0);
      c.classList.toggle('focus', r < 0 && i === this.focus && this.enabled);
      c.classList.toggle('wrong', this.bad.includes(i));
      c.classList.toggle('right', this.good);
      c.disabled = !this.enabled;
    });
    this.slots.forEach((s, r) => s.classList.toggle('full', r < this.order.length));
  }

  /** Moves cards between pool and ranking and lets them glide there (FLIP). */
  private move(change: () => void): void {
    const from = this.cards.map((c) => c.getBoundingClientRect());
    change();
    this.render();
    this.cards.forEach((c, i) => {
      const a = from[i];
      const b = c.getBoundingClientRect();
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      if (Math.abs(dx) + Math.abs(dy) < 1) return;
      c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3, .7, .4, 1)' });
    });
  }

  private tap(i: number): void {
    if (!this.enabled) return;
    this.bad = [];
    this.good = false;
    const r = this.order.indexOf(i);
    this.move(() => {
      if (r >= 0) this.order.splice(r, 1);
      else this.order.push(i);
    });
    if (r < 0) {
      const free = this.free();
      this.focus = free.find((k) => k > i) ?? free[0] ?? -1;
    } else this.focus = i;
    this.render();
  }

  private stepFocus(d: number): void {
    const free = this.free();
    if (!free.length) return;
    const j = free.indexOf(this.focus);
    this.focus = free[j < 0 ? 0 : (j + d + free.length) % free.length];
    this.render();
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        this.stepFocus(-1);
        return true;
      case 'ArrowRight':
      case 'KeyD':
        this.stepFocus(1);
        return true;
      case 'Space':
      case 'ArrowDown':
      case 'KeyS':
        if (this.free().includes(this.focus)) {
          audio.click();
          this.tap(this.focus);
        }
        return true;
      case 'Backspace':
      case 'Delete':
      case 'ArrowUp':
      case 'KeyW':
        if (this.order.length) {
          audio.click();
          this.tap(this.order[this.order.length - 1]);
        }
        return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.render();
  }

  private sorted(): number[] {
    return this.cards.map((_, i) => i).sort((a, b) => this.t.balances[a] - this.t.balances[b]);
  }

  async evaluate(): Promise<EvalResult> {
    this.m.hide();
    if (this.order.length < this.cards.length)
      return { kind: 'incomplete', msg: loc('Bring erst alle Gäste in eine Reihe.', 'First put all the guests in a row.') };
    const vals = this.order.map((i) => this.t.balances[i]);
    if (isSortedAsc(vals)) {
      this.good = true;
      this.render();
      return { kind: 'ok', explain: { text: this.explain() } };
    }
    const d = firstDisorder(vals);
    this.bad = [this.order[d], this.order[d + 1]];
    this.render();
    for (const i of this.bad) flash(this.cards[i], 'shake');
    return {
      kind: 'wrong',
      msg: poorMistake(vals) ?? loc('Schau dir die roten Karten an: Wer von beiden ist ärmer?', 'Look at the red cards: which of the two is poorer?'),
    };
  }

  private explain(): Loc {
    const s = this.sorted();
    const chain = s.map((i) => fmt(this.t.balances[i])).join(' < ');
    const mb = this.t.balances[this.t.guests.indexOf(0)];
    return loc(
      `${chain}\nGanz vorne: ${GUESTS[0].de} mit ${-mb} Gold Schulden – der ärmste Gast im ganzen Hafen!`,
      `${chain}\nRight at the front: ${GUESTS[0].en} with ${-mb} gold of debt – the poorest guest in the whole harbour!`,
    );
  }

  private idea(): HintContent {
    this.m.hide();
    const [a, b] = this.sorted().map((i) => this.t.balances[i]);
    return {
      text: loc(
        `Schulden sind ärmer als Guthaben. Und wer *mehr* Schulden hat, ist *ärmer*: ${fmt(a)} < ${fmt(b)}.\nAuf dem Zahlenstrahl steht der Ärmere immer *weiter links*.`,
        `Debt is poorer than credit. And *more* debt is *poorer*: ${fmt(a)} < ${fmt(b)}.\nOn the number line the poorer one is always *further left*.`,
      ),
    };
  }

  private tip(): HintContent {
    this.m.hide();
    const { balances: vals, guests } = this.t;
    const marks = vals.map((v, i) => ({ v, color: GUEST_COLORS[guests[i]], label: tr(INITIALS[guests[i]]) }));
    return {
      text: loc('Hier stehen alle Kontostände auf dem Zahlenstrahl. Lies von links nach rechts!', 'Here are all the balances on the number line. Read from left to right!'),
      svg: numberLineSvg(Math.min(...vals) - 1, Math.max(...vals) + 1, marks),
    };
  }

  async solve(): Promise<HintContent> {
    this.m.hide();
    this.bad = [];
    if (this.order.length) {
      this.move(() => (this.order = []));
      await wait(0.5);
    }
    for (const i of this.sorted()) {
      this.move(() => this.order.push(i));
      audio.click();
      await wait(0.4);
    }
    this.good = true;
    this.render();
    return { text: this.explain() };
  }

  async intro(): Promise<void> {
    const { m } = this;
    await m.say(
      'penny',
      loc(
        'Und jetzt die große Frage: Wer ist der *ärmste* Gast im ganzen Hafen? Hier sind die Konten von fünf Gästen.',
        'And now the big question: who is the *poorest* guest in the whole harbour? Here are the accounts of five guests.',
      ),
    );
    await m.say('pi', loc('Kraah! Ich ahne da was …', 'Squawk! I have a hunch …'));
    m.show(
      'penny',
      loc(
        'Ordne sie vom ärmsten zum reichsten: Tipp einen Gast an, dann kommt er auf den nächsten freien Platz. Nochmal antippen schickt ihn zurück.',
        'Order them from the poorest to the richest: tap a guest to put them in the next free place. Tap again to send them back.',
      ),
    );
  }
}
