import { loc, type Loc } from '../loc';
import { audio } from '../audio';
import { tr } from '../i18n';
import type { Rng } from '../math/rng';
import { fmt } from '../math/integers';
import {
  STATEMENTS,
  compare,
  firstDisorder,
  genComparePairs,
  genDistinct,
  isSortedAsc,
  isSortedByAbs,
  pickStatement,
  type Cmp,
  type Statement,
} from '../math/ordering';
import { button, clear, el, numHtml } from '../ui/dom';
import { numberLineSvg, type HintContent, type PuzzleCtx, type PuzzleResult } from './common';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask, type TaskApi } from './panelPuzzle';

export interface OrderOpts {
  rng: Rng;
  /** The numbers carved into the stepping stones (round 1 sorts exactly these). */
  stoneNumbers: number[];
  startRound?: number;
  onProgress?: (nextRound: number) => void;
}

export function runOrderPuzzle(ctx: PuzzleCtx, opts: OrderOpts): Promise<PuzzleResult> {
  const { rng } = opts;
  const usedStatements = new Set<number>();
  const rounds: PanelRound[] = [
    { make: (v) => new SortTask(v ? genDistinct(rng, 6, -12, 12, { minNeg: 3 }) : opts.stoneNumbers, 'asc') },
    { make: () => new CompareTask(genComparePairs(rng, 4)) },
    { make: () => new SortTask(genDistinct(rng, 5, -9, 9, { minNeg: 2, distinctAbs: true }), 'abs') },
    {
      make: () => {
        const i = pickStatement(rng, usedStatements);
        usedStatements.add(i);
        return new StatementTask(STATEMENTS[i]);
      },
    },
  ];
  return runPanelPuzzle(ctx, {
    title: loc('Die Tafel der Ordnung', 'The Tablet of Order'),
    width: 860,
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
  });
}

const absText = (v: number) => `|${fmt(v)}|`;

/** Number line range that shows all values (and zero) with a margin. */
function rangeOf(values: number[]): [number, number] {
  return [Math.min(0, ...values) - 1, Math.max(0, ...values) + 1];
}

// ---------------------------------------------------------------------------
// Sorting (ascending or by absolute value)

class SortTask implements PanelTask {
  readonly task: Loc;
  readonly hints: (() => HintContent)[];
  private arr: number[];
  private tiles = new Map<number, HTMLElement>();
  private row = el('div', 'tiles sortable');
  private sel = -1;
  private focus = 0;
  private picked = false;
  private kbd = false;
  private enabled = true;
  private marks = new Map<number, 'wrong' | 'right'>();
  private cleanupDrag: (() => void) | null = null;

  constructor(
    nums: number[],
    private mode: 'asc' | 'abs',
  ) {
    this.arr = [...nums];
    this.task =
      mode === 'asc'
        ? loc(
            'Ordne die Steine: links die *kleinste* Zahl, rechts die *größte*.\nTippe zwei Steine an, um sie zu tauschen – oder zieh sie an ihren Platz.',
            'Order the stones: the *smallest* number on the left, the *largest* on the right.\nTap two stones to swap them – or drag them into place.',
          )
        : loc(
            'Jetzt nach dem *Betrag* ordnen: links der kleinste Abstand zur Null, rechts der größte.',
            'Now order by *absolute value*: the smallest distance from zero on the left, the largest on the right.',
          );
    this.hints = mode === 'asc' ? [() => this.ascIdea(), () => this.pairHint()] : [() => this.absIdea(), () => this.pairHint()];
  }

  private sortKey = (v: number) => (this.mode === 'abs' ? Math.abs(v) : v);

  private sorted(): boolean {
    return this.mode === 'abs' ? isSortedByAbs(this.arr) : isSortedAsc(this.arr);
  }

  private chain(): string {
    // A long chain may wrap, but only after a "<".
    return this.arr.map((v) => (this.mode === 'abs' ? absText(v) : fmt(v))).join('\u00a0< ');
  }

  mount(content: HTMLElement): void {
    for (const v of this.arr) {
      const t = el('div', 'tile');
      t.innerHTML = `<span class="val">${fmt(v)}</span>`;
      t.addEventListener('pointerdown', (e) => this.onDown(e, v));
      this.tiles.set(v, t);
    }
    const scale = el('div', 'tile-scale');
    scale.append(
      el('span', '', this.mode === 'asc' ? loc('◀ kleinste', '◀ smallest') : loc('◀ kleinster Betrag', '◀ smallest abs. value')),
      el('span', '', this.mode === 'asc' ? loc('größte ▶', 'largest ▶') : loc('größter Betrag ▶', 'largest abs. value ▶')),
    );
    content.append(this.row, scale);
    this.render();
  }

  private render(): void {
    clear(this.row);
    this.arr.forEach((v, i) => {
      if (i > 0) this.row.append(el('span', 'lt-sep', this.mode === 'asc' ? '<' : '·'));
      const t = this.tiles.get(v)!;
      t.className = 'tile';
      if (i === this.sel) t.classList.add('sel');
      if (this.kbd && i === this.focus) t.classList.add('focus');
      const m = this.marks.get(v);
      if (m) t.classList.add(m);
      this.row.append(t);
    });
  }

  private changed(): void {
    this.marks.clear();
    this.render();
  }

  private swap(i: number, j: number): void {
    [this.arr[i], this.arr[j]] = [this.arr[j], this.arr[i]];
    audio.click();
    this.changed();
  }

  private tap(i: number): void {
    if (this.sel === -1) this.sel = i;
    else if (this.sel === i) this.sel = -1;
    else {
      const s = this.sel;
      this.sel = -1;
      this.swap(s, i);
      return;
    }
    audio.click();
    this.render();
  }

  private onDown(e: PointerEvent, value: number): void {
    if (!this.enabled || e.button > 0) return;
    e.preventDefault();
    this.kbd = false;
    const tile = this.tiles.get(value)!;
    const sx = e.clientX;
    const sy = e.clientY;
    let ghost: HTMLElement | null = null;
    const rect = tile.getBoundingClientRect();
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 10) return;
        this.sel = -1;
        ghost = tile.cloneNode(true) as HTMLElement;
        ghost.className = 'tile ghost';
        ghost.style.width = `${rect.width}px`;
        document.body.append(ghost);
        tile.classList.add('dragging');
        this.marks.clear();
      }
      ghost.style.left = `${ev.clientX - rect.width / 2}px`;
      ghost.style.top = `${ev.clientY - rect.height / 2}px`;
      const target = this.slotAt(ev.clientX, ev.clientY);
      const cur = this.arr.indexOf(value);
      if (target !== -1 && target !== cur) {
        this.arr.splice(cur, 1);
        this.arr.splice(target, 0, value);
        audio.click();
        this.render();
      }
      tile.classList.add('dragging');
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      this.cleanupDrag?.();
      if (ghost) {
        ghost.remove();
        this.render();
      } else if (this.enabled) this.tap(this.arr.indexOf(value));
    };
    this.cleanupDrag = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      ghost?.remove();
      this.cleanupDrag = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  /** Index of the tile nearest to the pointer (rows weigh more than columns). */
  private slotAt(x: number, y: number): number {
    let best = -1;
    let bestD = Infinity;
    this.arr.forEach((v, i) => {
      const r = this.tiles.get(v)!.getBoundingClientRect();
      const d = Math.abs(x - (r.left + r.width / 2)) + 2 * Math.abs(y - (r.top + r.height / 2));
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return bestD < 200 ? best : -1;
  }

  key(e: KeyboardEvent): boolean {
    const n = this.arr.length;
    const left = e.code === 'ArrowLeft' || e.code === 'KeyA';
    const right = e.code === 'ArrowRight' || e.code === 'KeyD';
    if (left || right) {
      const d = left ? -1 : 1;
      const next = Math.max(0, Math.min(n - 1, this.focus + d));
      if (!this.kbd) {
        this.kbd = true;
        this.render();
        return true;
      }
      if (this.picked && next !== this.focus) {
        this.swap(this.focus, next);
        this.sel = next;
      }
      this.focus = next;
      this.render();
      return true;
    }
    if (e.code === 'Space' || e.code === 'KeyE') {
      this.kbd = true;
      this.picked = !this.picked;
      this.sel = this.picked ? this.focus : -1;
      audio.click();
      this.render();
      return true;
    }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      this.picked = false;
      this.sel = -1;
      this.render();
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.cleanupDrag?.();
      this.sel = -1;
      this.picked = false;
      this.render();
    }
  }

  evaluate(): EvalResult {
    if (this.sorted()) {
      for (const v of this.arr) this.marks.set(v, 'right');
      this.render();
      return { kind: 'ok', msg: loc(`Richtig: ${this.chain()}`, `Correct: ${this.chain()}`) };
    }
    return { kind: 'wrong', msg: loc('Die Reihenfolge stimmt noch nicht.', 'The order is not right yet.') };
  }

  private ascIdea(): HintContent {
    return {
      text: loc(
        'Stell dir die Zahlengerade vor: Ganz links steht die kleinste Zahl. Negative Zahlen liegen links von der Null – und je weiter eine negative Zahl von der Null weg ist, desto *kleiner* ist sie.',
        'Picture the number line: the smallest number is furthest left. Negative numbers lie left of zero – and the further a negative number is from zero, the *smaller* it is.',
      ),
    };
  }

  private absIdea(): HintContent {
    return {
      text: loc(
        `Der Betrag ist der *Abstand zur Null*. Das Vorzeichen spielt dabei keine Rolle: ${absText(-6)} = 6 und |6| = 6.`,
        `The absolute value is the *distance from zero*. The sign does not matter: ${absText(-6)} = 6 and |6| = 6.`,
      ),
    };
  }

  /** Points at the first pair that is in the wrong order. */
  private pairHint(): HintContent {
    const i = firstDisorder(this.arr, this.sortKey);
    if (i < 0)
      return { text: loc('Sieht gut aus! Drück auf *Prüfen*.', 'Looks good! Press *Check*.') };
    const a = this.arr[i];
    const b = this.arr[i + 1];
    this.marks.clear();
    this.marks.set(a, 'wrong').set(b, 'wrong');
    this.render();
    const [lo, hi] = rangeOf([a, b]);
    if (this.mode === 'asc') {
      return {
        text: loc(
          `Schau dir ${fmt(a)} und ${fmt(b)} an: Welche der beiden Zahlen liegt auf der Zahlengeraden weiter links?`,
          `Look at ${fmt(a)} and ${fmt(b)}: which of the two lies further left on the number line?`,
        ),
        svg: numberLineSvg(lo, hi, [{ v: a }, { v: b }]),
      };
    }
    return {
      text: loc(
        `Schau dir ${fmt(a)} und ${fmt(b)} an: ${absText(a)} = ${Math.abs(a)} und ${absText(b)} = ${Math.abs(b)}. Welche Zahl ist näher an der Null?`,
        `Look at ${fmt(a)} and ${fmt(b)}: ${absText(a)} = ${Math.abs(a)} and ${absText(b)} = ${Math.abs(b)}. Which number is closer to zero?`,
      ),
      svg: numberLineSvg(lo, hi, [{ v: a }, { v: b }], [
        { from: 0, to: a },
        { from: 0, to: b },
      ]),
    };
  }

  solve(): HintContent {
    this.arr.sort((a, b) => this.sortKey(a) - this.sortKey(b));
    this.marks.clear();
    for (const v of this.arr) this.marks.set(v, 'right');
    this.sel = -1;
    this.render();
    const [lo, hi] = rangeOf(this.arr);
    const svg = numberLineSvg(lo, hi, this.arr.map((v) => ({ v })));
    if (this.mode === 'asc')
      return {
        text: loc(
          `Auf der Zahlengeraden von links nach rechts gelesen:\n${this.chain()}`,
          `Read the number line from left to right:\n${this.chain()}`,
        ),
        svg,
      };
    const list = this.arr.map((v) => `${absText(v)} = ${Math.abs(v)}`).join(',  ');
    return {
      text: loc(`Die Abstände zur Null: ${list}.\nAlso: ${this.chain()}`, `The distances from zero: ${list}.\nSo: ${this.chain()}`),
      svg,
    };
  }

  dispose(): void {
    this.cleanupDrag?.();
  }
}

// ---------------------------------------------------------------------------
// Comparing pairs with < and >

class CompareTask implements PanelTask {
  readonly task = loc(
    'Setze das richtige Zeichen: *<* oder *>*. Tippe auf das Kästchen in der Mitte.',
    'Put in the right sign: *<* or *>*. Tap the box in the middle.',
  );
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.pairHint()];
  private syms: (Cmp | null)[];
  private pairEls: HTMLElement[] = [];
  private btns: HTMLButtonElement[] = [];
  private focus = 0;
  private kbd = false;
  private marks: ('wrong' | 'right' | null)[];

  constructor(private pairs: [number, number][]) {
    this.syms = pairs.map(() => null);
    this.marks = pairs.map(() => null);
  }

  mount(content: HTMLElement): void {
    const grid = el('div', 'pairs');
    this.pairs.forEach(([a, b], i) => {
      const p = el('div', 'pair');
      const btn = button('?', () => this.toggle(i), 'cmp-btn');
      p.append(el('span', '', undefined), btn, el('span', ''));
      (p.firstChild as HTMLElement).innerHTML = numHtml(a);
      (p.lastChild as HTMLElement).innerHTML = numHtml(b);
      this.pairEls.push(p);
      this.btns.push(btn);
      grid.append(p);
    });
    content.append(grid);
    this.render();
  }

  private render(): void {
    this.pairs.forEach((_, i) => {
      const s = this.syms[i];
      this.btns[i].textContent = s ?? '?';
      this.btns[i].classList.toggle('set', s !== null);
      const p = this.pairEls[i];
      p.className = 'pair' + (this.marks[i] ? ' ' + this.marks[i] : '') + (this.kbd && i === this.focus ? ' focus' : '');
    });
  }

  private set(i: number, s: Cmp): void {
    this.syms[i] = s;
    this.marks = this.marks.map(() => null);
    this.render();
  }

  private toggle(i: number): void {
    this.focus = i;
    this.set(i, this.syms[i] === '<' ? '>' : '<');
  }

  key(e: KeyboardEvent): boolean {
    const n = this.pairs.length;
    const cols = n > 1 && this.pairEls[1].offsetTop === this.pairEls[0].offsetTop ? 2 : 1;
    let d = 0;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') d = -1;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') d = 1;
    if (e.code === 'ArrowUp' || e.code === 'KeyW') d = -cols;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') d = cols;
    if (d) {
      if (this.kbd) this.focus = Math.max(0, Math.min(n - 1, this.focus + d));
      this.kbd = true;
      this.render();
      return true;
    }
    if (e.key === '<' || e.key === ',') {
      this.kbd = true;
      audio.click();
      this.set(this.focus, '<');
      return true;
    }
    if (e.key === '>' || e.key === '.') {
      this.kbd = true;
      audio.click();
      this.set(this.focus, '>');
      return true;
    }
    if (e.code === 'Space' || e.code === 'KeyE') {
      this.kbd = true;
      audio.click();
      this.toggle(this.focus);
      return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.btns.forEach((b) => (b.disabled = !on));
  }

  private wrongIdx(): number[] {
    return this.pairs.map(([a, b], i) => (this.syms[i] === compare(a, b) ? -1 : i)).filter((i) => i >= 0);
  }

  evaluate(): EvalResult {
    if (this.syms.some((s) => s === null))
      return { kind: 'incomplete', msg: loc('Setze zuerst bei jedem Paar ein Zeichen.', 'First put a sign between every pair.') };
    const wrong = this.wrongIdx();
    if (!wrong.length) {
      this.marks = this.marks.map(() => 'right');
      this.render();
      return { kind: 'ok' };
    }
    const n = wrong.length;
    return {
      kind: 'wrong',
      msg: n === 1 ? loc('Ein Zeichen stimmt noch nicht.', 'One sign is not right yet.') : loc(`${n} Zeichen stimmen noch nicht.`, `${n} signs are not right yet.`),
    };
  }

  private idea(): HintContent {
    return {
      text: loc(
        `Die Spitze des Zeichens zeigt immer zur *kleineren* Zahl. Und kleiner ist die Zahl, die auf der Zahlengeraden weiter *links* liegt – zum Beispiel ${fmt(-5)} < 2.`,
        `The tip of the sign always points to the *smaller* number. And the smaller number is the one further *left* on the number line – for example ${fmt(-5)} < 2.`,
      ),
    };
  }

  private pairHint(): HintContent {
    const wrong = this.wrongIdx();
    const i = wrong.length ? wrong[0] : 0;
    const [a, b] = this.pairs[i];
    this.marks = this.marks.map((_, j) => (j === i ? 'wrong' : null));
    this.render();
    const [lo, hi] = rangeOf([a, b]);
    return {
      text: loc(
        `Schau dir ${fmt(a)} ☐ ${fmt(b)} an: ${fmt(Math.min(a, b))} liegt weiter links als ${fmt(Math.max(a, b))}. Welche Zahl ist also die kleinere?`,
        `Look at ${fmt(a)} ☐ ${fmt(b)}: ${fmt(Math.min(a, b))} lies further left than ${fmt(Math.max(a, b))}. So which number is smaller?`,
      ),
      svg: numberLineSvg(lo, hi, [{ v: a }, { v: b }]),
    };
  }

  solve(): HintContent {
    this.syms = this.pairs.map(([a, b]) => compare(a, b) as Cmp);
    this.marks = this.marks.map(() => 'right');
    this.render();
    const lines = this.pairs.map(([a, b]) => {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const s = compare(a, b);
      return {
        de: `${fmt(a)} ${s} ${fmt(b)}, denn ${fmt(lo)} liegt links von ${fmt(hi)}.`,
        en: `${fmt(a)} ${s} ${fmt(b)}, because ${fmt(lo)} lies left of ${fmt(hi)}.`,
      };
    });
    return {
      text: loc('\n' + lines.map((l) => l.de).join('\n'), '\n' + lines.map((l) => l.en).join('\n')),
    };
  }
}

// ---------------------------------------------------------------------------
// True or false? (+ counterexample)

class StatementTask implements PanelTask {
  readonly task = loc('Stimmt die Behauptung, die in die Tafel geritzt ist?', 'Is the claim carved into the tablet true?');
  readonly hideCheck = true;
  readonly hints: (() => HintContent)[] = [
    () =>
      this.stage === 'truth'
        ? {
            text: loc(
              'Probier ein paar Beispiele aus – mit positiven *und* negativen Zahlen. Ein einziges Beispiel, bei dem es nicht klappt, reicht: Dann ist die Behauptung falsch.',
              'Try a few examples – with positive *and* negative numbers. A single example where it fails is enough: then the claim is false.',
            ),
          }
        : {
            text: loc(
              'Ein Gegenbeispiel ist ein Beispiel, bei dem die Behauptung *nicht* stimmt.',
              'A counterexample is an example for which the claim is *not* true.',
            ),
          },
    () =>
      this.stage === 'truth'
        ? {
            text: loc('Denk an die Zahlengerade – und vergiss die Null nicht!', 'Think of the number line – and do not forget zero!'),
            svg: numberLineSvg(-6, 6, []),
          }
        : {
            text: loc(
              'Prüfe jedes Beispiel einzeln: Passt es zur Behauptung – oder widerspricht es ihr?',
              'Check each example on its own: does it fit the claim – or contradict it?',
            ),
          },
  ];
  private stage: 'truth' | 'counter' = 'truth';
  private answer: boolean | null = null;
  private pick: number | null = null;
  private truthBtns: HTMLButtonElement[] = [];
  private counterBtns: HTMLButtonElement[] = [];
  private counterBox = el('div', 'counter hidden');
  private ruled = new Set<number>();
  private api: TaskApi | null = null;

  constructor(private st: Statement) {}

  mount(content: HTMLElement, api: TaskApi): void {
    this.api = api;
    const box = el('div', 'statement', this.st.text, true);
    const row = el('div', 'choice-row');
    const yes = button(loc('✔ Stimmt', '✔ True'), () => this.choose(true), 'btn green');
    const no = button(loc('✘ Stimmt nicht', '✘ False'), () => this.choose(false), 'btn');
    this.truthBtns = [yes, no];
    row.append(yes, no);
    content.append(box, row, this.counterBox);
  }

  private choose(v: boolean): void {
    if (!this.api?.accepting || this.stage !== 'truth') return;
    this.answer = v;
    this.truthBtns.forEach((b, i) => b.classList.toggle('sel', (i === 0) === v));
    this.api.submit();
  }

  private showCounter(): void {
    const c = this.st.counter!;
    clear(this.counterBox);
    this.counterBox.classList.remove('hidden');
    this.counterBox.append(
      el('div', 'panel-task', loc('Welches Beispiel *widerlegt* die Behauptung?', 'Which example *disproves* the claim?'), true),
    );
    const row = el('div', 'choice-row column');
    this.counterBtns = c.options.map((o, i) => {
      const b = button(o, () => this.choosePick(i), 'btn ghost');
      row.append(b);
      return b;
    });
    this.counterBox.append(row);
  }

  private choosePick(i: number): void {
    if (!this.api?.accepting || this.stage !== 'counter' || this.ruled.has(i)) return;
    this.pick = i;
    this.counterBtns.forEach((b, j) => b.classList.toggle('sel', j === i));
    this.api.submit();
  }

  key(e: KeyboardEvent): boolean {
    const d = /^(Digit|Numpad)([1-9])$/.exec(e.code);
    if (!d) return false;
    const i = Number(d[2]) - 1;
    if (this.stage === 'truth' && i < 2) this.choose(i === 0);
    else if (this.stage === 'counter' && i < this.counterBtns.length) this.choosePick(i);
    else return false;
    audio.click();
    return true;
  }

  setEnabled(on: boolean): void {
    this.truthBtns.forEach((b) => (b.disabled = !on || this.stage !== 'truth'));
    this.counterBtns.forEach((b, i) => (b.disabled = !on || this.ruled.has(i)));
  }

  evaluate(): EvalResult {
    const st = this.st;
    if (this.stage === 'truth') {
      if (this.answer !== st.truth)
        return {
          kind: 'wrong',
          instant: true,
          msg: st.truth
            ? loc('Leider nein – die Behauptung stimmt.', 'Sorry, no – the claim is true.')
            : loc('Leider nein – die Behauptung ist falsch.', 'Sorry, no – the claim is false.'),
        };
      const chosen = this.truthBtns[st.truth ? 0 : 1];
      chosen.classList.remove('sel');
      chosen.classList.add('right');
      if (st.truth) return { kind: 'ok', msg: loc('Richtig, das stimmt!', 'Right, that is true!'), explain: { text: st.explain } };
      if (!st.counter) return { kind: 'ok', msg: loc('Richtig, das stimmt nicht!', 'Right, that is false!'), explain: { text: st.explain } };
      this.stage = 'counter';
      this.showCounter();
      return {
        kind: 'progress',
        msg: loc('Richtig, die Behauptung ist falsch! Jetzt beweise es.', 'Right, the claim is false! Now prove it.'),
      };
    }
    if (this.pick === st.counter!.correct) {
      this.counterBtns[this.pick].classList.add('right');
      return { kind: 'ok', msg: loc('Genau, das ist ein Gegenbeispiel!', 'Exactly, that is a counterexample!'), explain: { text: st.explain } };
    }
    if (this.pick !== null) {
      this.ruled.add(this.pick);
      this.counterBtns[this.pick].classList.remove('sel');
      this.counterBtns[this.pick].classList.add('wrong');
    }
    return {
      kind: 'wrong',
      msg: loc('Dieses Beispiel passt zur Behauptung – es widerlegt sie nicht.', 'This example fits the claim – it does not disprove it.'),
    };
  }

  solve(): HintContent {
    const st = this.st;
    if (this.stage === 'counter') {
      this.counterBtns.forEach((b, i) => b.classList.toggle('right', i === st.counter!.correct));
      return { text: st.explain };
    }
    this.truthBtns.forEach((b, i) => {
      b.classList.remove('sel');
      b.classList.toggle('right', (i === 0) === st.truth);
    });
    return {
      text: () =>
        `${tr(st.truth ? loc('Die Behauptung *stimmt*.', 'The claim is *true*.') : loc('Die Behauptung ist *falsch*.', 'The claim is *false*.'))} ${tr(st.explain)}`,
    };
  }
}

