import { joinLoc, loc, type Loc } from '../loc';
import { tr } from '../i18n';
import type { Rng } from '../math/rng';
import { MINUS, evalOp, fmt, fmtTerm, opSym, type Op } from '../math/integers';
import {
  FENCE_ROUNDS,
  TERM_KIND,
  fmtPart,
  fmtT,
  genFenceTask,
  isNum,
  nameExplain,
  nameMistake,
  opMistake,
  partNames,
  readingMistake,
  termSteps,
  termValue,
  termWords,
  valueMistake,
  type FenceKind,
  type FenceTask,
  type Style,
  type Term,
  type TermNode,
} from '../math/terms';
import { PRACTICE_KINDS, genExchange, type Exchange } from '../math/duel';
import { ITEM_ICONS } from '../ui/icons';
import { button, el, nbspMath, numHtml, setText, termHtml, type Text } from '../ui/dom';
import { revealInPanel, type HintContent, type PuzzleCtx, type PuzzleResult } from './common';
import { ComebackView } from './comeback';
import { Mentors } from './mentors';
import { NumEntry } from './numEntry';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask, type TaskApi } from './panelPuzzle';

type NameTask = Extract<FenceTask, { kind: 'name' }>;
type TreeTask = Extract<FenceTask, { kind: 'tree' }>;
type ToTermTask = Extract<FenceTask, { kind: 'toTerm' }>;
type ToWordsTask = Extract<FenceTask, { kind: 'toWords' }>;

/** The 3D bout on Espadon's pontoon during the practice bout, while the panel is docked at the bottom of the screen. */
export interface BoutScene {
  /** Espadon calls out his blow. */
  attack(): void;
  /** A right comeback: Espadon lunges, Poly parries. */
  parry(): Promise<void>;
  /** A wrong one: Espadon's bill gets through. */
  touche(): Promise<void>;
  /** The docked panel (the camera looks over it), or null. */
  dock(panel: HTMLElement | null): void;
}

export interface FenceOpts {
  rng: Rng;
  startRound?: number;
  onProgress?: (nextRound: number) => void;
  /** Scenes before/after a round (panel hidden), e.g. "en garde" before the practice bout. */
  before?: (round: number) => Promise<void>;
  after?: (round: number) => Promise<void>;
  scene?: BoutScene;
}

/** The practice bout comes after the four lessons. */
export const BOUT_ROUND = FENCE_ROUNDS.length;

/**
 * Maestro Espadon's fencing school: a blow is a term. Naming blows (sum or difference – what is worked out last),
 * the calculation tree, words → term and term → words, then a practice bout with comebacks.
 */
export async function runFencePuzzle(ctx: PuzzleCtx, opts: FenceOpts): Promise<PuzzleResult> {
  const { rng, before, after } = opts;
  const scene = opts.scene ?? null;
  const m = new Mentors(ctx, 'espadon');
  const lesson = (kind: FenceKind): PanelTask => {
    const t = genFenceTask(rng, kind);
    switch (t.kind) {
      case 'name':
        return new NameRound(m, t);
      case 'tree':
        return new TreeRound(m, t);
      case 'toTerm':
        return new ToTermRound(m, t);
      case 'toWords':
        return new ToWordsRound(m, t);
    }
  };
  // after a lost exchange the new variant of the bout goes on from that exchange
  const bout: BoutState = { at: 0 };
  const rounds: PanelRound[] = [...FENCE_ROUNDS, 'bout' as const].map((kind, r) => ({
    make: (variant) => (kind === 'bout' ? new BoutRound(m, rng, bout, scene, !variant) : lesson(kind)),
    before: before && (() => before(r)),
    after: after && (() => after(r)),
  }));
  return runPanelPuzzle(ctx, {
    title: loc('Fechtschule Espadon', 'Espadon’s Fencing School'),
    width: 1000,
    className: 'fence-panel',
    rounds,
    startRound: opts.startRound,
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

/** Coloured numbers in a calculation. */
const mathHtml = (s: string): string => termHtml(nbspMath(s));
/** "(−3) − (5 + (−8)) = (−3) − (−3) = 0" → "… = (−3) − (−3) = ?" */
const openEnd = (s: string): string => s.replace(/ = [^=]+$/, ' = ?');
/** A part of a blow as it stands in the whole term: negative numbers and compound parts in brackets. */
const partText = (x: Term): string => (isNum(x) ? fmtTerm(x) : `(${fmtPart(x)})`);
/** The bracket of a tree blow (one part is a number, the other a bracket). */
const innerOf = (t: TermNode): TermNode => (isNum(t.r) ? (t.l as TermNode) : t.r);

const KIND_BTN: Record<Op, Loc> = { '+': loc('Summe', 'Sum'), '-': loc('Differenz', 'Difference') };
const LAST_VERB: Record<Op, Loc> = { '+': loc('addiert', 'added'), '-': loc('subtrahiert', 'subtracted') };

/** "Richtig! Zuletzt wird subtrahiert – der Hieb ist eine Differenz." */
function lastStep(t: TermNode, prefix: Loc): Loc {
  const v = LAST_VERB[t.op];
  const k = TERM_KIND[t.op];
  return loc(`${prefix.de} Zuletzt wird *${v.de}* – der Hieb ist eine *${k.de}*.`, `${prefix.en} The last step is *${v.en}* – the blow is a *${k.en}*.`);
}

/** How to work out one step a op b (a hint that leaves the result open). */
export function stepTip(a: number, op: Op, b: number): Loc {
  const term = `${fmtTerm(a)} ${opSym(op)} ${fmtTerm(b)}`;
  if (op === '-')
    return b < 0
      ? loc(
          `${term} = ${fmtTerm(a)} + ${-b} = ?\nEine negative Zahl subtrahieren heißt: ihre *Gegenzahl* addieren.`,
          `${term} = ${fmtTerm(a)} + ${-b} = ?\nSubtracting a negative number means adding its *opposite*.`,
        )
      : loc(`${term} = ${fmtTerm(a)} + ${fmtTerm(-b)} = ?\nSubtrahieren heißt: die *Gegenzahl* addieren.`, `${term} = ${fmtTerm(a)} + ${fmtTerm(-b)} = ?\nSubtracting means adding the *opposite*.`);
  return loc(
    `${term} = ?\nStart bei ${fmt(a)} auf dem Zahlenstrahl, dann ${Math.abs(b)} Schritte nach ${b > 0 ? 'rechts' : 'links'}.`,
    `${term} = ?\nStart at ${fmt(a)} on the number line, then go ${Math.abs(b)} steps to the ${b > 0 ? 'right' : 'left'}.`,
  );
}

/** How the words of a blow are read (for words ↔ term). */
function readingIdea(t: TermNode, style: Style): Loc {
  if (style === 'verb' && t.op === '-')
    return loc(
      '„Subtrahiere A von B“ heißt B − A: Zuerst kommt das, *wovon* abgezogen wird – der *Minuend*.',
      '“Subtract A from B” means B − A: first comes what is subtracted *from* – the *minuend*.',
    );
  if (style === 'verb')
    return loc('„Addiere A zu B“ heißt B + A. Die *letzte* Rechnung wird *zuerst* genannt.', '“Add A to B” means B + A. The *last* operation is named *first*.');
  return loc(
    '„Die Differenz aus A und B“ heißt A − B, „die Summe aus A und B“ heißt A + B. Die *letzte* Rechnung wird *zuerst* genannt.',
    '“The difference of A and B” means A − B, “the sum of A and B” means A + B. The *last* operation is named *first*.',
  );
}

/** "Der Hieb ist eine Differenz: Minuend (−3), Subtrahend (5 + (−8))." */
function partsTip(t: TermNode): Loc {
  const [n1, n2] = partNames(t.op);
  const k = TERM_KIND[t.op];
  return loc(
    `Der Hieb ist eine *${k.de}*: ${n1.de} ${fmtPart(t.l)}, ${n2.de} ${fmtPart(t.r)}.`,
    `The blow is a *${k.en}*: ${n1.en} ${fmtPart(t.l)}, ${n2.en} ${fmtPart(t.r)}.`,
  );
}

/** Espadon's fencing book: the technical terms, always in view next to the lessons. */
function fenceBook(): HTMLElement {
  const b = el('div', 'fc-book');
  b.append(
    el('div', 'fc-book-head', loc('Espadons Fechtbuch', 'Espadon’s Fencing Book')),
    el('div', 'fc-book-line', loc('*Summe* = 1. Summand + 2. Summand', '*Sum* = 1st addend + 2nd addend'), true),
    el('div', 'fc-book-line', loc('*Differenz* = Minuend − Subtrahend', '*Difference* = minuend − subtrahend'), true),
    el('div', 'fc-book-rule', loc('Was *zuletzt* gerechnet wird, gibt dem Hieb den Namen.', 'What is worked out *last* gives the blow its name.'), true),
  );
  return b;
}

/** A blow in its two parts with the operation between them; the parts' names go underneath (shown once named). */
function termParts(t: TermNode): { el: HTMLElement; op: HTMLElement } {
  const box = el('div', 'fc-term');
  const part = (x: Term, name: Loc): HTMLElement => {
    const p = el('span', 'fc-part');
    const v = el('span', 'fc-x');
    v.innerHTML = mathHtml(partText(x));
    p.append(v, el('span', 'fc-name', name));
    return p;
  };
  const [n1, n2] = partNames(t.op);
  const op = el('span', 'fc-op', opSym(t.op));
  box.append(part(t.l, n1), op, part(t.r, n2));
  return { el: box, op };
}

/** A typed number in a field ("?" while empty). */
function entryHtml(num: NumEntry, k: number): string {
  const v = num.value(k);
  if (v !== null) return numHtml(v);
  return num.entry[k] === MINUS ? '<span class="num neg">−</span>' : '<span class="fc-q">?</span>';
}

/**
 * A lesson in the fencing school: the blow and the player's work on the left; Espadon's fencing book,
 * the speech bubbles and Pi's hints on the right (below on narrow screens).
 */
abstract class FenceRound implements PanelTask {
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.tip()];
  readonly hintSlot = el('div', 'fc-hint');
  protected readonly main = el('div', 'fc-main');
  protected readonly book = fenceBook();
  protected enabled = true;
  protected api: TaskApi | null = null;

  constructor(
    protected readonly m: Mentors,
    readonly task: Text,
  ) {}

  /** Fills the main column (once, on mount). */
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
    side.append(this.book, ...this.m.els, this.hintSlot);
    layout.append(this.main, side);
    content.append(layout);
    this.build();
    this.render();
  }

  protected head(t: Loc): HTMLElement {
    const h = el('div', 'fc-step', t, true);
    this.main.append(h);
    return h;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.render();
  }
}

/** Option cards: one is picked, a wrong one is struck out after Check. */
export class Cards {
  readonly el: HTMLElement;
  readonly btns: HTMLButtonElement[] = [];
  picked = -1;
  readonly struck = new Set<number>();
  done = false;

  constructor(
    cls: string,
    btnCls: string,
    n: number,
    fill: (b: HTMLButtonElement, i: number) => void,
    private readonly onPick: () => void,
  ) {
    this.el = el('div', cls);
    for (let i = 0; i < n; i++) {
      const b = button(null, () => this.pick(i), btnCls);
      fill(b, i);
      this.btns.push(b);
      this.el.append(b);
    }
  }

  pick(i: number): void {
    if (this.done || this.struck.has(i) || this.btns[i].disabled) return;
    this.picked = i;
    this.onPick();
  }

  strike(i: number): void {
    this.struck.add(i);
    if (this.picked === i) this.picked = -1;
  }

  render(enabled: boolean): void {
    this.btns.forEach((b, i) => {
      b.classList.toggle('sel', !this.done && i === this.picked);
      b.classList.toggle('right', this.done && i === this.picked);
      b.classList.toggle('wrong', this.struck.has(i));
      b.disabled = !enabled || this.done || this.struck.has(i);
    });
  }

  /** Digits 1… pick a card. */
  key(e: KeyboardEvent): boolean {
    const d = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (!d) return false;
    const i = Number(d[1]) - 1;
    if (i >= this.btns.length) return false;
    this.pick(i);
    return true;
  }
}

// ---------- round 1: sum or difference? ----------

interface NameRow {
  t: TermNode;
  el: HTMLElement;
  term: HTMLElement;
  op: HTMLElement;
  btns: Record<Op, HTMLButtonElement>;
  pick: Op | null;
  done: boolean;
}

class NameRound extends FenceRound {
  private readonly rows: NameRow[] = [];

  constructor(
    m: Mentors,
    private readonly t: NameTask,
  ) {
    super(
      m,
      loc(
        'Maestro Espadon schlägt vier Hiebe. Ist jeder Hieb eine *Summe* oder eine *Differenz*?',
        'Maestro Espadon strikes four blows. Is each blow a *sum* or a *difference*?',
      ),
    );
  }

  protected build(): void {
    const list = el('div', 'fc-rows');
    for (const t of this.t.terms) {
      const row = el('div', 'fc-row');
      const parts = termParts(t);
      const toggles = el('div', 'fc-toggles');
      const r: NameRow = { t, el: row, term: parts.el, op: parts.op, btns: {} as Record<Op, HTMLButtonElement>, pick: null, done: false };
      for (const op of ['+', '-'] as const) {
        const b = button(KIND_BTN[op], () => this.choose(r, op), 'btn ghost fc-kind');
        r.btns[op] = b;
        toggles.append(b);
      }
      row.append(parts.el, toggles);
      list.append(row);
      this.rows.push(r);
    }
    this.main.append(list);
  }

  private choose(r: NameRow, op: Op): void {
    if (!this.enabled || r.done) return;
    this.m.hide();
    r.pick = op;
    r.el.classList.remove('wrong');
    this.render();
  }

  protected render(): void {
    for (const r of this.rows) {
      for (const op of ['+', '-'] as const) {
        const b = r.btns[op];
        b.classList.toggle('sel', !r.done && r.pick === op);
        b.classList.toggle('right', r.done && r.t.op === op);
        b.disabled = !this.enabled || r.done;
      }
      r.el.classList.toggle('done', r.done);
      r.term.classList.toggle('named', r.done);
    }
  }

  /** A blow whose second part is a negative number: its minus is a sign, not the operation. */
  private get trap(): NameRow | undefined {
    return this.rows.find((r) => isNum(r.t.r) && r.t.r < 0);
  }

  /** The trap's negative number, e.g. "(−5)". */
  private get trapNum(): string {
    const r = this.trap?.t.r;
    return fmtTerm(typeof r === 'number' ? r : -5);
  }

  async intro(): Promise<void> {
    const { m, book } = this;
    book.classList.add('glow');
    await m.say(
      'espadon',
      loc(
        'Bienvenue, mon ami! In meiner Schule ist jeder Hieb ein *Term*. Und jeder Hieb hat einen Namen – wie in meinem Fechtbuch.',
        'Bienvenue, mon ami! In my school every blow is a *term*. And every blow has a name – as in my fencing book.',
      ),
    );
    await m.say(
      'espadon',
      loc(
        'Wird *zuletzt addiert*, ist der Hieb eine *Summe*. Wird *zuletzt subtrahiert*, ist er eine *Differenz*.',
        'If the *last* step *adds*, the blow is a *sum*. If the last step *subtracts*, it is a *difference*.',
      ),
    );
    book.classList.remove('glow');
    const trap = this.trap;
    trap?.el.classList.add('focus');
    await m.say(
      'pi',
      loc(`Kraah! Und das Minus in ${this.trapNum}? Ist der Hieb dann eine Differenz?`, `Squawk! And the minus in ${this.trapNum}? Does that make the blow a difference?`),
    );
    await m.say(
      'espadon',
      loc(
        'Non, non! Das ist nur das *Vorzeichen* der Zahl – es gehört zu ihr wie die Klinge zu mir. Das *Rechenzeichen* steht *zwischen* den Teilen.',
        'Non, non! That is only the *sign* of the number – it belongs to it as the blade belongs to me. The *operation* stands *between* the parts.',
      ),
    );
    trap?.el.classList.remove('focus');
    m.show('espadon', loc('Benenne meine vier Hiebe!', 'Name my four blows!'));
  }

  evaluate(): EvalResult {
    this.m.hide();
    const open = this.rows.filter((r) => !r.done);
    if (open.some((r) => r.pick === null)) return { kind: 'incomplete', msg: loc('Wähle für jeden Hieb: Summe oder Differenz.', 'Choose for every blow: sum or difference.') };
    const wrong = open.filter((r) => r.pick !== r.t.op);
    for (const r of open) r.op.classList.remove('hl');
    for (const r of open)
      if (r.pick === r.t.op) {
        r.done = true;
        flash(r.el, 'pop');
      } else {
        r.pick = null;
        r.el.classList.add('wrong');
        flash(r.el, 'shake');
      }
    this.render();
    if (!wrong.length)
      return {
        kind: 'ok',
        explain: {
          text: loc(
            `Merke: Die *letzte* Rechnung gibt dem Hieb den Namen. Ein Minus direkt vor einer Zahl – wie in ${this.trapNum} – ist ihr *Vorzeichen*.`,
            `Remember: the *last* operation gives the blow its name. A minus right in front of a number – as in ${this.trapNum} – is its *sign*.`,
          ),
        },
      };
    const head =
      wrong.length === 1 ? loc('Ein Hieb ist falsch benannt.', 'One blow has the wrong name.') : loc(`${wrong.length} Hiebe sind falsch benannt.`, `${wrong.length} blows have the wrong name.`);
    return { kind: 'wrong', msg: joinLoc([head, nameMistake(wrong[0].t)]) };
  }

  protected idea(): HintContent {
    this.m.hide();
    return {
      text: loc(
        `Welche Rechnung kommt *zuletzt*? Was in Klammern steht, wird zuerst gerechnet. Und das Minus in ${this.trapNum} ist nur ein *Vorzeichen* – das Rechenzeichen steht *zwischen* den Teilen.`,
        `Which operation comes *last*? What stands in brackets is worked out first. And the minus in ${this.trapNum} is only a *sign* – the operation stands *between* the parts.`,
      ),
    };
  }

  protected tip(): HintContent {
    this.m.hide();
    const r = this.rows.find((x) => !x.done);
    if (!r) return this.idea();
    r.op.classList.add('hl');
    return { text: joinLoc([loc(`Zum Beispiel ${fmtT(r.t)}:`, `For example ${fmtT(r.t)}:`), nameExplain(r.t)]) };
  }

  solve(): HintContent {
    this.m.hide();
    for (const r of this.rows) {
      r.done = true;
      r.pick = r.t.op;
      r.el.classList.remove('wrong');
      r.op.classList.remove('hl');
    }
    this.render();
    const lines = this.t.terms.map((t) => loc(`${fmtT(t)}: ${TERM_KIND[t.op].de}`, `${fmtT(t)}: ${TERM_KIND[t.op].en}`));
    return {
      text: joinLoc([loc('Die *letzte* Rechnung steht *außerhalb* der Klammern:', 'The *last* operation stands *outside* the brackets:'), ...lines], '\n'),
    };
  }
}

// ---------- round 2: the calculation tree ----------

/** Calculation tree geometry (SVG units): the numbers on top, the bracket's node, then the last operation. */
const TREE = { w: 300, h: 244, leafY: 24, inOpY: 80, inValY: 122, rootOpY: 176, rootValY: 222, leafX: [50, 150, 250] };
const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(2)}%`;

/** The term's tokens; an operation sign is a button (step 1: tap the operation that is worked out last). */
function termTokens(t: Term, firstInBracket: boolean, opBtn: (n: TermNode) => HTMLElement, out: HTMLElement[]): void {
  const text = (s: string, cls = 'fc-tok') => {
    const e = el('span', cls);
    e.innerHTML = mathHtml(s);
    out.push(e);
  };
  if (isNum(t)) {
    text(firstInBracket ? fmt(t) : fmtTerm(t));
    return;
  }
  const side = (x: Term, first: boolean) => {
    if (isNum(x)) termTokens(x, first, opBtn, out);
    else {
      // the bracket as one group, so that a hint can light it up
      const g = el('span', 'fc-group');
      const inner: HTMLElement[] = [];
      termTokens(x, true, opBtn, inner);
      g.append(el('span', 'fc-tok', '('), ...inner, el('span', 'fc-tok', ')'));
      out.push(g);
    }
  };
  side(t.l, firstInBracket);
  out.push(opBtn(t));
  side(t.r, false);
}

class TreeRound extends FenceRound {
  private step: 'last' | 'tree' = 'last';
  private tapped: TermNode | null = null;
  /** Operation signs already tapped wrongly. */
  private readonly struck = new Set<TermNode>();
  private readonly opBtns = new Map<TermNode, HTMLButtonElement>();
  private readonly big = el('div', 'fc-big');
  private readonly work = el('div', 'fc-work hidden');
  private readonly num = new NumEntry(2, (k) => this.edited(k));
  private readonly fields: { el: HTMLButtonElement; mark: Mark }[] = [];
  private head1: HTMLElement | null = null;
  private head2: HTMLElement | null = null;
  private group: HTMLElement | null = null;

  constructor(
    m: Mentors,
    private readonly t: TreeTask,
  ) {
    super(m, loc('Ein Hieb mit Klammern! Finde heraus, wie er gebaut ist – und welchen Wert er hat.', 'A blow with brackets! Find out how it is built – and what it is worth.'));
  }

  private get term(): TermNode {
    return this.t.term;
  }

  protected build(): void {
    this.head1 = this.head(loc('*1.* Welche Rechnung kommt *zuletzt*? Tippe ihr Rechenzeichen an.', '*1.* Which operation comes *last*? Tap its sign.'));
    const toks: HTMLElement[] = [];
    termTokens(
      this.term,
      false,
      (n) => {
        const b = button(opSym(n.op), () => this.tap(n), 'fc-opbtn');
        b.setAttribute('aria-label', tr(LAST_VERB[n.op]));
        this.opBtns.set(n, b);
        return b;
      },
      toks,
    );
    this.group = toks.find((e) => e.classList.contains('fc-group')) ?? null;
    this.big.append(...toks);
    this.main.append(this.big);
    this.head2 = this.head(loc('*2.* Rechne im *Rechenbaum* von oben nach unten.', '*2.* Work down the *calculation tree* from the top.'));
    this.head2.classList.add('hidden');
    this.work.append(this.treeEl(), this.num.pad);
    this.main.append(this.work);
  }

  /** The tree: lines and operation nodes in SVG; the numbers and the two value fields as HTML on top. */
  private treeEl(): HTMLElement {
    const t = this.term;
    const { w, h, leafY, inOpY, inValY, rootOpY, rootValY, leafX } = TREE;
    const innerRight = !isNum(t.r);
    const inX = innerRight ? 200 : 100;
    const rootX = innerRight ? 125 : 175;
    const inLeaves = innerRight ? [1, 2] : [0, 1];
    const outer = innerRight ? 0 : 2;
    const line = (x1: number, y1: number, x2: number, y2: number) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    const node = (x: number, y: number, op: Op) => `<circle cx="${x}" cy="${y}" r="16"/><text x="${x}" y="${y}">${opSym(op)}</text>`;
    const box = el('div', 'fc-tree');
    box.innerHTML =
      `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">` +
      inLeaves.map((i) => line(leafX[i], leafY, inX, inOpY)).join('') +
      line(inX, inOpY, inX, inValY) +
      line(leafX[outer], leafY, rootX, rootOpY) +
      line(inX, inValY, rootX, rootOpY) +
      line(rootX, rootOpY, rootX, rootValY) +
      node(inX, inOpY, innerOf(t).op) +
      node(rootX, rootOpY, t.op) +
      '</svg>';
    const at = (e: HTMLElement, x: number, y: number) => {
      e.style.left = pct(x, w);
      e.style.top = pct(y, h);
      box.append(e);
    };
    const nums = [t.l, t.r].flatMap((x) => (isNum(x) ? [x] : [x.l as number, x.r as number]));
    nums.forEach((n, i) => {
      const leaf = el('span', 'fc-leaf');
      leaf.innerHTML = numHtml(n);
      at(leaf, leafX[i], leafY);
    });
    [
      [inX, inValY],
      [rootX, rootValY],
    ].forEach(([x, y], k) => {
      const b = button(null, () => this.select(k), 'fc-field');
      b.setAttribute('aria-label', tr(k ? loc('Wert des Hiebs', 'Value of the blow') : loc('Wert der Klammer', 'Value of the bracket')));
      this.fields.push({ el: b, mark: null });
      at(b, x, y);
    });
    return box;
  }

  async intro(): Promise<void> {
    const { m } = this;
    await m.say(
      'espadon',
      loc(
        'Nun ein Hieb mit *Klammern*. Ein Fechter muss wissen, wie ein Hieb *gebaut* ist – sonst pariert er ins Leere!',
        'Now a blow with *brackets*. A fencer must know how a blow is *built* – or he parries thin air!',
      ),
    );
    m.show('espadon', loc('Welche Rechnung kommt *zuletzt*? Tippe ihr Rechenzeichen an!', 'Which operation comes *last*? Tap its sign!'));
  }

  private tap(n: TermNode): void {
    if (!this.enabled || this.step !== 'last' || !this.api?.accepting) return;
    this.tapped = n;
    this.api.submit();
  }

  private select(k: number): void {
    if (!this.enabled || this.step !== 'tree' || this.fields[k].mark === 'right') return;
    this.num.select(k);
    this.render();
  }

  private edited(k: number): void {
    this.fields[k].mark = null;
    this.render();
  }

  protected render(): void {
    const root = this.term;
    for (const [n, b] of this.opBtns) {
      b.disabled = !this.enabled || this.step !== 'last' || this.struck.has(n);
      b.classList.toggle('right', this.step === 'tree' && n === root);
    }
    this.num.setEnabled(this.enabled && this.step === 'tree');
    this.fields.forEach((f, k) => {
      const right = f.mark === 'right';
      f.el.innerHTML = entryHtml(this.num, k);
      f.el.classList.toggle('sel', !right && this.step === 'tree' && this.num.sel === k);
      f.el.classList.toggle('wrong', f.mark === 'wrong');
      f.el.classList.toggle('right', right);
      f.el.disabled = right || !this.enabled;
    });
  }

  /** Step 1 done: the blow is named and its parts labelled; the tree appears. */
  private toTree(): void {
    this.step = 'tree';
    this.group?.classList.remove('hl');
    const parts = termParts(this.term);
    parts.el.classList.add('named');
    this.big.replaceChildren(parts.el);
    this.big.classList.add('named');
    this.head1?.classList.add('hidden');
    this.head2?.classList.remove('hidden');
    this.work.classList.remove('hidden');
    this.num.select(0);
    this.render();
    this.m.show(
      'espadon',
      loc(
        'Voilà, der *Rechenbaum*! Oben stehen die Zahlen. Rechne nach unten: erst die Klammer, dann den ganzen Hieb.',
        'Voilà, the *calculation tree*! The numbers are at the top. Work downwards: first the bracket, then the whole blow.',
      ),
    );
    requestAnimationFrame(() => revealInPanel(this.work));
  }

  private mark(k: number, mark: 'wrong' | 'right'): void {
    this.fields[k].mark = mark;
    flash(this.fields[k].el, mark === 'wrong' ? 'shake' : 'pop');
  }

  /** The last step a op b with the bracket's value x put in. */
  private outer(x: number): [number, number] {
    const t = this.term;
    return isNum(t.r) ? [x, t.r] : [t.l as number, x];
  }

  evaluate(): EvalResult {
    const t = this.term;
    if (this.step === 'last') {
      const n = this.tapped;
      this.tapped = null;
      if (!n) return { kind: 'incomplete', msg: loc('Tippe ein Rechenzeichen an.', 'Tap an operation sign.') };
      this.m.hide();
      if (n !== t) {
        const b = this.opBtns.get(n)!;
        this.struck.add(n);
        b.classList.add('wrong');
        flash(b, 'shake');
        return {
          kind: 'wrong',
          msg: loc('Diese Rechnung steht in der Klammer – sie kommt *zuerst*, nicht zuletzt.', 'This operation stands in the brackets – it comes *first*, not last.'),
        };
      }
      this.toTree();
      return { kind: 'progress', step: true, msg: lastStep(t, loc('Richtig!', 'Right!')) };
    }
    this.m.hide();
    const inner = innerOf(t);
    const iv = termValue(inner);
    const v0 = this.num.value(0);
    const v1 = this.num.value(1);
    if (this.fields[0].mark !== 'right') {
      if (v0 === null) {
        this.num.select(0);
        this.render();
        return { kind: 'incomplete', msg: loc('Rechne zuerst die Klammer: Trag ihren Wert ins obere Kästchen.', 'Work out the bracket first: put its value in the upper box.') };
      }
      if (v0 !== iv) {
        this.mark(0, 'wrong');
        let msg = opMistake(inner.l as number, inner.op, inner.r as number, v0) ?? loc(`Die Klammer stimmt noch nicht: ${fmtPart(inner)} = ?`, `The bracket isn’t right yet: ${fmtPart(inner)} = ?`);
        if (v1 !== null) {
          const [a, b] = this.outer(v0);
          if (v1 === evalOp(a, t.op, b))
            msg = joinLoc([msg, loc('Unten hast du mit deinem Klammerwert richtig weitergerechnet.', 'Your lower value is worked out correctly from your bracket value.')]);
          else this.mark(1, 'wrong');
        }
        this.num.select(0);
        this.render();
        return { kind: 'wrong', msg };
      }
      this.mark(0, 'right');
      if (v1 === null) {
        this.num.select(1);
        this.render();
        return { kind: 'progress', msg: loc('Die Klammer stimmt! Jetzt der ganze Hieb.', 'The bracket is right! Now the whole blow.') };
      }
    }
    if (v1 === null) {
      this.num.select(1);
      this.render();
      return { kind: 'incomplete', msg: loc('Trag den Wert des ganzen Hiebs ins untere Kästchen ein.', 'Put the value of the whole blow in the lower box.') };
    }
    const [a, b] = this.outer(iv);
    if (v1 !== termValue(t)) {
      this.mark(1, 'wrong');
      this.num.select(1);
      this.render();
      return { kind: 'wrong', msg: opMistake(a, t.op, b, v1) ?? loc(`Rechne weiter: ${fmtTerm(a)} ${opSym(t.op)} ${fmtTerm(b)} = ?`, `Go on: ${fmtTerm(a)} ${opSym(t.op)} ${fmtTerm(b)} = ?`) };
    }
    this.mark(1, 'right');
    this.num.sel = -1;
    this.render();
    return { kind: 'ok', explain: { text: joinLoc([loc(termSteps(t), termSteps(t)), nameExplain(t)], '\n') } };
  }

  protected idea(): HintContent {
    this.m.hide();
    if (this.step === 'last')
      return {
        text: loc(
          'Was in *Klammern* steht, wird *zuerst* gerechnet. Die *letzte* Rechnung steht also *außerhalb* der Klammer.',
          'What stands in *brackets* is worked out *first*. So the *last* operation stands *outside* the brackets.',
        ),
      };
    return {
      text: loc(
        'Rechne von oben nach unten: Erst die zwei Zahlen der *Klammer* – ihr Wert kommt ins obere Kästchen. Mit ihm rechnest du dann den ganzen Hieb.',
        'Work from the top down: first the two numbers in the *bracket* – their value goes in the upper box. Then use it to work out the whole blow.',
      ),
    };
  }

  protected tip(): HintContent {
    this.m.hide();
    const t = this.term;
    const inner = innerOf(t);
    if (this.step === 'last') {
      this.group?.classList.add('hl');
      return {
        text: loc(`Die Klammer (${fmtPart(inner)}) kommt zuerst. Welches Rechenzeichen bleibt *außerhalb* übrig?`, `The bracket (${fmtPart(inner)}) comes first. Which operation sign is left *outside*?`),
      };
    }
    if (this.fields[0].mark !== 'right') return { text: stepTip(inner.l as number, inner.op, inner.r as number) };
    const [a, b] = this.outer(termValue(inner));
    return { text: stepTip(a, t.op, b) };
  }

  solve(): HintContent {
    this.m.hide();
    const t = this.term;
    if (this.step === 'last') {
      this.group?.classList.remove('hl');
      for (const b of this.opBtns.values()) b.classList.remove('wrong');
      this.opBtns.get(t)!.classList.add('right');
      this.setEnabled(false);
      return { text: nameExplain(t) };
    }
    this.num.set(0, termValue(innerOf(t)));
    this.num.set(1, termValue(t));
    this.fields.forEach((f) => (f.mark = 'right'));
    this.num.sel = -1;
    this.render();
    return { text: loc(termSteps(t), termSteps(t)) };
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled || this.step !== 'tree') return false;
    if (this.num.sel < 0) {
      const k = this.fields.findIndex((f) => f.mark !== 'right');
      if (k >= 0) this.num.select(k);
    }
    if (this.num.key(e)) return true;
    if (e.code === 'Tab' || e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      const open = this.fields.flatMap((f, k) => (f.mark === 'right' ? [] : [k]));
      if (open.length) {
        const i = open.indexOf(this.num.sel);
        this.num.select(open[(i + 1) % open.length]);
        this.render();
      }
      return true;
    }
    return false;
  }
}

// ---------- round 3: words → blow, then its value ----------

class ToTermRound extends FenceRound {
  private step: 'pick' | 'value' = 'pick';
  private readonly cards: Cards;
  private readonly valueBox = el('div', 'fc-value hidden');
  private readonly num = new NumEntry(1, () => {
    this.mark = null;
    this.render();
  });
  private readonly field = button(null, () => this.selectField(), 'fc-field');
  private mark: Mark = null;

  constructor(
    m: Mentors,
    private readonly t: ToTermTask,
  ) {
    super(m, loc('Espadon sagt einen Hieb an. Welcher Term passt zu seinen Worten?', 'Espadon calls out a blow. Which term matches his words?'));
    this.cards = new Cards(
      'fc-opts',
      'btn ghost fc-opt',
      t.options.length,
      (b, i) => (b.innerHTML = mathHtml(fmtT(t.options[i]))),
      () => {
        this.m.hide();
        this.render();
      },
    );
    this.field.setAttribute('aria-label', tr(loc('Wert des Hiebs', 'Value of the blow')));
  }

  protected build(): void {
    const { t } = this;
    this.main.append(el('div', 'fc-quote', termWords(t.term, t.style), true), this.cards.el);
    const eq = el('div', 'fc-eq');
    const term = el('span', 'fc-x');
    term.innerHTML = mathHtml(fmtT(t.term));
    eq.append(term, el('span', 'fc-eqs', '='), this.field);
    const row = el('div', 'fc-work');
    row.append(eq, this.num.pad);
    this.valueBox.append(el('div', 'fc-step', loc('*Pariere:* Welchen Wert hat der Hieb?', '*Parry:* What is the blow worth?'), true), row);
    this.main.append(this.valueBox);
  }

  protected render(): void {
    this.cards.render(this.enabled && this.step === 'pick');
    const value = this.step === 'value';
    this.num.setEnabled(this.enabled && value && this.mark !== 'right');
    const f = this.field;
    f.innerHTML = entryHtml(this.num, 0);
    f.classList.toggle('sel', value && this.mark !== 'right' && this.num.sel === 0);
    f.classList.toggle('wrong', this.mark === 'wrong');
    f.classList.toggle('right', this.mark === 'right');
    f.disabled = !this.enabled || !value || this.mark === 'right';
  }

  private selectField(): void {
    if (!this.enabled || this.step !== 'value' || this.mark === 'right') return;
    this.num.select(0);
    this.render();
  }

  async intro(): Promise<void> {
    const { m } = this;
    await m.say(
      'espadon',
      loc(
        'Ein Fechter muss Hiebe auch *hören* können! Ich sage einen Hieb an – du findest den passenden Term.',
        'A fencer must also *hear* a blow coming! I call out a blow – you find the matching term.',
      ),
    );
    await m.say('pi', loc('Kraah! Hör genau hin: Was *zuletzt* gerechnet wird, nennt er *zuerst*!', 'Squawk! Listen closely: what is worked out *last*, he names *first*!'));
    m.show('espadon', loc('Welcher Term passt zu meinen Worten?', 'Which term matches my words?'));
  }

  evaluate(): EvalResult {
    const { t } = this;
    this.m.hide();
    if (this.step === 'pick') {
      const i = this.cards.picked;
      if (i < 0) return { kind: 'incomplete', msg: loc('Wähle einen der vier Hiebe.', 'Choose one of the four blows.') };
      const b = this.cards.btns[i];
      if (i !== t.right) {
        this.cards.strike(i);
        this.render();
        flash(b, 'shake');
        return { kind: 'wrong', msg: readingMistake(t.term, t.options[i]) ?? loc('Dieser Hieb passt nicht zu den Worten.', 'This blow doesn’t match the words.') };
      }
      this.cards.done = true;
      flash(b, 'pop');
      this.step = 'value';
      this.valueBox.classList.remove('hidden');
      this.num.select(0);
      this.render();
      this.m.show('espadon', loc('Exactement – das ist mein Hieb! Und jetzt *pariere*: Welchen Wert hat er?', 'Exactement – that is my blow! And now *parry*: what is it worth?'));
      requestAnimationFrame(() => revealInPanel(this.valueBox));
      return { kind: 'progress', step: true, msg: loc('Richtig – das ist der Hieb!', 'Right – that is the blow!') };
    }
    const v = this.num.value(0);
    if (v === null) return { kind: 'incomplete', msg: loc('Tippe den Wert des Hiebs ein.', 'Type in the value of the blow.') };
    if (v !== termValue(t.term)) {
      this.mark = 'wrong';
      this.num.select(0);
      this.render();
      flash(this.field, 'shake');
      return { kind: 'wrong', msg: valueMistake(t.term, v) ?? loc('Der Wert stimmt noch nicht. Rechne zuerst die Klammer.', 'The value isn’t right yet. Work out the bracket first.') };
    }
    this.mark = 'right';
    this.num.sel = -1;
    this.render();
    flash(this.field, 'pop');
    const steps = termSteps(t.term);
    return { kind: 'ok', explain: { text: joinLoc([termWords(t.term, t.style), loc(steps, steps)], '\n') } };
  }

  protected idea(): HintContent {
    this.m.hide();
    const { t } = this;
    if (this.step === 'pick') return { text: readingIdea(t.term, t.style) };
    return { text: loc('Rechne zuerst die *Klammer* aus, dann die *letzte* Rechnung.', 'First work out the *bracket*, then the *last* operation.') };
  }

  protected tip(): HintContent {
    this.m.hide();
    const { t } = this;
    if (this.step === 'pick') return { text: partsTip(t.term) };
    return { text: openEnd(termSteps(t.term)) };
  }

  solve(): HintContent {
    this.m.hide();
    const { t } = this;
    if (this.step === 'pick') {
      this.cards.picked = t.right;
      this.cards.done = true;
      this.render();
      return { text: joinLoc([loc(`Der Hieb heißt ${fmtT(t.term)}.`, `The blow is ${fmtT(t.term)}.`), partsTip(t.term)]) };
    }
    this.num.set(0, termValue(t.term));
    this.num.sel = -1;
    this.mark = 'right';
    this.render();
    return { text: termSteps(t.term) };
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    if (this.step === 'pick') return this.cards.key(e);
    if (this.mark === 'right') return false;
    if (this.num.sel < 0) this.num.select(0);
    return this.num.key(e);
  }
}

// ---------- round 4: blow → words ----------

class ToWordsRound extends FenceRound {
  private readonly cards: Cards;

  constructor(
    m: Mentors,
    private readonly t: ToWordsTask,
  ) {
    super(m, loc('Espadon zeigt einen Hieb. Welche Worte sagen ihn richtig an?', 'Espadon shows a blow. Which words call it out correctly?'));
    this.cards = new Cards(
      'fc-says',
      'btn ghost fc-say',
      t.options.length,
      (b, i) => setText(b, termWords(t.options[i], t.style), true),
      () => {
        this.m.hide();
        this.render();
      },
    );
  }

  protected build(): void {
    const big = el('div', 'fc-big');
    big.innerHTML = mathHtml(fmtT(this.t.term));
    this.main.append(big, this.cards.el);
  }

  protected render(): void {
    this.cards.render(this.enabled);
  }

  async intro(): Promise<void> {
    await this.m.say('espadon', loc('Und nun umgekehrt: Ich zeige den Hieb – du sagst ihn an!', 'And now the other way round: I show the blow – you call it out!'));
    this.m.show('espadon', loc('Welche Worte passen zu meinem Hieb?', 'Which words match my blow?'));
  }

  evaluate(): EvalResult {
    const { t } = this;
    this.m.hide();
    const i = this.cards.picked;
    if (i < 0) return { kind: 'incomplete', msg: loc('Wähle die passenden Worte.', 'Choose the matching words.') };
    const b = this.cards.btns[i];
    if (i !== t.right) {
      const chosen = t.options[i];
      this.cards.strike(i);
      this.render();
      flash(b, 'shake');
      const means = loc(`Deine Worte bedeuten ${fmtT(chosen)}.`, `Your words mean ${fmtT(chosen)}.`);
      const why = readingMistake(t.term, chosen);
      return { kind: 'wrong', msg: why ? joinLoc([means, why]) : means };
    }
    this.cards.done = true;
    this.render();
    flash(b, 'pop');
    return { kind: 'ok', explain: { text: joinLoc([termWords(t.term, t.style), nameExplain(t.term)], '\n') } };
  }

  protected idea(): HintContent {
    this.m.hide();
    return { text: readingIdea(this.t.term, this.t.style) };
  }

  protected tip(): HintContent {
    this.m.hide();
    return { text: nameExplain(this.t.term) };
  }

  solve(): HintContent {
    this.m.hide();
    const { t } = this;
    this.cards.picked = t.right;
    this.cards.done = true;
    this.render();
    return { text: joinLoc([termWords(t.term, t.style), nameExplain(t.term)], '\n') };
  }

  key(e: KeyboardEvent): boolean {
    return this.enabled && this.cards.key(e);
  }
}

// ---------- round 5: the practice bout ----------

interface BoutState {
  /** The exchange being fought (0, 1, 2); a new variant of the bout goes on from here. */
  at: number;
}

/**
 * The practice bout: Espadon attacks with words (his bubble), Poly answers with a comeback card or a number.
 * A right comeback parries, a wrong one lets the blow through. The panel docks at the bottom of the screen,
 * so the bout on the pontoon stays in view.
 */
class BoutRound implements PanelTask {
  readonly task = loc(
    'Übungsgefecht! Espadon greift mit Worten an – pariere mit der richtigen Antwort. Drei Paraden, und du hast gewonnen.',
    'Practice bout! Espadon attacks with words – parry with the right comeback. Three parries and you win.',
  );
  readonly checkLabel = loc('Parieren!', 'Parry!');
  readonly hints: (() => HintContent)[] = [() => ({ text: this.ex.hint }), () => ({ text: this.ex.tip })];
  readonly hintSlot = el('div', 'fc-hint');
  private ex!: Exchange;
  private view: ComebackView | null = null;
  private readonly slot = el('div', 'fc-comeback');
  private readonly pips: HTMLElement[] = [];
  private api: TaskApi | null = null;
  private layer: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private enabled = true;

  constructor(
    private readonly m: Mentors,
    private readonly rng: Rng,
    private readonly bout: BoutState,
    private readonly scene: BoutScene | null,
    first: boolean,
  ) {
    if (first) bout.at = 0;
  }

  /** Comeback cards answer on a tap; a number for the blank needs the Parry button. */
  get hideCheck(): boolean {
    return this.ex.comeback.mode === 'cards';
  }

  mount(content: HTMLElement, api: TaskApi): void {
    this.api = api;
    this.layer = content.closest('.panel-layer');
    this.layer?.classList.add('docked');
    this.body = content.closest('.panel-body');
    this.m.hide();
    const pips = el('div', 'fc-pips');
    for (let i = 0; i < PRACTICE_KINDS.length; i++) {
      const p = el('span', 'fc-pip');
      p.innerHTML = ITEM_ICONS.sabre;
      this.pips.push(p);
      pips.append(p);
    }
    const box = el('div', 'fc-bout');
    box.append(pips, ...this.m.els, this.slot, this.hintSlot);
    content.append(box);
    this.next();
    this.scene?.dock(content.closest('.panel'));
  }

  /** Espadon's next attack. */
  private next(): void {
    this.ex = genExchange(this.rng, PRACTICE_KINDS[this.bout.at], 'espadon');
    this.view = new ComebackView(this.ex, () => {
      if (this.api?.accepting) this.api.submit();
    });
    this.view.setEnabled(this.enabled);
    this.slot.replaceChildren(this.view.el);
    this.pips.forEach((p, i) => {
      p.classList.toggle('done', i < this.bout.at);
      p.classList.toggle('current', i === this.bout.at);
    });
    this.m.show('espadon', this.ex.attack);
    this.scene?.attack();
    if (this.body) this.body.scrollTop = 0;
  }

  async evaluate(): Promise<EvalResult> {
    const v = this.view!.judge();
    if (v.kind === 'none') return { kind: 'incomplete', msg: v.msg };
    if (v.kind === 'wrong') {
      await this.scene?.touche();
      const head = loc('Touché! Espadons Hieb ist durchgekommen.', 'Touché! Espadon’s blow got through.');
      return { kind: 'wrong', msg: v.why ? joinLoc([head, v.why]) : head };
    }
    await this.scene?.parry();
    this.bout.at++;
    if (this.bout.at >= PRACTICE_KINDS.length) {
      this.m.hide();
      for (const p of this.pips) {
        p.classList.add('done');
        p.classList.remove('current');
      }
      return { kind: 'ok', msg: loc('Drei Paraden – magnifique!', 'Three parries – magnifique!') };
    }
    this.next();
    return { kind: 'progress', step: true, msg: loc('Pariert! Und weiter – en garde!', 'Parried! On we go – en garde!') };
  }

  solve(): HintContent {
    this.view!.showRight();
    return { text: this.ex.explain };
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.view?.setEnabled(on);
  }

  key(e: KeyboardEvent): boolean {
    return this.view?.key(e) ?? false;
  }

  dispose(): void {
    this.layer?.classList.remove('docked');
    this.scene?.dock(null);
  }
}
