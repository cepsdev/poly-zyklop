import { joinLoc, loc, type Loc } from '../loc';
import { tr } from '../i18n';
import type { Rng } from '../math/rng';
import { evalOp, fmt, fmtExpr, fmtTerm, type Op } from '../math/integers';
import { opMistake } from '../math/terms';
import {
  RIDDLE_ROUNDS,
  backMistake,
  backValues,
  chainValues,
  chainWords,
  genRiddle,
  inverseOptions,
  inverseText,
  lhs,
  nextDirection,
  oneEquation,
  oneWords,
  probeText,
  solveOne,
  stepText,
  tryTerm,
  tryVerdict,
  undo,
  type Chain,
  type Form,
  type OneStep,
  type RiddleKind,
  type Verdict,
} from '../math/riddles';
import { wait } from '../engine/tween';
import { button, el, nbspMath, numHtml, termHtml, type Text } from '../ui/dom';
import { revealInPanel, type HintContent, type PuzzleCtx, type PuzzleResult } from './common';
import { Cards, stepTip } from './fencePuzzle';
import { Mentors } from './mentors';
import { NumEntry } from './numEntry';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask, type TaskApi } from './panelPuzzle';

export interface RiddlesOpts {
  rng: Rng;
  startRound?: number;
  /** Stop before this round: during the chase Ip asks one riddle per perch. */
  endRound?: number;
  onProgress?: (nextRound: number) => void;
}

/**
 * Ip's backwards riddles: Ip thinks of a number x. Find it by systematic trying (a try table), then with the inverse
 * task and the check (twice – the second time x is subtracted: the trap), then work two-step riddles backwards.
 */
export async function runRiddlesPuzzle(ctx: PuzzleCtx, opts: RiddlesOpts): Promise<PuzzleResult> {
  const { rng } = opts;
  const m = new Mentors(ctx, 'ip');
  const make = (kind: RiddleKind): PanelTask => {
    const r = genRiddle(rng, kind);
    if (r.kind === 'chain') return new ChainRound(m, r, kind === 'chain2');
    return kind === 'tryPlus' ? new TryRound(m, r) : new InverseRound(m, r, rng);
  };
  const rounds: PanelRound[] = RIDDLE_ROUNDS.map((kind) => ({ make: () => make(kind) }));
  return runPanelPuzzle(ctx, {
    title: loc('Ips Rückwärts-Rätsel', 'Ip’s Backwards Riddles'),
    width: 1000,
    className: 'fence-panel riddle-panel',
    rounds,
    startRound: opts.startRound,
    endRound: opts.endRound,
    onProgress: opts.onProgress,
  });
}

// ---------- shared pieces ----------

type Mark = 'wrong' | 'right' | null;

/** Restarts a one-shot CSS animation class. */
function flash(e: HTMLElement, cls: string): void {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}

/** Coloured numbers; the unknown x in italics. */
const mathHtml = (s: string): string => termHtml(nbspMath(s)).replace(/\bx\b/g, '<i class="rd-x">x</i>');

/** A typed number in a field ("?" while empty). */
function entryHtml(num: NumEntry, k: number): string {
  const v = num.value(k);
  if (v !== null) return numHtml(v);
  return num.entry[k] === '−' ? '<span class="num neg">−</span>' : '<span class="fc-q">?</span>';
}

/** "x + 7" – the left side of Ip's equation. */
const lhsText = (r: OneStep): string => oneEquation(r).split(' = ')[0];

/** The inverse task as a calculation p op q (x = p op q). */
function inverseParts(r: OneStep): [number, Op, number] {
  return r.form === 'plus' ? [r.b, '-', r.a] : r.form === 'minus' ? [r.b, '+', r.a] : [r.a, '-', r.b];
}

/** The check: the left side with x put in. */
function probeParts(r: OneStep, x: number): [number, Op, number] {
  return r.form === 'plus' ? [x, '+', r.a] : r.form === 'minus' ? [x, '-', r.a] : [r.a, '-', x];
}

/** "(−3) − 7": the inverse task without "x =". */
const invTerm = (r: OneStep): string => inverseText(r).slice(4);

/** The rule behind one calculation p op q (the first hint; the second one is `stepTip`). */
function opIdea(op: Op, q: number): Loc {
  if (op === '-')
    return q < 0
      ? loc('Eine *negative* Zahl subtrahieren heißt: ihre *Gegenzahl* addieren.', 'Subtracting a *negative* number means adding its *opposite*.')
      : loc('Subtrahieren heißt: die *Gegenzahl* addieren. Auf dem Zahlenstrahl geht es nach *links*.', 'Subtracting means adding the *opposite*. On the number line you go to the *left*.');
  return q < 0
    ? loc('Eine *negative* Zahl addieren heißt: auf dem Zahlenstrahl nach *links* gehen.', 'Adding a *negative* number means going to the *left* on the number line.')
    : loc('Eine *positive* Zahl addieren heißt: auf dem Zahlenstrahl nach *rechts* gehen.', 'Adding a *positive* number means going to the *right* on the number line.');
}

/** "1 − (−6) = 1 + 6 = 7": a calculation with its intermediate step (subtracting = adding the opposite). */
function worked(p: number, op: Op, q: number): string {
  const v = fmt(evalOp(p, op, q));
  return op === '-' ? `${fmtExpr(p, op, q)} = ${fmtExpr(p, '+', -q)} = ${v}` : `${fmtExpr(p, op, q)} = ${v}`;
}

/** "Rechne nochmal: (−3) − 7 = ?" */
function calcAgain(term: string): Loc {
  return loc(`Rechne nochmal: ${term} = ?`, `Work it out again: ${term} = ?`);
}

const VERDICT: Record<Verdict, Loc> = {
  big: loc('zu groß', 'too big'),
  small: loc('zu klein', 'too small'),
  right: loc('✓ richtig', '✓ right'),
};

/** Small examples of the inverse task in Ip's rules, one per form of equation. */
const INVERSE_EXAMPLES: Record<Form, string> = {
  plus: 'x + 3 = 5 → x = 5 − 3',
  minus: 'x − 3 = 5 → x = 5 + 3',
  from: '8 − x = 5 → x = 8 − 5',
};

interface Rules {
  el: HTMLElement;
  /** The inverse task examples (to light one up in a hint). */
  examples: Partial<Record<Form, HTMLElement>>;
}

/** Ip's riddle rules: the method of the current riddle, always in view (like Espadon's fencing book). */
function rulesCard(kind: RiddleKind): Rules {
  const box = el('div', 'fc-book rd-rules');
  const examples: Partial<Record<Form, HTMLElement>> = {};
  const line = (t: Loc, cls = 'fc-book-line') => box.append(el('div', cls, t, true));
  box.append(el('div', 'fc-book-head', loc('Ips Rätselregeln', 'Ip’s Riddle Rules')));
  switch (kind) {
    case 'tryPlus':
      line(loc('*Probieren:* Setze eine Zahl für x ein und rechne.', '*Trying:* put in a number for x and work it out.'));
      line(loc('Zu groß? Dann x *kleiner* machen.', 'Too big? Then make x *smaller*.'));
      line(loc('Zu klein? Dann x *größer* machen.', 'Too small? Then make x *bigger*.'));
      line(loc('Kommt Ips Ergebnis heraus, hast du x gefunden!', 'If you get Ip’s result, you have found x!'), 'fc-book-rule');
      break;
    case 'invMinus':
    case 'invFrom':
      line(loc('*Umkehraufgabe:* vom Ergebnis zurückrechnen.', '*Inverse task:* work back from the result.'));
      for (const f of ['plus', 'minus', 'from'] as const) {
        const e = el('div', 'rd-example');
        e.innerHTML = mathHtml(INVERSE_EXAMPLES[f]);
        examples[f] = e;
        box.append(e);
      }
      line(loc('*Probe:* x einsetzen – kommt Ips Ergebnis heraus?', '*Check:* put x in – do you get Ip’s result?'), 'fc-book-rule');
      break;
    case 'chain':
    case 'chain2':
      line(loc('*Rückwärts rechnen:* beim Ergebnis anfangen.', '*Working backwards:* start at the result.'));
      line(loc('Jeden Schritt umkehren – den *letzten zuerst*.', 'Reverse every step – the *last one first*.'));
      line(loc('Aus + 4 wird − 4, aus − (−6) wird + (−6).', '+ 4 becomes − 4, − (−6) becomes + (−6).'));
      line(loc('*Probe:* vorwärts rechnen – kommt Ips Ergebnis heraus?', '*Check:* work forwards – do you get Ip’s result?'), 'fc-book-rule');
  }
  return { el: box, examples };
}

/**
 * One of Ip's riddles: his words and the player's work on the left; Ip's riddle rules, the speech bubbles and
 * Pi's hints on the right (below on narrow screens).
 */
abstract class RiddleRound implements PanelTask {
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.tip()];
  readonly hintSlot = el('div', 'fc-hint');
  protected readonly main = el('div', 'fc-main');
  protected readonly rules: Rules;
  protected enabled = true;
  protected api: TaskApi | null = null;

  constructor(
    protected readonly m: Mentors,
    readonly task: Text,
    kind: RiddleKind,
  ) {
    this.rules = rulesCard(kind);
  }

  protected abstract build(): void;
  protected abstract render(): void;
  protected abstract idea(): HintContent;
  protected abstract tip(): HintContent;
  abstract evaluate(): EvalResult | Promise<EvalResult>;
  abstract solve(): HintContent | Promise<HintContent>;

  mount(content: HTMLElement, api: TaskApi): void {
    this.api = api;
    this.m.hide();
    const layout = el('div', 'fc-layout');
    const side = el('div', 'fc-side');
    side.append(this.rules.el, ...this.m.els, this.hintSlot);
    layout.append(this.main, side);
    content.append(layout);
    this.build();
    this.render();
  }

  /** Ip's words; for one-step riddles also the equation. */
  protected riddle(words: Loc, eq?: string): void {
    this.main.append(el('div', 'fc-quote', words, true));
    if (!eq) return;
    const e = el('div', 'rd-eq');
    e.innerHTML = mathHtml(eq);
    this.main.append(e);
  }

  protected head(t: Loc, hidden = false): HTMLElement {
    return el('div', 'fc-step' + (hidden ? ' hidden' : ''), t, true);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.render();
  }
}

// ---------- round 1: trying ----------

interface Try {
  x: number;
  v: Verdict;
}

const IP_TOO: Record<'big' | 'small', Loc> = {
  big: loc('Zu groß das ist! Hehe.', 'Too big, that is! Hehe.'),
  small: loc('Zu klein das ist! Hehe.', 'Too small, that is! Hehe.'),
};

/** x + a = b: the player tries numbers for x, the try table works them out and says "too big" or "too small". */
class TryRound extends RiddleRound {
  readonly checkLabel = loc('Probieren', 'Try');
  private readonly tries: Try[] = [];
  private readonly rows = el('tbody');
  private readonly inputRow = el('tr', 'rd-input');
  private readonly preview = el('td', 'rd-tt');
  private readonly num = new NumEntry(1, () => {
    this.mark = null;
    this.render();
  });
  private readonly field = button(null, () => this.selectField(), 'fc-field');
  private mark: Mark = null;
  private solved = false;
  private gapShown = false;

  constructor(
    m: Mentors,
    private readonly r: OneStep,
  ) {
    super(m, loc('Ip denkt sich eine Zahl x. Finde sie durch *Probieren*!', 'Ip is thinking of a number x. Find it by *trying*!'), 'tryPlus');
    this.field.setAttribute('aria-label', tr(loc('Zahl für x', 'Number for x')));
  }

  protected build(): void {
    const { r } = this;
    this.riddle(oneWords(r), oneEquation(r));
    const table = el('table', 'rd-table');
    const head = el('tr');
    for (const html of [mathHtml('x'), mathHtml(lhsText(r))]) {
      const th = el('th');
      th.innerHTML = html;
      head.append(th);
    }
    head.append(el('th', '', loc(`Ziel: ${fmt(r.b)}`, `Target: ${fmt(r.b)}`)));
    const thead = el('thead');
    thead.append(head);
    const cell = el('td');
    cell.append(this.field);
    this.inputRow.append(cell, this.preview, el('td'));
    this.rows.append(this.inputRow);
    table.append(thead, this.rows);
    const wrap = el('div', 'rd-table-wrap');
    wrap.append(table);
    const work = el('div', 'fc-work');
    work.append(wrap, this.num.pad);
    this.main.append(work);
    this.num.select(0);
  }

  protected render(): void {
    const live = !this.solved;
    const v = this.num.value(0);
    this.inputRow.classList.toggle('hidden', !live);
    this.preview.innerHTML = v === null ? '<span class="fc-q">…</span>' : mathHtml(`${tryTerm(this.r, v)} = ?`);
    this.num.setEnabled(this.enabled && live);
    const f = this.field;
    f.innerHTML = entryHtml(this.num, 0);
    f.classList.toggle('sel', live && this.num.sel === 0);
    f.classList.toggle('wrong', this.mark === 'wrong');
    f.disabled = !this.enabled || !live;
  }

  private selectField(): void {
    if (!this.enabled || this.solved) return;
    this.num.select(0);
    this.render();
  }

  async intro(): Promise<void> {
    const { m } = this;
    await m.say('ip', loc('Kraah! Ein Rätsel lösen du musst. Ausgedacht eine Zahl ich mir habe!', 'Squawk! A riddle you must solve. Thought of a number, I have!'));
    await m.say(
      'pi',
      loc(
        'Ip denkt rückwärts – und redet auch so. Er hat sich eine Zahl ausgedacht. Wir nennen sie *x*.',
        'Ip thinks backwards – and talks that way too. He has thought of a number. We call it *x*.',
      ),
    );
    await m.say(
      'pi',
      loc(
        'Probier einfach Zahlen für x aus! Ip sagt dir, ob das Ergebnis *zu groß* oder *zu klein* ist.',
        'Just try numbers for x! Ip tells you whether the result is *too big* or *too small*.',
      ),
    );
    m.show('ip', loc('Eine Zahl für x eintippen du musst!', 'A number for x, type in you must!'));
  }

  /** A row of the try table. */
  private addRow(x: number, v: Verdict): void {
    const row = el('tr', 'rd-try');
    const cx = el('td', 'rd-tx');
    cx.innerHTML = numHtml(x);
    const ct = el('td', 'rd-tt');
    ct.innerHTML = mathHtml(probeText(this.r, x));
    const cv = el('td');
    cv.append(el('span', `rd-verdict ${v}`, VERDICT[v]));
    row.append(cx, ct, cv);
    this.rows.insertBefore(row, this.inputRow);
    flash(row, 'pop');
  }

  /** An earlier try that already rules x out (x must lie between the tries that were too big and too small). */
  private ruledOut(x: number): Try | null {
    for (const t of this.tries) {
      const d = nextDirection(this.r, t.x);
      if ((d > 0 && x < t.x) || (d < 0 && x > t.x)) return t;
    }
    return null;
  }

  /** "With x = 0 you get 7 – that is 10 too big. So make x 10 smaller." */
  private gapTip(t: Try): Loc {
    const v = lhs(this.r, t.x);
    const gap = Math.abs(v - this.r.b);
    const up = nextDirection(this.r, t.x) > 0;
    return loc(
      `Bei x = ${fmt(t.x)} kommt ${fmt(v)} heraus – das ist um ${gap} ${VERDICT[t.v].de}. Mach x also um ${gap} ${up ? 'größer' : 'kleiner'}!`,
      `With x = ${fmt(t.x)} you get ${fmt(v)} – that is ${gap} ${VERDICT[t.v].en}. So make x ${gap} ${up ? 'bigger' : 'smaller'}!`,
    );
  }

  private get lastMiss(): Try | null {
    for (let i = this.tries.length - 1; i >= 0; i--) if (this.tries[i].v !== 'right') return this.tries[i];
    return null;
  }

  /** The answer – and the shortcut of the next riddle: the inverse task. */
  private explain(): Loc {
    const { r } = this;
    const x = solveOne(r);
    return loc(
      `Ips Zahl ist x = ${fmt(x)}, denn ${probeText(r, x)}.\nSchneller geht es mit der *Umkehraufgabe*: Ip hat ${fmt(r.a)} addiert – also ziehst du ${fmt(r.a)} wieder ab: ${inverseText(r)} = ${fmt(x)}.`,
      `Ip’s number is x = ${fmt(x)}, because ${probeText(r, x)}.\nIt is quicker with the *inverse task*: Ip added ${fmt(r.a)} – so you take ${fmt(r.a)} away again: ${inverseText(r)} = ${fmt(x)}.`,
    );
  }

  evaluate(): EvalResult {
    const { r } = this;
    this.m.hide();
    const x = this.num.value(0);
    if (x === null) return { kind: 'incomplete', msg: loc('Tippe eine Zahl für x ein.', 'Type in a number for x.') };
    this.num.entry[0] = '';
    this.num.select(0);
    const again = this.tries.find((t) => t.x === x);
    if (again) {
      this.render();
      return {
        kind: 'incomplete',
        msg: loc(`x = ${fmt(x)} hast du schon probiert: ${VERDICT[again.v].de}.`, `You have already tried x = ${fmt(x)}: ${VERDICT[again.v].en}.`),
      };
    }
    const out = this.ruledOut(x);
    const v = tryVerdict(r, x);
    this.tries.push({ x, v });
    this.addRow(x, v);
    if (v === 'right') {
      this.solved = true;
      this.render();
      return { kind: 'ok', explain: { text: this.explain() } };
    }
    this.render();
    if (out) {
      const up = nextDirection(r, out.x) > 0;
      return {
        kind: 'wrong',
        msg: loc(
          `Bei x = ${fmt(out.x)} war das Ergebnis schon ${VERDICT[out.v].de}. x muss also ${up ? 'größer' : 'kleiner'} als ${fmt(out.x)} sein!`,
          `With x = ${fmt(out.x)} the result was already ${VERDICT[out.v].en}. So x must be ${up ? 'bigger' : 'smaller'} than ${fmt(out.x)}!`,
        ),
      };
    }
    const misses = this.tries.length;
    if (misses >= 3 && !this.gapShown) {
      this.gapShown = true;
      this.api?.hideHint();
      this.m.show('pi', joinLoc([loc('Kraah! Ein Trick:', 'Squawk! A trick:'), this.gapTip({ x, v })]));
    } else this.m.show('ip', IP_TOO[v]);
    const up = nextDirection(r, x) > 0;
    return {
      kind: 'incomplete',
      msg: loc(
        `${probeText(r, x)} ist ${VERDICT[v].de}. Probier ein ${up ? 'größeres' : 'kleineres'} x!`,
        `${probeText(r, x)} is ${VERDICT[v].en}. Try a ${up ? 'bigger' : 'smaller'} x!`,
      ),
    };
  }

  protected idea(): HintContent {
    this.m.hide();
    return {
      text: loc(
        `Setze eine Zahl für x ein und rechne ${lhsText(this.r)} aus. Ist das Ergebnis *zu groß*, probier ein *kleineres* x – ist es *zu klein*, ein *größeres*. So kreist du x ein.`,
        `Put in a number for x and work out ${lhsText(this.r)}. If the result is *too big*, try a *smaller* x – if it is *too small*, a *bigger* one. That way you close in on x.`,
      ),
    };
  }

  protected tip(): HintContent {
    this.m.hide();
    const t = this.lastMiss;
    if (t) return { text: this.gapTip(t) };
    return {
      text: loc(`Fang zum Beispiel mit x = 0 an: ${probeText(this.r, 0)}. Ist das zu groß oder zu klein?`, `Start with x = 0, for example: ${probeText(this.r, 0)}. Is that too big or too small?`),
    };
  }

  solve(): HintContent {
    this.m.hide();
    const x = solveOne(this.r);
    this.tries.push({ x, v: 'right' });
    this.addRow(x, 'right');
    this.solved = true;
    this.render();
    return { text: this.explain() };
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled || this.solved) return false;
    if (this.num.sel < 0) this.num.select(0);
    return this.num.key(e);
  }
}

// ---------- rounds 2 and 3: the inverse task and the check ----------

/** Why a card is not the inverse task; `orig` is its index in `inverseOptions` (0 is the right one). */
function optionMistake(r: OneStep, orig: number): Loc {
  const A = fmt(r.a);
  const B = fmt(r.b);
  const order = loc(
    `Die Reihenfolge stimmt nicht: Fang beim *Ergebnis* ${B} an und mach Ips Rechnung rückgängig.`,
    `The order is wrong: start at the *result* ${B} and undo Ip’s calculation.`,
  );
  switch (r.form) {
    case 'plus':
      return orig === 1 ? loc(`Ip hat ${A} *addiert*. Das machst du rückgängig, indem du ${A} wieder *subtrahierst*.`, `Ip *added* ${A}. You undo that by *subtracting* ${A} again.`) : order;
    case 'minus':
      return orig === 1 ? loc(`Ip hat ${A} *subtrahiert*. Das machst du rückgängig, indem du ${A} wieder *addierst*.`, `Ip *subtracted* ${A}. You undo that by *adding* ${A} again.`) : order;
    case 'from':
      return orig === 1
        ? loc(
            `Vorsicht, Falle! Hier wird x von ${A} *abgezogen* – nicht ${A} von x. Denk an 8 − x = 5: Da ist x = 8 − 5.`,
            `Careful, a trap! Here x is *subtracted* from ${A} – not ${A} from x. Think of 8 − x = 5: there x = 8 − 5.`,
          )
        : loc(
            `Von ${A} wird x abgezogen, und es bleibt ${B}. x ist also der *Unterschied* von ${A} und ${B}. Denk an 8 − x = 5: Da ist x = 8 − 5.`,
            `x is taken away from ${A}, and ${B} is left. So x is the *difference* between ${A} and ${B}. Think of 8 − x = 5: there x = 8 − 5.`,
          );
  }
}

/** x − a = b and a − x = b: pick the inverse task, work it out, then the check. */
class InverseRound extends RiddleRound {
  private step: 'pick' | 'x' | 'probe' = 'pick';
  /** Shuffled card order: indices into `inverseOptions`. */
  private readonly order: number[];
  private readonly cards: Cards;
  private readonly head1: HTMLElement;
  private readonly calc = el('div', 'fc-work hidden');
  private readonly head3: HTMLElement;
  private readonly probeLine = el('div', 'fc-eq hidden');
  private readonly probeTerm = el('span', 'fc-x');
  private readonly num = new NumEntry(2, (k) => {
    this.fields[k].mark = null;
    this.render();
  });
  private readonly fields: { el: HTMLButtonElement; mark: Mark }[] = [];

  constructor(
    m: Mentors,
    private readonly r: OneStep,
    rng: Rng,
  ) {
    super(
      m,
      loc('Ip hat ein neues Rätsel. Löse es mit der *Umkehraufgabe* – und mach die *Probe*!', 'Ip has a new riddle. Solve it with the *inverse task* – and do the *check*!'),
      r.form === 'from' ? 'invFrom' : 'invMinus',
    );
    const opts = inverseOptions(r);
    this.order = rng.shuffle(opts.map((_, i) => i));
    this.cards = new Cards(
      'rd-opts',
      'btn ghost fc-opt',
      opts.length,
      (b, i) => (b.innerHTML = mathHtml(opts[this.order[i]])),
      () => {
        this.m.hide();
        this.render();
      },
    );
    this.head1 = this.head(loc('*1.* Welche *Umkehraufgabe* passt zu Ips Gleichung?', '*1.* Which *inverse task* fits Ip’s equation?'));
    this.head3 = this.head(loc('*3.* Mach die *Probe*: Setze x in Ips Gleichung ein.', '*3.* Do the *check*: put x into Ip’s equation.'), true);
    const labels = [loc('Wert von x', 'Value of x'), loc('Ergebnis der Probe', 'Result of the check')];
    for (const label of labels) {
      const k = this.fields.length;
      const b = button(null, () => this.select(k), 'fc-field');
      b.setAttribute('aria-label', tr(label));
      this.fields.push({ el: b, mark: null });
    }
  }

  private get right(): number {
    return this.order.indexOf(0);
  }

  /** The calculation of the current step: the inverse task, then the check. */
  private get calcParts(): [number, Op, number] {
    return this.step === 'x' ? inverseParts(this.r) : probeParts(this.r, solveOne(this.r));
  }

  protected build(): void {
    const { r } = this;
    this.riddle(oneWords(r), oneEquation(r));
    this.main.append(this.head1, this.cards.el);
    const lines = el('div', 'rd-lines');
    const xLine = el('div', 'fc-eq');
    const xTerm = el('span', 'fc-x');
    xTerm.innerHTML = mathHtml(inverseText(r));
    xLine.append(xTerm, el('span', '', '='), this.fields[0].el);
    this.probeLine.append(this.probeTerm, el('span', '', '='), this.fields[1].el);
    lines.append(this.head(loc('*2.* Rechne die Umkehraufgabe aus.', '*2.* Work out the inverse task.')), xLine, this.head3, this.probeLine);
    this.calc.append(lines, this.num.pad);
    this.main.append(this.calc);
  }

  protected render(): void {
    this.cards.render(this.enabled && this.step === 'pick');
    const typing = this.step !== 'pick';
    const k = this.step === 'probe' ? 1 : 0;
    this.num.setEnabled(this.enabled && typing && this.fields[k].mark !== 'right');
    this.fields.forEach((f, i) => {
      const right = f.mark === 'right';
      f.el.innerHTML = entryHtml(this.num, i);
      f.el.classList.toggle('sel', !right && typing && this.num.sel === i);
      f.el.classList.toggle('wrong', f.mark === 'wrong');
      f.el.classList.toggle('right', right);
      f.el.disabled = right || !this.enabled || i !== k;
    });
  }

  private select(k: number): void {
    if (!this.enabled || this.step === 'pick' || this.fields[k].mark === 'right') return;
    this.num.select(k);
    this.render();
  }

  async intro(): Promise<void> {
    const { m } = this;
    if (this.r.form === 'from') {
      await m.say('ip', loc('Hehe! Jetzt kommt meine Falle.', 'Hehe! Now comes my trap.'));
      await m.say('pi', loc('Kraah! Pass auf, wo das *x* steht: Diesmal wird x *abgezogen*!', 'Squawk! Watch where the *x* stands: this time x is *subtracted*!'));
    } else {
      await m.say('ip', loc('Ein neues Rätsel! Probieren diesmal du nicht sollst.', 'A new riddle! Try this time, you shall not.'));
      await m.say(
        'pi',
        loc(
          'Er meint: Rechne x gleich aus – mit der *Umkehraufgabe*. Du rechnest vom Ergebnis zurück: Was Ip *subtrahiert* hat, *addierst* du wieder.',
          'He means: work x out straight away – with the *inverse task*. You work back from the result: what Ip *subtracted*, you *add* back.',
        ),
      );
      await m.say(
        'pi',
        loc('Und danach die *Probe*: x einsetzen und schauen, ob Ips Ergebnis herauskommt.', 'And then the *check*: put x in and see whether you get Ip’s result.'),
      );
    }
    m.show('ip', loc('Passt welche Umkehraufgabe, hm?', 'Fits which inverse task, hm?'));
  }

  private mark(k: number, mark: 'wrong' | 'right'): void {
    this.fields[k].mark = mark;
    flash(this.fields[k].el, mark === 'wrong' ? 'shake' : 'pop');
  }

  /** Step 1 done: the cards make way for the calculation. */
  private toCalc(): void {
    this.step = 'x';
    this.head1.classList.add('hidden');
    this.cards.el.classList.add('hidden');
    this.calc.classList.remove('hidden');
    this.num.select(0);
    this.render();
    requestAnimationFrame(() => revealInPanel(this.calc));
  }

  /** Step 2 done: x goes into Ip's equation. */
  private toProbe(x: number): void {
    this.step = 'probe';
    this.probeTerm.innerHTML = mathHtml(tryTerm(this.r, x));
    this.head3.classList.remove('hidden');
    this.probeLine.classList.remove('hidden');
    this.num.select(1);
    this.render();
    requestAnimationFrame(() => revealInPanel(this.probeLine));
  }

  private get doneText(): Loc {
    const { r } = this;
    const x = solveOne(r);
    return loc(
      `${inverseText(r)} = ${fmt(x)}\nProbe: ${probeText(r, x)} ✓ – genau Ips Ergebnis. Ips Zahl ist x = ${fmt(x)}.`,
      `${inverseText(r)} = ${fmt(x)}\nCheck: ${probeText(r, x)} ✓ – exactly Ip’s result. Ip’s number is x = ${fmt(x)}.`,
    );
  }

  evaluate(): EvalResult {
    const { r } = this;
    this.m.hide();
    if (this.step === 'pick') {
      const i = this.cards.picked;
      if (i < 0) return { kind: 'incomplete', msg: loc('Wähle eine der Umkehraufgaben.', 'Choose one of the inverse tasks.') };
      const b = this.cards.btns[i];
      if (i !== this.right) {
        this.cards.strike(i);
        this.render();
        flash(b, 'shake');
        return { kind: 'wrong', msg: optionMistake(r, this.order[i]) };
      }
      this.cards.done = true;
      flash(b, 'pop');
      this.toCalc();
      return { kind: 'progress', step: true, msg: loc('Richtig – das ist die Umkehraufgabe!', 'Right – that is the inverse task!') };
    }
    const x = solveOne(r);
    if (this.step === 'x') {
      const v = this.num.value(0);
      if (v === null) return { kind: 'incomplete', msg: loc('Rechne die Umkehraufgabe aus und tippe x ein.', 'Work out the inverse task and type in x.') };
      if (v !== x) {
        this.mark(0, 'wrong');
        this.num.select(0);
        this.render();
        const [p, op, q] = inverseParts(r);
        return { kind: 'wrong', msg: opMistake(p, op, q, v) ?? calcAgain(invTerm(r)) };
      }
      this.mark(0, 'right');
      this.toProbe(x);
      return { kind: 'progress', step: true, msg: loc(`x = ${fmt(x)}? Jetzt die Probe!`, `x = ${fmt(x)}? Now the check!`) };
    }
    const v = this.num.value(1);
    if (v === null) return { kind: 'incomplete', msg: loc('Rechne die Probe aus.', 'Work out the check.') };
    if (v !== r.b) {
      this.mark(1, 'wrong');
      this.num.select(1);
      this.render();
      const [p, op, q] = probeParts(r, x);
      return { kind: 'wrong', msg: opMistake(p, op, q, v) ?? calcAgain(tryTerm(r, x)) };
    }
    this.mark(1, 'right');
    this.num.sel = -1;
    this.render();
    return { kind: 'ok', explain: { text: this.doneText } };
  }

  protected idea(): HintContent {
    this.m.hide();
    const { r } = this;
    if (this.step === 'pick')
      return {
        text:
          r.form === 'from'
            ? loc(
                `Hier steht x *hinten*: Von ${fmt(r.a)} wird x abgezogen, und es bleibt ${fmt(r.b)}. Wie viel muss man von ${fmt(r.a)} wegnehmen, damit ${fmt(r.b)} übrig bleibt?`,
                `Here x stands at the *back*: x is taken away from ${fmt(r.a)}, and ${fmt(r.b)} is left. How much must you take away from ${fmt(r.a)} to leave ${fmt(r.b)}?`,
              )
            : loc(
                'Mach Ips Rechnung *rückgängig* – vom *Ergebnis* aus: Was er *addiert* hat, *subtrahierst* du; was er *subtrahiert* hat, *addierst* du.',
                '*Undo* Ip’s calculation – starting from the *result*: what he *added*, you *subtract*; what he *subtracted*, you *add*.',
              ),
      };
    const [, op, q] = this.calcParts;
    const head =
      this.step === 'x'
        ? loc(`Jetzt nur noch rechnen: ${invTerm(r)} = ?`, `Now just work it out: ${invTerm(r)} = ?`)
        : loc(`Rechne die Probe aus: ${tryTerm(r, solveOne(r))} = ?`, `Work out the check: ${tryTerm(r, solveOne(r))} = ?`);
    return { text: joinLoc([head, opIdea(op, q)], '\n') };
  }

  protected tip(): HintContent {
    this.m.hide();
    const { r } = this;
    if (this.step === 'pick') {
      const ex = this.rules.examples[r.form];
      ex?.classList.add('hl');
      return {
        text: loc(
          `Schau in Ips Rätselregeln: ${INVERSE_EXAMPLES[r.form]}. Mit Ips Zahlen geht es genauso.`,
          `Look at Ip’s riddle rules: ${INVERSE_EXAMPLES[r.form]}. It works just the same with Ip’s numbers.`,
        ),
      };
    }
    return { text: stepTip(...this.calcParts) };
  }

  solve(): HintContent {
    this.m.hide();
    const { r } = this;
    if (this.step === 'pick') {
      this.cards.picked = this.right;
      this.cards.done = true;
      this.render();
      return {
        text: joinLoc([loc(`Die Umkehraufgabe ist ${inverseText(r)}.`, `The inverse task is ${inverseText(r)}.`), optionWhy(r)]),
      };
    }
    const x = solveOne(r);
    this.num.set(0, x);
    this.fields[0].mark = 'right';
    if (this.step === 'probe') {
      this.num.set(1, r.b);
      this.fields[1].mark = 'right';
    }
    this.num.sel = -1;
    this.render();
    const calc = `x = ${worked(...inverseParts(r))}`;
    return { text: this.step === 'x' ? loc(calc, calc) : this.doneText };
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    if (this.step === 'pick') return this.cards.key(e);
    const k = this.step === 'probe' ? 1 : 0;
    if (this.fields[k].mark === 'right') return false;
    if (this.num.sel !== k) this.num.select(k);
    return this.num.key(e);
  }
}

/** Why the inverse task is what it is (the worked solution of step 1). */
function optionWhy(r: OneStep): Loc {
  const A = fmt(r.a);
  switch (r.form) {
    case 'plus':
      return loc(`Ip hat ${A} addiert – rückwärts wird ${A} subtrahiert.`, `Ip added ${A} – backwards, ${A} is subtracted.`);
    case 'minus':
      return loc(`Ip hat ${A} subtrahiert – rückwärts wird ${A} addiert.`, `Ip subtracted ${A} – backwards, ${A} is added.`);
    case 'from':
      return loc(
        `x ist das, was man von ${A} wegnehmen muss, damit ${fmt(r.b)} bleibt – wie bei 8 − x = 5, da ist x = 8 − 5.`,
        `x is what you must take away from ${A} to leave ${fmt(r.b)} – as in 8 − x = 5, where x = 8 − 5.`,
      );
  }
}

// ---------- rounds 4 and 5: two steps, worked backwards ----------

/**
 * Ip's chain x → ? → b on top; underneath the way back from b, filled from right to left. In the second chain the
 * backward arrows are blank until their value is right.
 */
class ChainRound extends RiddleRound {
  /** Values on the way back: [b, middle, x]. */
  private readonly back: number[];
  /** fields[0]: the middle value, fields[1]: x */
  private readonly fields: { el: HTMLButtonElement; mark: Mark }[] = [];
  private readonly num = new NumEntry(2, (k) => {
    this.fields[k].mark = null;
    this.render();
  });
  /** The forward boxes x, middle, b (the check fills them in). */
  private readonly fwd: HTMLElement[] = [];
  /** Labels of the backward arrows, by the step they undo. */
  private readonly backOps: HTMLElement[] = [];
  private readonly start = el('div', 'rd-box start');
  private done = false;

  constructor(
    m: Mentors,
    private readonly c: Chain,
    private readonly blank: boolean,
  ) {
    super(
      m,
      loc('Ein Rätsel mit *zwei* Schritten! Rechne *rückwärts* – vom Ergebnis zurück zu Ips Zahl.', 'A riddle with *two* steps! Work *backwards* – from the result back to Ip’s number.'),
      blank ? 'chain2' : 'chain',
    );
    this.back = backValues(c);
    const labels = [loc('Zahl in der Mitte', 'Number in the middle'), loc('Ips Zahl x', 'Ip’s number x')];
    for (const label of labels) {
      const k = this.fields.length;
      const b = button(null, () => this.select(k), 'fc-field');
      b.setAttribute('aria-label', tr(label));
      this.fields.push({ el: b, mark: null });
    }
  }

  /** The field to fill next (right to left). */
  private get current(): number {
    return this.fields[0].mark === 'right' ? 1 : 0;
  }

  protected build(): void {
    const { c } = this;
    this.riddle(chainWords(c));
    const box = (html: string) => {
      const e = el('div', 'rd-box');
      e.innerHTML = html;
      return e;
    };
    const arrow = (label: string | null, back: boolean) => {
      const a = el('div', 'rd-arrow' + (back ? ' back' : ''));
      const op = el('div', 'rd-op');
      op.innerHTML = label === null ? '<span class="fc-q">?</span>' : mathHtml(label);
      a.append(op, el('div', 'rd-shaft'));
      return { a, op };
    };
    const grid = el('div', 'rd-chain');
    this.fwd.push(box(mathHtml('x')), box('<span class="fc-q">?</span>'), box(numHtml(c.b)));
    grid.append(el('div', 'rd-lbl', loc('Ip rechnet vorwärts:', 'Ip works forwards:')));
    grid.append(this.fwd[0], arrow(stepText(c.steps[0]), false).a, this.fwd[1], arrow(stepText(c.steps[1]), false).a, this.fwd[2]);
    const backs = c.steps.map((s) => arrow(this.blank ? null : stepText(undo(s)), true));
    this.backOps.push(...backs.map((b) => b.op));
    this.start.innerHTML = numHtml(c.b);
    grid.append(el('div', 'rd-lbl', loc('Du rechnest rückwärts:', 'You work backwards:')));
    grid.append(this.fields[1].el, backs[0].a, this.fields[0].el, backs[1].a, this.start);
    const work = el('div', 'rd-chain-work');
    work.append(grid, this.num.pad);
    this.main.append(work);
    this.num.select(0);
  }

  protected render(): void {
    const k = this.current;
    this.num.setEnabled(this.enabled && !this.done);
    this.fields.forEach((f, i) => {
      const right = f.mark === 'right';
      f.el.innerHTML = entryHtml(this.num, i);
      f.el.classList.toggle('sel', !right && !this.done && this.num.sel === i);
      f.el.classList.toggle('wrong', f.mark === 'wrong');
      f.el.classList.toggle('right', right);
      f.el.disabled = right || !this.enabled || i !== k;
    });
  }

  private select(k: number): void {
    if (!this.enabled || this.done || k !== this.current) return;
    this.num.select(k);
    this.render();
  }

  async intro(): Promise<void> {
    const { m } = this;
    if (this.blank) {
      await m.say('ip', loc('Mein letztes Rätsel! Die Pfeile zurück ich dir nicht verrate.', 'My last riddle! The arrows back, I won’t tell you.'));
      await m.say(
        'pi',
        loc('Die finden wir selbst: Aus + wird −, aus − wird + – auch bei negativen Zahlen!', 'We’ll find them ourselves: + becomes −, − becomes + – with negative numbers too!'),
      );
      m.show('ip', loc('Rückwärts rechne – ohne Hilfe diesmal!', 'Backwards, work – without help this time!'));
      return;
    }
    await m.say('ip', loc('Schwerer jetzt es wird! Zwei Schritte ich rechne.', 'Harder now it gets! Two steps, I calculate.'));
    this.start.classList.add('glow');
    await m.say(
      'pi',
      loc(
        'Kraah! Dann rechnen wir *rückwärts*: Fang beim Ergebnis an und mach jeden Schritt rückgängig – den *letzten zuerst*!',
        'Squawk! Then we work *backwards*: start at the result and undo every step – the *last one first*!',
      ),
    );
    this.start.classList.remove('glow');
    m.show('ip', loc('Beim Ergebnis anfangen du musst!', 'At the result, start you must!'));
  }

  /** The backward arrow of step i gets its label (the blank chain shows it once its value is right). */
  private reveal(i: number): void {
    const op = this.backOps[i];
    if (!op.querySelector('.fc-q')) return;
    op.innerHTML = mathHtml(stepText(undo(this.c.steps[i])));
    flash(op, 'pop');
  }

  /** The check: Ip's chain forwards with the found x lands on his result. */
  private async check(): Promise<void> {
    const vs = chainValues(this.c, this.back[2]);
    // on a phone the forward row may have scrolled away while typing on the keypad below it
    this.fwd[0].parentElement?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    for (let i = 0; i < 2; i++) {
      await wait(0.45);
      this.fwd[i].innerHTML = numHtml(vs[i]);
      flash(this.fwd[i], 'pop');
    }
    await wait(0.45);
    this.fwd[2].classList.add('ok');
    flash(this.fwd[2], 'pop');
  }

  private explain(): Loc {
    const { c, back } = this;
    const vs = chainValues(c, back[2]);
    const calc = (a: number, s: (typeof c.steps)[number], v: number) => `${fmtTerm(a)} ${stepText(s)} = ${fmt(v)}`;
    const bw = [calc(back[0], undo(c.steps[1]), back[1]), calc(back[1], undo(c.steps[0]), back[2])];
    const fw = [calc(vs[0], c.steps[0], vs[1]), calc(vs[1], c.steps[1], vs[2])];
    return loc(
      `Rückwärts: ${bw.join(' und ')}\nProbe vorwärts: ${fw.join(' und ')} ✓\nIps Zahl ist x = ${fmt(back[2])}.`,
      `Backwards: ${bw.join(' and ')}\nCheck forwards: ${fw.join(' and ')} ✓\nIp’s number is x = ${fmt(back[2])}.`,
    );
  }

  async evaluate(): Promise<EvalResult> {
    const { c } = this;
    this.m.hide();
    const k = this.current;
    const v = this.num.value(k);
    if (v === null) {
      this.num.select(k);
      this.render();
      return { kind: 'incomplete', msg: loc('Tippe den Wert ins markierte Kästchen.', 'Type the value into the marked box.') };
    }
    const s = c.steps[1 - k];
    const prev = this.back[k];
    if (v !== this.back[k + 1]) {
      this.fields[k].mark = 'wrong';
      flash(this.fields[k].el, 'shake');
      this.num.select(k);
      this.render();
      return { kind: 'wrong', msg: backMistake(prev, s, v) ?? calcAgain(`${fmtTerm(prev)} ${stepText(undo(s))}`) };
    }
    this.fields[k].mark = 'right';
    flash(this.fields[k].el, 'pop');
    this.reveal(1 - k);
    if (k === 0) {
      this.num.select(1);
      this.render();
      return { kind: 'progress', step: true, msg: loc('Richtig! Und noch ein Schritt zurück.', 'Right! And one more step back.') };
    }
    this.done = true;
    this.num.sel = -1;
    this.render();
    await this.check();
    return { kind: 'ok', explain: { text: this.explain() } };
  }

  protected idea(): HintContent {
    this.m.hide();
    const b = fmt(this.c.b);
    if (this.current === 1)
      return {
        text: loc(
          'Jetzt den *ersten* Schritt von Ip rückgängig machen – mit der Zahl, die du gerade gefunden hast. Aus + wird −, aus − wird +.',
          'Now undo Ip’s *first* step – starting from the number you have just found. + becomes −, − becomes +.',
        ),
      };
    return {
      text: loc(
        `Fang *hinten* an, beim Ergebnis ${b}. Mach Ips Schritte *rückgängig* – den *letzten zuerst*: Aus + wird −, aus − wird +.`,
        `Start at the *end*, at the result ${b}. *Undo* Ip’s steps – the *last one first*: + becomes −, − becomes +.`,
      ),
    };
  }

  protected tip(): HintContent {
    this.m.hide();
    const k = this.current;
    const s = this.c.steps[1 - k];
    const u = undo(s);
    this.reveal(1 - k);
    return {
      text: joinLoc(
        [loc(`Rückwärts wird aus ${stepText(s)} ${stepText(u)}:`, `Going backwards, ${stepText(s)} becomes ${stepText(u)}:`), stepTip(this.back[k], u.op, u.n)],
        '\n',
      ),
    };
  }

  async solve(): Promise<HintContent> {
    this.m.hide();
    for (const k of [0, 1]) {
      this.num.set(k, this.back[k + 1]);
      this.fields[k].mark = 'right';
      this.reveal(1 - k);
    }
    this.done = true;
    this.num.sel = -1;
    this.render();
    await this.check();
    return { text: this.explain() };
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled || this.done) return false;
    const k = this.current;
    if (this.num.sel !== k) this.num.select(k);
    return this.num.key(e);
  }
}
