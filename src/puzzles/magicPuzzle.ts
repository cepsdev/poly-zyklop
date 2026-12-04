import { loc, type Loc } from '../loc';
import { audio } from '../audio';
import { wait } from '../engine/tween';
import type { Rng } from '../math/rng';
import { MINUS, dirWord, fmt, fmtTerm, stepWord, sumSignMistake } from '../math/integers';
import {
  LINES,
  MAGIC_ROUNDS,
  cleverExplain,
  cleverPairs,
  fillSteps,
  fillTerm,
  genMagicTask,
  isClever,
  magicSum,
  mergeComment,
  sumTerm,
  type FillStep,
  type MagicTask,
} from '../math/magic';
import { button, el, nbspMath, numHtml, termHtml } from '../ui/dom';
import { numberLineSvg, type HintContent, type PuzzleCtx, type PuzzleResult } from './common';
import { Mentors } from './mentors';
import { NumEntry } from './numEntry';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask } from './panelPuzzle';

type SquareData = Exclude<MagicTask, { kind: 'clever' }>;
type ShiftData = Extract<MagicTask, { kind: 'shift' }>;
type CleverData = Extract<MagicTask, { kind: 'clever' }>;

export interface MagicOpts {
  rng: Rng;
  startRound?: number;
  onProgress?: (nextRound: number) => void;
  /** Scenes before/after a round (panel hidden); `after` gets the solved task, e.g. to light up the square in the world. */
  before?: (round: number) => Promise<void>;
  after?: (round: number, task: MagicTask) => Promise<void>;
}

/** Madame Oktavia's magic square: missing stones, a square under a spell (+k on every stone) and a clever sum. */
export function runMagicPuzzle(ctx: PuzzleCtx, opts: MagicOpts): Promise<PuzzleResult> {
  const { before, after } = opts;
  const mentors = new Mentors(ctx, 'oktavia');
  let last: MagicTask | null = null;
  const rounds: PanelRound[] = MAGIC_ROUNDS.map((kind, r) => ({
    make: () => {
      const t = genMagicTask(opts.rng, kind);
      last = t;
      return t.kind === 'clever' ? new CleverTask(mentors, t) : new SquareTask(mentors, t);
    },
    before: before && (() => before(r)),
    after: after && (() => after(r, last!)),
  }));
  return runPanelPuzzle(ctx, {
    title: loc('Madame Oktavias Zauberquadrat', 'Madame Oktavia’s Magic Square'),
    width: 880,
    className: 'magic-panel',
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
  });
}

const T = fmtTerm;

/** What the spell does to every stone: "+ 2", "− 3". */
const spell = (k: number): string => (k < 0 ? `${MINUS} ${-k}` : `+ ${k}`);

/** "(−3) + ? + 4 = 0": a line of the square with the stone k unknown. */
function lineEq(sq: readonly number[], line: readonly number[], k: number, sum: number): string {
  return `${line.map((j) => (j === k ? '?' : T(sq[j]))).join(' + ')} = ${fmt(sum)}`;
}

function restart(e: HTMLElement, cls: string): void {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}

/** The magic sum field of the spell round, next to the stones 0 … 8. */
const SUM = 9;

/** A 3 × 3 magic square: tap a stone (or use the arrow keys), type with the keypad or the keyboard. */
class SquareTask implements PanelTask {
  readonly task: Loc;
  readonly checkLabel = loc('Zauber prüfen', 'Check the spell');
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.tip()];
  private readonly sum: number;
  private readonly num = new NumEntry(10, (k) => this.edited(k));
  /** Stones 0 … 8 and (spell round) the magic sum field. */
  private readonly slots: HTMLElement[] = [];
  /** Line sums at the ends of the 8 lines (index as in LINES). */
  private readonly badges: HTMLElement[] = [];
  /** The square before the spell. */
  private readonly mini: HTMLElement[] = [];
  private readonly gridEl = el('div', 'mq-grid');
  /** Stones Oktavia filled in during her demo. */
  private readonly locked = new Set<number>();
  private readonly marks: ('wrong' | 'right' | null)[] = Array(10).fill(null);
  private hl = new Set<number>();
  private miniHl = new Set<number>();
  /** Lines whose sums are shown. */
  private readonly shown = new Set<number>();
  private enabled = true;

  constructor(
    private mentors: Mentors,
    private t: SquareData,
  ) {
    this.sum = magicSum(t.square);
    this.task =
      t.kind === 'missing'
        ? loc(
            'In Madame Oktavias Zauberquadrat ergeben die drei Steine jeder Zeile, jeder Spalte und beider Diagonalen zusammen die *Zaubersumme 0*. Tippe auf einen leeren Stein und gib die fehlende Zahl ein.',
            'In Madame Oktavia’s magic square the three stones of every row, every column and both diagonals add up to the *magic sum 0*. Tap an empty stone and enter the missing number.',
          )
        : t.k > 0
          ? loc(
              `Oktavia hat gezaubert: Auf *jeden* Stein kamen ${t.k} dazu. Ergänze die leeren Steine und die neue *Zaubersumme*.`,
              `Oktavia cast a spell: she added ${t.k} to *every* stone. Fill in the empty stones and the new *magic sum*.`,
            )
          : loc(
              `Oktavia hat gezaubert: Von *jedem* Stein hat sie ${-t.k} weggenommen. Ergänze die leeren Steine und die neue *Zaubersumme*.`,
              `Oktavia cast a spell: she took ${-t.k} away from *every* stone. Fill in the empty stones and the new *magic sum*.`,
            );
  }

  mount(content: HTMLElement): void {
    const t = this.t;
    this.mentors.hide();
    const layout = el('div', 'mq-layout');
    if (t.kind === 'shift') layout.append(this.beforeBox(t));
    const plate = el('div', 'mq-plate');
    const head = el('div', 'mq-head');
    head.append(el('span', 'mq-label', loc('Zaubersumme', 'Magic sum')));
    if (t.kind === 'shift') {
      const f = button(null, () => this.tap(SUM), 'mq-cell mq-sumcell');
      f.setAttribute('aria-label', 'Zaubersumme / magic sum');
      this.slots[SUM] = f;
      head.append(f);
    } else {
      const v = el('span', 'mq-cell mq-sumcell given');
      v.innerHTML = numHtml(this.sum);
      head.append(v);
    }
    const badge = (line: number, cls: string) => {
      const b = el('div', `mq-badge ${cls}`);
      this.badges[line] = b;
      return b;
    };
    for (let r = 0; r < 3; r++) {
      this.gridEl.append(el('div', 'mq-void'));
      for (let c = 0; c < 3; c++) {
        const k = r * 3 + c;
        const cell = t.hidden.includes(k) ? button(null, () => this.tap(k), 'mq-cell') : el('div', 'mq-cell');
        this.slots[k] = cell;
        this.gridEl.append(cell);
      }
      this.gridEl.append(badge(r, 'row'));
    }
    // bottom row: the anti-diagonal ends bottom left, the main diagonal bottom right
    this.gridEl.append(badge(7, 'anti'), badge(3, 'col'), badge(4, 'col'), badge(5, 'col'), badge(6, 'diag'));
    plate.append(head, this.gridEl);
    layout.append(plate, this.num.pad);
    content.append(layout, this.mentors.npc.el, this.mentors.pi.el);
    this.select(this.order()[0] ?? -1);
  }

  /** The square before the spell, small, with the spell below it. */
  private beforeBox(t: ShiftData): HTMLElement {
    const box = el('div', 'mq-before');
    const g = el('div', 'mq-mini');
    t.base.forEach((v) => {
      const c = el('div', 'mq-mcell');
      c.innerHTML = numHtml(v);
      this.mini.push(c);
      g.append(c);
    });
    const spellEl = el('div', 'mq-spell');
    spellEl.append(el('span', 'ar', '➜'), el('span', '', loc(`jeder Stein ${spell(t.k)}`, `every stone ${spell(t.k)}`)));
    box.append(el('div', 'mq-cap', loc('vorher', 'before')), g, el('div', 'mq-cap', loc('Zaubersumme 0', 'magic sum 0')), spellEl);
    return box;
  }

  private editable(k: number): boolean {
    if (this.locked.has(k)) return false;
    return k === SUM ? this.t.kind === 'shift' : this.t.hidden.includes(k);
  }

  private answer(k: number): number {
    return k === SUM ? this.sum : this.t.square[k];
  }

  private value(k: number): number | null {
    return k === SUM || this.editable(k) ? this.num.value(k) : this.t.square[k];
  }

  private stepOf(k: number): FillStep {
    return fillSteps(this.t.hidden)!.find((s) => s.cell === k)!;
  }

  /** Fields in an order a careful player could fill them in. */
  private order(): number[] {
    const t = this.t;
    const ks = t.kind === 'missing' ? fillSteps(t.hidden)!.map((s) => s.cell) : [...t.hidden, SUM];
    return ks.filter((k) => this.editable(k));
  }

  /** Fields in reading order (the magic sum on top) for Tab. */
  private reading(): number[] {
    return [SUM, 0, 1, 2, 3, 4, 5, 6, 7, 8].filter((k) => this.editable(k));
  }

  private render(): void {
    this.slots.forEach((s, k) => {
      if (!s) return;
      const ed = this.editable(k);
      const v = this.value(k);
      s.innerHTML = v !== null ? numHtml(v) : this.num.entry[k] === MINUS ? '<span class="num neg">−</span>' : '<span class="q">?</span>';
      s.classList.toggle('open', ed);
      s.classList.toggle('given', !ed);
      s.classList.toggle('sel', k === this.num.sel);
      s.classList.toggle('hl', this.hl.has(k));
      s.classList.toggle('wrong', this.marks[k] === 'wrong');
      s.classList.toggle('right', this.marks[k] === 'right');
      if (s instanceof HTMLButtonElement) s.disabled = !this.enabled || !ed;
    });
    LINES.forEach((line, i) => {
      const vals = line.map((k) => this.value(k));
      const on = this.shown.has(i) && vals.every((v) => v !== null);
      const s = vals.reduce<number>((a, v) => a + (v ?? 0), 0);
      const b = this.badges[i];
      b.innerHTML = on ? numHtml(s) : '';
      b.classList.toggle('on', on);
      b.classList.toggle('good', on && s === this.sum);
      b.classList.toggle('bad', on && s !== this.sum);
    });
    this.mini.forEach((c, i) => c.classList.toggle('hl', this.miniHl.has(i)));
    this.gridEl.classList.toggle('off', !this.enabled);
  }

  private select(k: number): void {
    this.num.select(k);
    this.render();
  }

  private tap(k: number): void {
    if (this.enabled && this.editable(k)) this.select(k);
  }

  private edited(k: number): void {
    this.marks[k] = null;
    this.hl.clear();
    this.miniHl.clear();
    // a changed stone makes the sums of its lines out of date
    LINES.forEach((l, i) => {
      if (l.includes(k)) this.shown.delete(i);
    });
    this.render();
  }

  private step(d: number): void {
    const list = this.reading();
    if (!list.length) return;
    const i = list.indexOf(this.num.sel);
    this.select(list[i < 0 ? 0 : (i + d + list.length) % list.length]);
  }

  /** Arrow keys: the nearest field in that direction (the magic sum field sits above the middle column). */
  private move(dr: number, dc: number): void {
    const pos = (k: number) => (k === SUM ? [-1, 1] : [Math.floor(k / 3), k % 3]);
    const sel = this.num.sel;
    if (sel < 0) return this.step(1);
    const [r0, c0] = pos(sel);
    let best = -1;
    let bestD = Infinity;
    for (const k of this.reading()) {
      const [r, c] = pos(k);
      const along = (r - r0) * dr + (c - c0) * dc;
      if (k === sel || along <= 0) continue;
      const d = along + 2 * (Math.abs((r - r0) * dc) + Math.abs((c - c0) * dr));
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    if (best >= 0) this.select(best);
    else if (dr === 0) this.step(dc);
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    if (this.num.key(e)) return true;
    switch (e.code) {
      case 'Tab':
        this.step(e.shiftKey ? -1 : 1);
        return true;
      case 'ArrowLeft':
      case 'KeyA':
        this.move(0, -1);
        return true;
      case 'ArrowRight':
      case 'KeyD':
        this.move(0, 1);
        return true;
      case 'ArrowUp':
      case 'KeyW':
        this.move(-1, 0);
        return true;
      case 'ArrowDown':
      case 'KeyS':
        this.move(1, 0);
        return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.num.setEnabled(on);
    this.render();
  }

  evaluate(): EvalResult {
    this.mentors.hide();
    this.hl.clear();
    this.miniHl.clear();
    const todo = this.order();
    const empty = todo.filter((k) => this.value(k) === null);
    if (empty.length) {
      if (!empty.includes(this.num.sel)) this.select(empty[0]);
      else this.render();
      const n = empty.filter((k) => k !== SUM).length;
      const msg =
        n === 0
          ? loc('Die Zaubersumme fehlt noch.', 'The magic sum is still missing.')
          : n === 1
            ? loc('Ein Stein ist noch leer.', 'One stone is still empty.')
            : loc(`Noch ${n} Steine sind leer.`, `${n} stones are still empty.`);
      return { kind: 'incomplete', msg };
    }
    LINES.forEach((_, i) => this.shown.add(i));
    const wrong = todo.filter((k) => this.value(k) !== this.answer(k));
    if (!wrong.length) {
      for (const k of todo) this.marks[k] = 'right';
      this.num.sel = -1;
      this.render();
      audio.magic();
      const t = this.t;
      if (t.kind === 'missing')
        return { kind: 'ok', msg: loc('*Abrakadabra!* Alle acht Linien ergeben 0.', '*Abracadabra!* All eight lines add up to 0.') };
      const n = Math.abs(t.k);
      const add = Array(3).fill(spell(t.k)).join(' ');
      return {
        kind: 'ok',
        msg: loc(`*Simsalabim!* Alle acht Linien ergeben ${fmt(this.sum)}.`, `*Hocus pocus!* All eight lines add up to ${fmt(this.sum)}.`),
        explain: {
          text:
            t.k > 0
              ? loc(
                  `Jede Linie hat drei Steine, und jeder ist um ${n} größer geworden. Also wächst die Zaubersumme dreimal um ${n}: 0 ${add} = ${fmt(this.sum)}.`,
                  `Every line has three stones, and each of them grew by ${n}. So the magic sum grows by ${n} three times: 0 ${add} = ${fmt(this.sum)}.`,
                )
              : loc(
                  `Jede Linie hat drei Steine, und jeder ist um ${n} kleiner geworden. Also schrumpft die Zaubersumme dreimal um ${n}: 0 ${add} = ${fmt(this.sum)}.`,
                  `Every line has three stones, and each of them shrank by ${n}. So the magic sum shrinks by ${n} three times: 0 ${add} = ${fmt(this.sum)}.`,
                ),
        },
      };
    }
    for (const k of wrong) {
      this.marks[k] = 'wrong';
      restart(this.slots[k], 'shake');
    }
    // the first wrong field in calculation order (everything it depends on is right) is the one to fix
    this.select(wrong[0]);
    const n = wrong.filter((k) => k !== SUM).length;
    const head =
      n === 0
        ? loc('Die Zaubersumme stimmt noch nicht.', 'The magic sum is not right yet.')
        : n === 1
          ? loc('Der rote Stein stimmt noch nicht.', 'The red stone is not right yet.')
          : loc(`${n} Steine stimmen noch nicht (rot).`, `${n} stones are not right yet (red).`);
    return { kind: 'wrong', msg: this.mistake(wrong[0]) ?? head };
  }

  /** Typical mistakes: the sum of the other two instead of its opposite, the spell the wrong way round, the sign. */
  private mistake(k: number): Loc | null {
    const t = this.t;
    const x = this.value(k)!;
    const want = this.answer(k);
    if (t.kind === 'shift') {
      if (k === SUM) {
        if (x === t.k)
          return loc('Jede Linie hat *drei* Steine – und jeder davon hat sich verändert.', 'Every line has *three* stones – and each of them has changed.');
        if (x === 0) return loc('Die Steine haben sich verändert – also auch die Zaubersumme.', 'The stones have changed – so has the magic sum.');
      } else if (x === t.base[k] - t.k)
        return t.k > 0
          ? loc(`Oktavia hat ${t.k} *dazugelegt*, nicht weggenommen.`, `Oktavia *added* ${t.k}, she did not take it away.`)
          : loc(`Oktavia hat ${-t.k} *weggenommen*, nicht dazugelegt.`, `Oktavia *took away* ${-t.k}, she did not add it.`);
    } else {
      const [p, q] = this.stepOf(k)
        .line.filter((j) => j !== k)
        .map((j) => t.square[j]);
      if (p + q !== 0 && x === p + q)
        return loc(
          `Fast! ${T(p)} + ${T(q)} = ${fmt(p + q)}. Der fehlende Stein muss die Linie aber auf 0 bringen – er ist die *Gegenzahl* davon.`,
          `Almost! ${T(p)} + ${T(q)} = ${fmt(p + q)}. But the missing stone has to bring the line to 0 – it is the *opposite* of that.`,
        );
    }
    if (want !== 0 && x === -want) return loc('Fast – nur das *Vorzeichen* stimmt nicht.', 'Almost – only the *sign* is wrong.');
    return null;
  }

  private idea(): HintContent {
    this.mentors.hide();
    const t = this.t;
    if (t.kind === 'missing')
      return {
        text: loc(
          `Such eine Linie (Zeile, Spalte oder Diagonale), in der nur noch *ein* Stein fehlt. Zusammen müssen die drei Steine 0 ergeben – der fehlende ist also die *Gegenzahl* der Summe der beiden anderen. Zum Beispiel 3 + (${fmt(-1)}) = 2, also fehlt ${fmt(-2)}.`,
          `Look for a line (row, column or diagonal) in which only *one* stone is missing. Together the three stones must make 0 – so the missing one is the *opposite* of the sum of the other two. For example 3 + (${fmt(-1)}) = 2, so ${fmt(-2)} is missing.`,
        ),
      };
    const n = Math.abs(t.k);
    return {
      text:
        t.k > 0
          ? loc(
              `Jeder neue Stein ist der alte Stein + ${n}. Und die Zaubersumme? Jede Linie hat *drei* Steine, und jeder ist um ${n} größer geworden.`,
              `Every new stone is the old stone + ${n}. And the magic sum? Every line has *three* stones, and each of them grew by ${n}.`,
            )
          : loc(
              `Jeder neue Stein ist der alte Stein ${MINUS} ${n}. Und die Zaubersumme? Jede Linie hat *drei* Steine, und jeder ist um ${n} kleiner geworden.`,
              `Every new stone is the old stone ${MINUS} ${n}. And the magic sum? Every line has *three* stones, and each of them shrank by ${n}.`,
            ),
    };
  }

  /** Points at the first field that is still empty or wrong and what it is calculated from. */
  private tip(): HintContent {
    this.mentors.hide();
    const t = this.t;
    this.hl.clear();
    this.miniHl.clear();
    const k = this.order().find((j) => this.value(j) !== this.answer(j));
    if (k === undefined) return { text: loc('Alles stimmt – prüf den Zauber!', 'Everything is right – check the spell!') };
    let text: Loc;
    if (t.kind === 'shift' && k === SUM) {
      const add = Array(3).fill(spell(t.k)).join(' ');
      const n = Math.abs(t.k);
      text =
        t.k > 0
          ? loc(
              `Jede Linie hat drei Steine, und jeder ist um ${n} größer geworden. Die alte Zaubersumme war 0 – also: 0 ${add} = ?`,
              `Every line has three stones, and each of them grew by ${n}. The old magic sum was 0 – so: 0 ${add} = ?`,
            )
          : loc(
              `Jede Linie hat drei Steine, und jeder ist um ${n} kleiner geworden. Die alte Zaubersumme war 0 – also: 0 ${add} = ?`,
              `Every line has three stones, and each of them shrank by ${n}. The old magic sum was 0 – so: 0 ${add} = ?`,
            );
    } else if (t.kind === 'shift') {
      this.miniHl.add(k);
      const b = fmt(t.base[k]);
      text = loc(
        `Der markierte Stein war vor dem Zauber ${b} (blau). Rechne: ${b} ${spell(t.k)} = ?`,
        `Before the spell the marked stone was ${b} (blue). Work out: ${b} ${spell(t.k)} = ?`,
      );
    } else {
      const s = this.stepOf(k);
      const [p, q] = s.line.filter((j) => j !== k);
      this.hl.add(p).add(q);
      const eq = lineEq(t.square, s.line, k, this.sum);
      const calc = `${fmt(this.sum)} ${MINUS} ${T(t.square[p])} ${MINUS} ${T(t.square[q])} = ?`;
      text = loc(
        `Schau auf die blauen Steine: ${eq}. Der markierte Stein ist also ${calc}`,
        `Look at the blue stones: ${eq}. So the marked stone is ${calc}`,
      );
    }
    this.select(k);
    return { text };
  }

  async solve(): Promise<HintContent> {
    this.mentors.hide();
    this.hl.clear();
    this.miniHl.clear();
    const t = this.t;
    for (const k of this.order()) {
      this.marks[k] = 'right';
      if (this.value(k) === this.answer(k)) continue;
      this.num.set(k, this.answer(k));
      this.num.sel = k;
      this.render();
      restart(this.slots[k], 'pop');
      audio.click();
      await wait(0.35);
    }
    this.num.sel = -1;
    LINES.forEach((_, i) => this.shown.add(i));
    this.render();
    audio.magic();
    if (t.kind === 'missing') {
      const lines = fillSteps(t.hidden)!.map((s) => fillTerm(t.square, s, this.sum));
      return {
        text: loc(
          `In jeder Linie ist der fehlende Stein die Zaubersumme minus die beiden anderen:\n${lines.join('\n')}`,
          `In every line the missing stone is the magic sum minus the other two:\n${lines.join('\n')}`,
        ),
      };
    }
    const lines = t.hidden.map((k) => `${fmt(t.base[k])} ${spell(t.k)} = ${fmt(t.square[k])}`).join('\n');
    const add = `0 ${Array(3).fill(spell(t.k)).join(' ')} = ${fmt(this.sum)}`;
    return {
      text: loc(
        `Jeder Stein ${spell(t.k)}:\n${lines}\nZaubersumme: Jede Linie hat drei Steine, also ${add}`,
        `Every stone ${spell(t.k)}:\n${lines}\nMagic sum: every line has three stones, so ${add}`,
      ),
    };
  }

  /** Oktavia fills in one stone to show how it works (it stays filled in). */
  private async demo(k: number, line: readonly number[] | null): Promise<void> {
    this.hl = new Set(line?.filter((j) => j !== k));
    if (!line) this.miniHl.add(k);
    this.num.sel = k;
    this.render();
    await wait(0.9);
    this.locked.add(k);
    restart(this.slots[k], 'pop');
    audio.click();
    this.render();
    await wait(0.5);
    if (line) {
      this.shown.add(LINES.indexOf(line));
      audio.magic();
      this.render();
      await wait(0.5);
    }
    this.hl.clear();
    this.miniHl.clear();
    this.select(this.order()[0] ?? -1);
  }

  async intro(): Promise<void> {
    const { mentors, t } = this;
    if (t.kind === 'missing') {
      await mentors.say(
        'oktavia',
        loc(
          'Willkommen, kleiner Zyklop … In meinem Zauberquadrat ergeben die drei Steine jeder Zeile, jeder Spalte und beider Diagonalen zusammen *dieselbe* Zahl – die Zaubersumme. Bei mir ist sie 0. Sieh her …',
          'Welcome, little cyclops … In my magic square the three stones of every row, every column and both diagonals add up to the *same* number – the magic sum. Mine is 0. Watch …',
        ),
      );
      const s = fillSteps(t.hidden)![0];
      await this.demo(s.cell, s.line);
      const [p, q] = s.line.filter((j) => j !== s.cell).map((j) => t.square[j]);
      const eq = lineEq(t.square, s.line, s.cell, 0);
      const v = fmt(t.square[s.cell]);
      mentors.show(
        'oktavia',
        p + q === 0
          ? loc(
              `Hier fehlte nur ein Stein: ${eq}. Die beiden anderen ergeben schon 0, also fehlt die 0. Jetzt du – die anderen Steine!`,
              `Only one stone was missing here: ${eq}. The other two already make 0, so 0 is missing. Your turn – the other stones!`,
            )
          : loc(
              `Hier fehlte nur ein Stein: ${eq}. Die beiden anderen ergeben ${fmt(p + q)}, also fehlt die Gegenzahl: ${v}. Jetzt du – die anderen Steine!`,
              `Only one stone was missing here: ${eq}. The other two make ${fmt(p + q)}, so the opposite is missing: ${v}. Your turn – the other stones!`,
            ),
      );
    } else {
      const n = Math.abs(t.k);
      await mentors.say(
        'oktavia',
        t.k > 0
          ? loc(
              `Und nun ein Zauber: Ich lege auf *jeden* Stein ${n} dazu … Simsalabim! Ist das Quadrat noch magisch? Und wie groß ist jetzt die Zaubersumme?`,
              `And now a spell: I add ${n} to *every* stone … Hocus pocus! Is the square still magic? And how big is the magic sum now?`,
            )
          : loc(
              `Und nun ein Zauber: Ich nehme von *jedem* Stein ${n} weg … Simsalabim! Ist das Quadrat noch magisch? Und wie groß ist jetzt die Zaubersumme?`,
              `And now a spell: I take ${n} away from *every* stone … Hocus pocus! Is the square still magic? And how big is the magic sum now?`,
            ),
      );
      const k = t.hidden[0];
      await this.demo(k, null);
      const calc = `${fmt(t.base[k])} ${spell(t.k)} = ${fmt(t.square[k])}`;
      mentors.show(
        'oktavia',
        loc(`Aus ${fmt(t.base[k])} wurde ${calc}. Jetzt du – und vergiss die Zaubersumme nicht!`, `${fmt(t.base[k])} became ${calc}. Your turn – and don’t forget the magic sum!`),
      );
    }
  }
}

/** Why a + b ≠ v: the sign, or walk it on the number line. */
function addMistake(a: number, b: number, v: number): Loc {
  if (a + b !== 0 && v === -(a + b)) return sumSignMistake(a, b);
  const add = `${T(a)} + ${T(b)}`;
  const n = Math.abs(b);
  if (!n) return loc(`${add} ergibt nicht ${fmt(v)}.`, `${add} does not make ${fmt(v)}.`);
  return loc(
    `${add} ergibt nicht ${fmt(v)}. Starte auf der Zahlengeraden bei ${fmt(a)} und gehe ${n} ${stepWord(n).de} nach ${dirWord(b).de}.`,
    `${add} does not make ${fmt(v)}. Start at ${fmt(a)} on the number line and walk ${n} ${stepWord(n).en} to ${dirWord(b).en}.`,
  );
}

/** a + b as a walk on the number line: start at a, |b| steps to the right or left. */
function walkHint(a: number, b: number): HintContent {
  const n = Math.abs(b);
  // at least 14 units, so that a short walk is not drawn huge
  let lo = Math.min(a, a + b) - 1;
  let hi = Math.max(a, a + b) + 1;
  while (hi - lo < 14) {
    lo--;
    if (hi - lo < 14) hi++;
  }
  return {
    text: loc(
      `Geh es auf der Zahlengeraden: Start bei ${fmt(a)}, dann ${n} ${stepWord(n).de} nach ${dirWord(b).de}. Wo landest du?`,
      `Walk it on the number line: start at ${fmt(a)}, then ${n} ${stepWord(n).en} to ${dirWord(b).en}. Where do you end up?`,
    ),
    svg: numberLineSvg(lo, hi, [{ v: a }], [{ from: a, to: a + b }]),
  };
}

/** Oktavia's sum: tap two numbers and enter their sum – they merge into one. Opposite numbers vanish. */
class CleverTask implements PanelTask {
  readonly task = loc(
    'Madame Oktavias Rechenzauber: Zähle alle Zahlen zusammen – aber *geschickt*! Tippe zwei Zahlen an und gib ein, was sie zusammen ergeben.',
    'Madame Oktavia’s sum spell: add up all the numbers – but *cleverly*! Tap two numbers and enter what they make together.',
  );
  readonly checkLabel = loc('Zusammenzaubern', 'Merge them');
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.tip()];
  private nums: number[];
  /** Selected numbers (indices), in the order they were tapped. */
  private sel: number[] = [];
  private focus = 0;
  private kbd = false;
  private hl = new Set<number>();
  private wrongEq = false;
  private enabled = true;
  private readonly num = new NumEntry(1, () => this.edited());
  private readonly termEl = el('div', 'mq-term');
  private readonly tokensEl = el('div', 'mq-tokens');
  private readonly eqEl = el('div', 'mq-eq');
  private tokens: HTMLButtonElement[] = [];

  constructor(
    private mentors: Mentors,
    private t: CleverData,
  ) {
    this.nums = [...t.nums];
    this.num.select(0);
  }

  mount(content: HTMLElement): void {
    this.mentors.hide();
    const layout = el('div', 'mq-layout');
    const bowl = el('div', 'mq-bowl');
    bowl.append(this.termEl, this.tokensEl, this.eqEl);
    layout.append(bowl, this.num.pad);
    content.append(layout, this.mentors.npc.el, this.mentors.pi.el);
    this.build();
  }

  /** New number tokens (after a merge). */
  private build(): void {
    this.tokens = this.nums.map((v, i) => {
      const b = button(null, () => this.tapToken(i), 'mq-token');
      b.innerHTML = numHtml(v);
      return b;
    });
    this.tokensEl.replaceChildren(...this.tokens);
    this.render();
  }

  private render(): void {
    const n = this.nums.length;
    // at the end the whole sum with its result
    this.termEl.innerHTML = termHtml(nbspMath(`${sumTerm(n > 1 ? this.nums : this.t.nums)} = ${n > 1 ? '?' : fmt(this.nums[0])}`));
    this.tokens.forEach((b, i) => {
      b.classList.toggle('sel', this.sel.includes(i));
      b.classList.toggle('focus', this.kbd && i === this.focus && this.enabled && n > 1);
      b.classList.toggle('hl', this.hl.has(i));
      b.disabled = !this.enabled || n < 2;
    });
    const slot = (i: number | undefined) =>
      i === undefined ? '<span class="slot"><span class="q">?</span></span>' : `<span class="slot set">${numHtml(this.nums[i])}</span>`;
    const v = this.num.value(0);
    const ans = v !== null ? numHtml(v) : this.num.entry[0] === MINUS ? '<span class="num neg">−</span>' : '<span class="q">?</span>';
    this.eqEl.innerHTML = `${slot(this.sel[0])}<span class="op">+</span>${slot(this.sel[1])}<span class="op">=</span><span class="slot ans${this.wrongEq ? ' wrong' : ''}">${ans}</span>`;
    this.eqEl.classList.toggle('off', !this.enabled);
    this.eqEl.classList.toggle('gone', n < 2);
  }

  private tapToken(i: number): void {
    if (!this.enabled) return;
    this.kbd = false;
    this.focus = i;
    this.toggle(i);
  }

  /** Select or deselect a number; a third one replaces the second. A new pair needs a new answer. */
  private toggle(i: number): void {
    const at = this.sel.indexOf(i);
    if (at >= 0 || this.sel.length === 2) this.num.entry[0] = '';
    if (at >= 0) this.sel.splice(at, 1);
    else if (this.sel.length < 2) this.sel.push(i);
    else this.sel[1] = i;
    this.num.select(0);
    this.wrongEq = false;
    this.hl.clear();
    this.render();
  }

  private edited(): void {
    this.wrongEq = false;
    this.render();
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled || this.nums.length < 2) return false;
    if (this.num.key(e)) return true;
    const n = this.nums.length;
    const moveFocus = (d: number) => {
      if (this.kbd) this.focus = (this.focus + d + n) % n;
      this.kbd = true;
      this.render();
    };
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        moveFocus(-1);
        return true;
      case 'ArrowRight':
      case 'KeyD':
        moveFocus(1);
        return true;
      case 'Tab':
        moveFocus(e.shiftKey ? -1 : 1);
        return true;
      case 'Space':
        this.kbd = true;
        audio.click();
        this.toggle(this.focus);
        return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.num.setEnabled(on);
    this.render();
  }

  /** The next handy pair (opposite numbers first, then round sums), else simply the first two numbers. */
  private bestPair(): [number, number] {
    const { pairs } = cleverPairs(this.nums);
    if (!pairs.length) return [0, 1];
    const [a, b] = pairs[0];
    const i = this.nums.indexOf(a);
    return [i, this.nums.findIndex((v, j) => v === b && j !== i)];
  }

  /** The second number flies onto the first and they become their sum; a 0 vanishes (adding 0 changes nothing). */
  private async merge(i: number, j: number): Promise<void> {
    const ti = this.tokens[i];
    const tj = this.tokens[j];
    const ri = ti.getBoundingClientRect();
    const rj = tj.getBoundingClientRect();
    tj.style.transform = `translate(${ri.left - rj.left}px, ${ri.top - rj.top}px) scale(0.5)`;
    tj.style.opacity = '0';
    audio.magic();
    await wait(0.4);
    const s = this.nums[i] + this.nums[j];
    const at = j < i ? i - 1 : i;
    this.nums[i] = s;
    this.nums.splice(j, 1);
    this.sel = [];
    this.num.entry[0] = '';
    this.num.select(0);
    this.focus = at;
    this.build();
    restart(this.tokens[at], 'pop');
    if (s === 0 && this.nums.length > 1) {
      await wait(0.6);
      this.tokens[at].classList.add('puff');
      audio.bubbles(4);
      await wait(0.5);
      this.nums.splice(at, 1);
      this.focus = Math.min(at, this.nums.length - 1);
      this.build();
    }
  }

  async evaluate(): Promise<EvalResult> {
    this.mentors.hide();
    this.hl.clear();
    if (this.sel.length < 2) {
      this.render();
      return { kind: 'incomplete', msg: loc('Tippe zwei Zahlen an, die du zusammenzählen willst.', 'Tap two numbers you want to add.') };
    }
    const [i, j] = this.sel;
    const a = this.nums[i];
    const b = this.nums[j];
    const v = this.num.value(0);
    if (v === null) return { kind: 'incomplete', msg: loc(`Gib ein, was ${T(a)} + ${T(b)} ergibt.`, `Enter what ${T(a)} + ${T(b)} makes.`) };
    if (v !== a + b) {
      this.wrongEq = true;
      // the next digit starts a new answer
      this.num.select(0);
      this.render();
      restart(this.eqEl, 'shake');
      return { kind: 'wrong', msg: addMistake(a, b, v) };
    }
    const handyLeft = cleverPairs(this.nums).pairs.length > 0;
    await this.merge(i, j);
    if (this.nums.length > 1)
      return {
        kind: 'progress',
        msg:
          mergeComment(a, b) ??
          (handyLeft && !isClever(a, b)
            ? loc('Richtig! Noch bequemer wird es mit Gegenzahlen oder runden Summen zuerst.', 'Right! It gets even easier with opposite numbers or round sums first.')
            : loc(`Richtig: ${T(a)} + ${T(b)} = ${fmt(a + b)}.`, `Right: ${T(a)} + ${T(b)} = ${fmt(a + b)}.`)),
      };
    return {
      kind: 'ok',
      msg: loc(`*Abrakadabra!* Alles zusammen ergibt ${fmt(this.nums[0])}.`, `*Abracadabra!* Altogether that makes ${fmt(this.nums[0])}.`),
      explain: { text: cleverExplain(this.t.nums) },
    };
  }

  private idea(): HintContent {
    this.mentors.hide();
    return {
      text: loc(
        `Beim Addieren darfst du die Reihenfolge ändern und zusammenfassen, was du willst. Such zuerst *bequeme Paare*: Gegenzahlen ergeben 0, und manche Paare ergeben eine runde Zahl wie 10 oder ${fmt(-20)}.`,
        `When adding you may change the order and combine whatever you like. Look for *handy pairs* first: opposite numbers make 0, and some pairs make a round number like 10 or ${fmt(-20)}.`,
      ),
    };
  }

  private tip(): HintContent {
    this.mentors.hide();
    if (this.sel.length === 2) {
      const [a, b] = this.sel.map((i) => this.nums[i]);
      const v = this.num.value(0);
      if (v !== null && v !== a + b) return walkHint(a, b);
    }
    const [i, j] = this.bestPair();
    const a = this.nums[i];
    const b = this.nums[j];
    this.hl = new Set([i, j]);
    this.render();
    const text =
      a + b === 0
        ? loc(`Schau dir ${fmt(a)} und ${fmt(b)} an (blau): Das sind *Gegenzahlen*. Was ergeben sie zusammen?`, `Look at ${fmt(a)} and ${fmt(b)} (blue): they are *opposite numbers*. What do they make together?`)
        : isClever(a, b)
          ? loc(
              `${fmt(a)} und ${fmt(b)} (blau) ergeben zusammen eine *runde* Zahl. Tippe beide an und rechne ${T(a)} + ${T(b)}.`,
              `${fmt(a)} and ${fmt(b)} (blue) make a *round* number together. Tap both and work out ${T(a)} + ${T(b)}.`,
            )
          : loc(`Bequeme Paare gibt es keine mehr – rechne einfach ${T(a)} + ${T(b)} (blau).`, `There are no handy pairs left – simply work out ${T(a)} + ${T(b)} (blue).`);
    return { text };
  }

  async solve(): Promise<HintContent> {
    this.mentors.hide();
    this.hl.clear();
    const lines: string[] = [];
    while (this.nums.length > 1) {
      const [i, j] = this.bestPair();
      const a = this.nums[i];
      const b = this.nums[j];
      this.sel = [i, j];
      this.num.set(0, a + b);
      this.wrongEq = false;
      this.render();
      await wait(0.7);
      await this.merge(i, j);
      lines.push(`${T(a)} + ${T(b)} = ${fmt(a + b)}`);
    }
    this.render();
    return { text: loc(`Erst die bequemen Paare, dann der Rest:\n${lines.join('\n')}`, `Handy pairs first, then the rest:\n${lines.join('\n')}`) };
  }

  async intro(): Promise<void> {
    const { mentors } = this;
    await mentors.say(
      'oktavia',
      loc(
        'Zum Schluss mein Lieblingszauber: Zähle alle Zahlen zusammen! Tippe zwei Zahlen an und gib ein, was sie ergeben – dann verschmelzen sie zu einer. Sieh her …',
        'Finally, my favourite spell: add up all the numbers! Tap two numbers and enter what they make – then they melt into one. Watch …',
      ),
    );
    const [i, j] = this.bestPair();
    const a = this.nums[i];
    const b = this.nums[j];
    this.sel = [i];
    this.render();
    await wait(0.6);
    this.sel = [i, j];
    this.render();
    await wait(0.8);
    this.num.set(0, a + b);
    this.render();
    await wait(0.8);
    await this.merge(i, j);
    mentors.show(
      'oktavia',
      loc(
        `${T(a)} + ${T(b)} = 0 – *Gegenzahlen* heben sich auf, puff! Beim Addieren darfst du die Reihenfolge frei wählen. Such dir die bequemen Paare zuerst. Jetzt du!`,
        `${T(a)} + ${T(b)} = 0 – *opposite numbers* cancel out, poof! When adding you may choose any order. Pick the handy pairs first. Your turn!`,
      ),
    );
  }
}
