import { loc, type Loc } from '../loc';
import { audio } from '../audio';
import { wait } from '../engine/tween';
import type { Rng } from '../math/rng';
import { MINUS, fmt, fmtTerm, opSym } from '../math/integers';
import {
  WALL_ROUNDS,
  bracketSteps,
  brickIndex,
  brickMistake,
  brickPos,
  fmtBracket,
  genWall,
  innerValue,
  stepTerm,
  wallSize,
  wallSteps,
  type Wall,
  type WallKind,
} from '../math/wall';
import { button, el, nbspMath, numHtml, termHtml } from '../ui/dom';
import { PiHint, type HintContent, type PuzzleCtx, type PuzzleResult } from './common';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask } from './panelPuzzle';
import { NumEntry } from './numEntry';

export interface WallOpts {
  rng: Rng;
  startRound?: number;
  onProgress?: (nextRound: number) => void;
  /** Scenes before/after a round (panel hidden). */
  before?: (round: number) => Promise<void>;
  after?: (round: number) => Promise<void>;
}

/** Minusbart's powder room: the door is locked with four bolts – one number wall per bolt. */
export function runWallPuzzle(ctx: PuzzleCtx, opts: WallOpts): Promise<PuzzleResult> {
  const { before, after } = opts;
  const rounds: PanelRound[] = WALL_ROUNDS.map((kind, r) => ({
    make: () => new WallTask(ctx, genWall(opts.rng, kind), kind, r),
    before: before && (() => before(r)),
    after: after && (() => after(r)),
  }));
  return runPanelPuzzle(ctx, {
    title: loc('Minusbarts Pulverkammer', 'Minusbeard’s Powder Room'),
    width: 840,
    className: 'wall-panel',
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
  });
}

const TASKS: Record<WallKind, Loc> = {
  up: loc(
    'Minusbarts Mauerschloss: Jeder Stein ist die *Summe* der beiden Steine darunter. Tippe auf einen leeren Stein und gib die Zahl ein.',
    'Minusbeard’s wall lock: every brick is the *sum* of the two bricks below it. Tap an empty brick and enter the number.',
  ),
  down: loc(
    'Riegel 2: Jetzt fehlen auch Steine weiter *unten*. Es gilt trotzdem: Jeder Stein ist die Summe der beiden darunter.',
    'Bolt 2: now bricks further *down* are missing too. The rule still holds: every brick is the sum of the two below it.',
  ),
  terms: loc(
    'Riegel 3: Unten stehen Rechnungen mit *Klammern*. Rechne sie aus und vervollständige die Mauer.',
    'Bolt 3: the bottom bricks hold calculations with *brackets*. Work them out and complete the wall.',
  ),
  big: loc(
    'Der letzte Riegel – die große Mauer. Fülle alle leeren Steine aus. Raten ist zwecklos!',
    'The last bolt – the big wall. Fill in all the empty bricks. Guessing is pointless!',
  ),
};

const IDEAS: Record<WallKind, Loc> = {
  up: loc(
    'Jeder Stein ist die Summe der beiden Steine direkt darunter. Fang unten an und arbeite dich Reihe für Reihe nach oben.',
    'Every brick is the sum of the two bricks right below it. Start at the bottom and work your way up row by row.',
  ),
  down: loc(
    'Kennst du einen Stein und einen Nachbarn darunter, dann fehlt nur noch der andere. Rechne *oben minus Nachbar* – zum Beispiel oben 2, links −6: Rechts steht 2 − (−6) = 8.',
    'If you know a brick and one neighbour below it, only the other one is missing. Calculate *top minus neighbour* – for example top 2, left −6: the right one is 2 − (−6) = 8.',
  ),
  terms: loc(
    '*Klammer zuerst!* Bei 7 − (3 − 5) rechnest du erst 3 − 5 = −2 und dann 7 − (−2) = 9. Der oberste Stein verrät dir, ob deine unteren Steine stimmen.',
    '*Brackets first!* For 7 − (3 − 5) you first work out 3 − 5 = −2 and then 7 − (−2) = 9. The top brick tells you whether your bottom bricks are right.',
  ),
  big: loc(
    'Such eine Stelle, an der schon zwei von drei Zahlen bekannt sind: zwei Nachbarn und der Stein darüber. Von dort geht es Stein für Stein weiter.',
    'Look for a spot where two of three numbers are already known: two neighbours and the brick above them. From there, go on brick by brick.',
  ),
};

const BOLT_MSG: Loc[] = [
  loc('*Klack!* Der erste Riegel springt auf.', '*Clack!* The first bolt slides open.'),
  loc('*Klack!* Riegel Nummer zwei ist offen.', '*Clack!* Bolt number two is open.'),
  loc('*Klack!* Nur noch ein Riegel!', '*Clack!* Only one bolt left!'),
  loc('*KLACK!* Der letzte Riegel – die Tür ist offen!', '*CLACK!* The last bolt – the door is open!'),
];

/** One number wall: tap a brick (or use the arrow keys), type with the keypad or the keyboard. */
class WallTask implements PanelTask {
  readonly task: Loc;
  readonly checkLabel = loc('Riegel öffnen', 'Open the bolt');
  readonly hints: (() => HintContent)[] = [
    () => {
      this.pi.hide();
      return { text: IDEAS[this.kind] };
    },
    () => this.tip(),
  ];
  private readonly pi: PiHint;
  private readonly size: number;
  /** Bricks the player fills in: empty ones and bracket terms. */
  private readonly open: number[];
  /** Bricks Pi filled in during the demo. */
  private readonly locked = new Set<number>();
  private readonly num: NumEntry;
  private readonly bricks: HTMLElement[] = [];
  private readonly bolts: HTMLElement[] = [];
  private readonly wallEl = el('div', 'wall');
  private marks: ('wrong' | 'right' | null)[];
  private hl = new Set<number>();
  private enabled = true;

  constructor(
    private ctx: PuzzleCtx,
    private w: Wall,
    private kind: WallKind,
    private round: number,
  ) {
    this.pi = new PiHint(ctx.ui.portraits.pi);
    this.size = wallSize(w.n);
    this.open = w.given.map((g, k) => (g ? -1 : k)).filter((k) => k >= 0);
    this.num = new NumEntry(w.values.length, (k) => this.edited(k));
    this.marks = w.values.map(() => null);
    this.task = TASKS[kind];
  }

  mount(content: HTMLElement): void {
    const w = this.w;
    const layout = el('div', 'wall-layout');
    const plate = el('div', `wall-plate n${w.n}` + (w.terms.some(Boolean) ? ' terms' : ''));
    const bolts = el('div', 'wall-bolts');
    WALL_ROUNDS.forEach((_, b) => {
      const bolt = el('div', 'wall-bolt' + (b < this.round ? ' open' : b === this.round ? ' cur' : ''));
      this.bolts.push(bolt);
      bolts.append(bolt);
    });
    for (let row = w.n - 1; row >= 0; row--) {
      const r = el('div', 'wall-row');
      for (let i = 0; i < w.n - row; i++) {
        const k = brickIndex(w.n, row, i);
        const b = this.open.includes(k) ? button(null, () => this.tapBrick(k), 'brick') : el('div', 'brick');
        this.bricks[k] = b;
        r.append(b);
      }
      this.wallEl.append(r);
    }
    plate.append(bolts, this.wallEl);
    layout.append(plate, this.num.pad);
    content.append(layout, this.pi.el);
    this.select(this.order()[0] ?? -1);
  }

  private editable(k: number): boolean {
    return this.open.includes(k) && !this.locked.has(k);
  }

  private value(k: number): number | null {
    return this.editable(k) ? this.num.value(k) : this.w.values[k];
  }

  private get sel(): number {
    return this.num.sel;
  }

  /** Bricks to fill in the order a careful player could calculate them: bracket terms first. */
  private order(): number[] {
    const ks = this.w.terms.flatMap((t, k) => (t ? [k] : []));
    for (const s of wallSteps(this.w)) ks.push(s.k);
    return ks.filter((k) => this.editable(k));
  }

  /** Bricks to fill in reading order (top row first) for the arrow keys. */
  private reading(): number[] {
    const { n } = this.w;
    const out: number[] = [];
    for (let row = n - 1; row >= 0; row--)
      for (let i = 0; i < n - row; i++) {
        const k = brickIndex(n, row, i);
        if (this.editable(k)) out.push(k);
      }
    return out;
  }

  private render(): void {
    const w = this.w;
    for (let k = 0; k < this.size; k++) {
      const b = this.bricks[k];
      const ed = this.editable(k);
      const t = w.terms[k];
      const s = this.num.entry[k];
      const v = this.value(k);
      const num = v !== null ? numHtml(v) : s === MINUS ? '<span class="num neg">−</span>' : '<span class="q">?</span>';
      b.innerHTML = (t ? `<span class="t">${termHtml(nbspMath(fmtBracket(t)))}</span>` : '') + `<span class="v">${num}</span>`;
      b.classList.toggle('open', ed);
      b.classList.toggle('given', !ed);
      b.classList.toggle('sel', k === this.sel);
      b.classList.toggle('hl', this.hl.has(k));
      b.classList.toggle('wrong', this.marks[k] === 'wrong');
      b.classList.toggle('right', this.marks[k] === 'right');
      if (b instanceof HTMLButtonElement) b.disabled = !this.enabled || !ed;
    }
    this.wallEl.classList.toggle('off', !this.enabled);
  }

  private select(k: number): void {
    this.num.select(k);
    this.render();
  }

  private tapBrick(k: number): void {
    if (this.enabled && this.editable(k)) this.select(k);
  }

  private step(d: number): void {
    const list = this.reading();
    if (!list.length) return;
    const i = list.indexOf(this.sel);
    this.select(list[i < 0 ? 0 : (i + d + list.length) % list.length]);
  }

  /** Arrow up/down: the nearest brick to fill in a row above/below. */
  private vertical(dir: number): void {
    if (this.sel < 0) return this.step(1);
    const { n } = this.w;
    const p = brickPos(n, this.sel);
    let best = -1;
    let bestD = Infinity;
    for (const k of this.reading()) {
      const q = brickPos(n, k);
      if (Math.sign(q.row - p.row) !== dir) continue;
      const d = Math.abs(q.row - p.row) * 10 + Math.abs(q.i + q.row / 2 - (p.i + p.row / 2));
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    if (best >= 0) this.select(best);
  }

  private edited(k: number): void {
    this.marks[k] = null;
    this.hl.clear();
    this.render();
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
        this.step(-1);
        return true;
      case 'ArrowRight':
      case 'KeyD':
        this.step(1);
        return true;
      case 'ArrowUp':
      case 'KeyW':
        this.vertical(1);
        return true;
      case 'ArrowDown':
      case 'KeyS':
        this.vertical(-1);
        return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.num.setEnabled(on);
    this.render();
  }

  private pop(k: number): void {
    const b = this.bricks[k];
    b.classList.remove('pop');
    void b.offsetWidth;
    b.classList.add('pop');
  }

  evaluate(): EvalResult {
    this.pi.hide();
    this.hl.clear();
    const todo = this.order();
    const empty = todo.filter((k) => this.value(k) === null);
    if (empty.length) {
      if (!empty.includes(this.sel)) this.select(empty[0]);
      else this.render();
      const n = empty.length;
      return {
        kind: 'incomplete',
        msg: loc(n === 1 ? 'Ein Stein ist noch leer.' : `Noch ${n} Steine sind leer.`, n === 1 ? 'One brick is still empty.' : `${n} bricks are still empty.`),
      };
    }
    const wrong = todo.filter((k) => this.value(k) !== this.w.values[k]);
    if (!wrong.length) {
      for (const k of todo) this.marks[k] = 'right';
      this.num.sel = -1;
      this.render();
      this.bolts[this.round].classList.replace('cur', 'open');
      audio.clank();
      return { kind: 'ok', msg: BOLT_MSG[this.round] };
    }
    for (const k of wrong) {
      this.marks[k] = 'wrong';
      const b = this.bricks[k];
      b.classList.remove('shake');
      void b.offsetWidth;
      b.classList.add('shake');
    }
    // the first wrong brick in calculation order (everything it is calculated from is right) is the one to fix
    this.select(wrong[0]);
    const why = brickMistake(this.w, wrong[0], this.value(wrong[0])!);
    const n = wrong.length;
    const head = loc(
      n === 1 ? 'Der rote Stein stimmt noch nicht.' : `${n} Steine stimmen noch nicht (rot).`,
      n === 1 ? 'The red brick is not right yet.' : `${n} bricks are not right yet (red).`,
    );
    return { kind: 'wrong', msg: why ?? head };
  }

  /** Points at the first brick that is still empty or wrong and the bricks it is calculated from. */
  private tip(): HintContent {
    this.pi.hide();
    const w = this.w;
    const k = this.order().find((j) => this.value(j) !== w.values[j]);
    if (k === undefined) return { text: loc('Alle Steine stimmen – öffne den Riegel!', 'All bricks are right – open the bolt!') };
    const t = w.terms[k];
    let text: Loc;
    this.hl.clear();
    if (t) {
      const inner = innerValue(t);
      const head = `${fmt(t.b)} ${opSym(t.op)} ${fmtTerm(t.c)} = ${fmt(inner)}`;
      const rest = `${fmtTerm(t.a)} ${MINUS} ${fmtTerm(inner)}`;
      text = loc(
        `Schau auf den markierten Stein: ${fmtBracket(t)}. Klammer zuerst: ${head}. Dann rechnest du ${rest}.`,
        `Look at the marked brick: ${fmtBracket(t)}. Brackets first: ${head}. Then you work out ${rest}.`,
      );
    } else {
      const s = wallSteps(w).find((x) => x.k === k)!;
      const va = w.values[s.a];
      const vb = w.values[s.b];
      this.hl.add(s.a).add(s.b);
      text =
        s.kind === 'sum'
          ? loc(
              `Der markierte Stein ist die Summe der beiden blauen darunter: ${fmtTerm(va)} + ${fmtTerm(vb)} = ?`,
              `The marked brick is the sum of the two blue ones below it: ${fmtTerm(va)} + ${fmtTerm(vb)} = ?`,
            )
          : loc(
              `Für den markierten Stein kennst du den Stein darüber (${fmt(va)}) und seinen Nachbarn (${fmt(vb)}). Rechne *oben minus Nachbar*: ${fmtTerm(va)} ${MINUS} ${fmtTerm(vb)} = ?`,
              `For the marked brick you know the brick above (${fmt(va)}) and its neighbour (${fmt(vb)}). Calculate *top minus neighbour*: ${fmtTerm(va)} ${MINUS} ${fmtTerm(vb)} = ?`,
            );
    }
    this.select(k);
    return { text };
  }

  async solve(): Promise<HintContent> {
    this.pi.hide();
    this.hl.clear();
    const w = this.w;
    for (const k of this.order()) {
      this.marks[k] = 'right';
      if (this.value(k) === w.values[k]) continue;
      this.num.set(k, w.values[k]);
      this.num.sel = k;
      this.render();
      this.pop(k);
      audio.click();
      await wait(0.35);
    }
    this.num.sel = -1;
    this.render();
    const lines = [
      ...w.terms.flatMap((t) => (t ? [loc(bracketSteps(t), bracketSteps(t))] : [])),
      ...wallSteps(w).map((s) => {
        const c = stepTerm(w.values, s);
        return s.kind === 'sum' ? loc(c, c) : loc(`${c} (oben minus Nachbar)`, `${c} (top minus neighbour)`);
      }),
    ];
    return { text: loc('\n' + lines.map((l) => l.de).join('\n'), '\n' + lines.map((l) => l.en).join('\n')) };
  }

  /** Pi fills in one brick to show how it works (it stays filled in). */
  private async demo(k: number, from: number[]): Promise<void> {
    this.hl = new Set(from);
    this.num.sel = k;
    this.render();
    await wait(0.9);
    this.locked.add(k);
    this.pop(k);
    audio.click();
    this.render();
    await wait(0.5);
    this.hl.clear();
    this.select(this.order()[0] ?? -1);
  }

  async intro(): Promise<void> {
    const { w, pi, ctx } = this;
    const steps = wallSteps(w);
    if (this.kind === 'up') {
      await pi.say(
        ctx,
        loc(
          'Ein Mauerschloss! Jeder Stein ist die *Summe* der beiden Steine darunter. Pass auf, den ersten mache ich.',
          'A wall lock! Every brick is the *sum* of the two bricks below it. Watch, I’ll do the first one.',
        ),
      );
      const s = steps[0];
      await this.demo(s.k, [s.a, s.b]);
      const c = stepTerm(w.values, s);
      pi.show(loc(`${c}. Jetzt du – die anderen Steine!`, `${c}. Now you – the other bricks!`));
    } else if (this.kind === 'down') {
      await pi.say(
        ctx,
        loc(
          'Hier fehlen auch Steine *unten*. Kein Problem: Kennst du den Stein oben und einen Nachbarn, dann fehlt nur noch eine Zahl.',
          'Here bricks are missing at the *bottom* too. No problem: if you know the brick on top and one neighbour, only one number is missing.',
        ),
      );
      const s = steps.find((x) => x.kind === 'diff' && w.given[x.a] && w.given[x.b]);
      if (!s) {
        pi.show(IDEAS.down);
        return;
      }
      await this.demo(s.k, [s.a, s.b]);
      const va = fmt(w.values[s.a]);
      const vb = fmt(w.values[s.b]);
      const c = stepTerm(w.values, s);
      pi.show(
        loc(
          `Gesucht ist die Zahl, die mit ${vb} zusammen ${va} ergibt. Also *oben minus Nachbar*: ${c}. Jetzt du!`,
          `We need the number that makes ${va} together with ${vb}. So *top minus neighbour*: ${c}. Your turn!`,
        ),
      );
    } else if (this.kind === 'terms') {
      await pi.say(
        ctx,
        loc(
          'Unten stehen Rechnungen mit Klammern. *Klammer zuerst!* Ich zeig’s dir am ersten Stein.',
          'The bottom bricks hold calculations with brackets. *Brackets first!* I’ll show you with the first brick.',
        ),
      );
      const k = w.terms.findIndex(Boolean);
      await this.demo(k, []);
      pi.show(
        loc(
          `${bracketSteps(w.terms[k]!)}. Den Rest schaffst du! Der Stein ganz oben verrät dir, ob alles stimmt.`,
          `${bracketSteps(w.terms[k]!)}. You can do the rest! The top brick tells you whether everything is right.`,
        ),
      );
    } else
      pi.show(
        loc(
          'Die große Mauer! Such dir immer eine Stelle, an der schon zwei von drei Zahlen bekannt sind.',
          'The big wall! Always look for a spot where two of three numbers are already known.',
        ),
      );
  }
}
