/**
 * Egon's diving lessons at the Blue Hole (Riff-Insel):
 * predicting the bell's depth when items are attached (adding) and taken off (subtracting),
 * the technical terms of a subtraction, two ways to the same depth – and raising the Minus Zwei.
 */
import { loc, type Loc } from '../loc';
import { audio } from '../audio';
import type { Rng } from '../math/rng';
import { fmt, fmtSigned, fmtTerm } from '../math/integers';
import {
  BELL_MAX,
  BELL_MIN,
  BELL_ROUNDS,
  TERM_NAMES,
  actionName,
  actionTerm,
  applyAction,
  bellDelta,
  genBellTask,
  genRaiseTask,
  itemName,
  namesValue,
  predictExplain,
  predictMistake,
  raiseSolutions,
  raiseSum,
  raiseTerm,
  twoWaysOptions,
  type BellAction,
  type BellKind,
  type BellTask,
  type TermName,
} from '../math/bell';
import { clamp, wait } from '../engine/tween';
import { button, clear, el, nbspMath, numHtml, termHtml } from '../ui/dom';
import type { HintContent, PuzzleCtx, PuzzleResult } from './common';
import { Mentors, diveLayout, fitLine } from './mentors';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask, type TaskApi } from './panelPuzzle';
import { DiveView, ShipView, chipSvg } from './diveScene';

const eqHtml = (term: string) => termHtml(nbspMath(term)) + '\u00a0=\u00a0';

const digit = (e: KeyboardEvent): number => {
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
  return m ? Number(m[1]) - 1 : -1;
};

type PredictT = Extract<BellTask, { kind: 'predict' }>;
type PredictKind = Exclude<BellKind, 'twoWays' | 'names'>;

const HOW_TO = loc('Tippe auf die Tiefenskala (oder ▲\u00a0▼) und dann auf „Los, Egon!“.', 'Tap the depth scale (or ▲\u00a0▼), then “Go, Egon!”.');

/** Where will the bell end up? The player predicts, then Egon attaches or removes the item. */
class PredictTask implements PanelTask {
  readonly task: Loc;
  readonly checkLabel = loc('Los, Egon!', 'Go, Egon!');
  readonly hints: (() => HintContent)[] = [() => ({ text: this.idea() }), () => ({ text: this.count() })];
  hintSlot?: HTMLElement;
  private readonly view = new DiveView();
  private readonly lhs = el('span');
  private readonly ans = el('span', 'ans');
  private readonly arrows: HTMLButtonElement[] = [];
  private readonly a: BellAction;
  private readonly end: number;
  private guess: number | null = null;

  constructor(
    private mentors: Mentors,
    private t: PredictT,
    private kind: PredictKind,
  ) {
    this.a = t.action;
    this.end = applyAction(t.start, t.action);
    const n = itemName(this.a.item);
    const art = this.a.item > 0 ? 'den' : 'das';
    this.task =
      this.a.kind === 'attach'
        ? loc(
            `Egon hängt ${art} *${n.de}* an die Glocke. In welcher Tiefe landet sie? ${HOW_TO.de}`,
            `Egon attaches the *${n.en}* to the bell. At which depth will it end up? ${HOW_TO.en}`,
          )
        : loc(
            `Egon nimmt ${art} *${n.de}* ab. In welcher Tiefe landet die Glocke? ${HOW_TO.de}`,
            `Egon takes off the *${n.en}*. At which depth will the bell end up? ${HOW_TO.en}`,
          );
  }

  mount(content: HTMLElement): void {
    const v = this.view;
    v.setup(this.t.attached, this.a.kind === 'attach' ? this.a.item : null);
    if (this.a.kind === 'remove') v.markItem(this.a.item);
    const eq = el('div', 'dive-card dive-eq');
    this.showEq();
    eq.append(this.lhs, this.ans);
    const box = el('div', 'dive-arrows');
    this.arrows.push(button(loc('▲ höher', '▲ higher'), () => this.nudge(1)), button(loc('▼ tiefer', '▼ deeper'), () => this.nudge(-1)));
    box.append(...this.arrows);
    this.hintSlot = diveLayout(content, v.svg, this.mentors, eq, box);
  }

  async intro(): Promise<void> {
    const v = this.view;
    const m = this.mentors;
    const n = itemName(this.a.item);
    if (this.kind === 'attachWeight') {
      // demo: the equation card follows Egon's example
      v.setup([], null, 0);
      this.showEq('', 0);
      await m.say(
        'egon',
        loc(
          'Meine Glocke ist genau austariert: Ohne alles schwimmt sie bei *0 m*, direkt an der Oberfläche. Pass auf!',
          'My bell is perfectly balanced: with nothing on it, it floats at *0 m*, right at the surface. Watch!',
        ),
      );
      this.showEq(actionTerm(0, { kind: 'attach', item: -5 }));
      await v.setPending(-5);
      await v.attach();
      this.showEq(actionTerm(0, { kind: 'attach', item: -5 }), -5);
      await m.say('egon', loc('0 + (−5) = −5. *Gewichte* ziehen nach unten – sie sind *negativ*.', '0 + (−5) = −5. *Weights* pull down – they are *negative*.'));
      this.showEq(actionTerm(-5, { kind: 'attach', item: 2 }));
      await v.setPending(2);
      await v.attach();
      this.showEq(actionTerm(-5, { kind: 'attach', item: 2 }), -3);
      await m.say(
        'egon',
        loc(
          '(−5) + 2 = −3. *Schwimmer* ziehen nach oben – sie sind *positiv*. Die Tiefe ist immer die *Summe* von allem, was dranhängt.',
          '(−5) + 2 = −3. *Floats* pull up – they are *positive*. The depth is always the *sum* of everything attached.',
        ),
      );
      await v.transition(this.t.attached, this.a.item);
      this.showEq();
      m.show(
        'egon',
        loc(`Jetzt du, Landratte! Ich hänge das *${n.de}* dran. Wo landet die Glocke? Sag es mir *vorher*!`, `Your turn, landlubber! I’ll attach the *${n.en}*. Where will the bell end up? Tell me *before*!`),
      );
    } else if (this.kind === 'removeWeight') {
      await m.say(
        'egon',
        loc(
          'Bisher habe ich nur drangehängt – also *addiert*. Jetzt nehme ich etwas *ab*. Abnehmen heißt *subtrahieren*.',
          'So far I only attached things – that is *adding*. Now I take something *off*. Taking off means *subtracting*.',
        ),
      );
      m.show('egon', loc(`Ich nehme das leuchtende *${n.de}* ab. Wo landet die Glocke?`, `I’ll take off the glowing *${n.en}*. Where will the bell end up?`));
    } else {
      await m.say('pi', loc('Und wenn Egon einen *Schwimmer* abnimmt? Hm, da muss ich nachdenken …', 'And if Egon takes off a *float*? Hm, I need to think about that …'));
      m.show('egon', loc(`Ich nehme den leuchtenden *${n.de}* ab. Wo landet die Glocke?`, `I’ll take off the glowing *${n.en}*. Where will the bell end up?`));
    }
  }

  /** The task's equation (default) or a demo step; `v` fills the answer box. */
  private showEq(term = actionTerm(this.t.start, this.a), v?: number): void {
    this.lhs.innerHTML = term ? eqHtml(term) : '';
    if (v === undefined) {
      this.ans.textContent = '?';
      this.ans.classList.remove('set');
    } else {
      this.ans.innerHTML = numHtml(v);
      this.ans.classList.add('set');
    }
  }

  private setGuess(d: number): void {
    const g = clamp(d, BELL_MIN, BELL_MAX);
    this.guess = g;
    this.view.setMarker(g);
    this.ans.innerHTML = numHtml(g);
    this.ans.classList.add('set');
  }

  private nudge(dir: number): void {
    this.setGuess((this.guess ?? this.t.start) + dir);
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') this.nudge(1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') this.nudge(-1);
    else return false;
    audio.click();
    return true;
  }

  setEnabled(on: boolean): void {
    this.arrows.forEach((b) => (b.disabled = !on));
    this.view.setPickable(
      on
        ? (d) => {
            audio.click();
            this.setGuess(d);
          }
        : null,
    );
  }

  private async perform(): Promise<void> {
    if (this.a.kind === 'attach') await this.view.attach();
    else await this.view.remove(this.a.item);
  }

  async evaluate(): Promise<EvalResult> {
    this.mentors.hide();
    const g = this.guess;
    if (g === null)
      return { kind: 'incomplete', msg: loc('Tippe zuerst auf die Skala: Wo landet die Glocke?', 'First tap the scale: where will the bell end up?') };
    if (g !== this.end)
      return {
        kind: 'wrong',
        msg: predictMistake(this.t.start, this.a, g) ?? loc(`Nein, nicht ${fmt(g)} m. Überleg noch einmal!`, `No, not ${fmt(g)} m. Think again!`),
      };
    await this.perform();
    return { kind: 'ok', explain: { text: predictExplain(this.t.start, this.a, this.t.attached) } };
  }

  async solve(): Promise<HintContent> {
    this.mentors.hide();
    this.setGuess(this.end);
    await this.perform();
    return { text: predictExplain(this.t.start, this.a, this.t.attached) };
  }

  private idea(): Loc {
    if (this.kind === 'attachWeight')
      return loc(
        'Ein Gewicht zieht die Glocke *nach unten* – um so viele Meter, wie auf dem Gewicht steht.',
        'A weight pulls the bell *down* – by as many metres as it says on the weight.',
      );
    if (this.kind === 'removeWeight')
      return loc('Gerade zieht das Gewicht die Glocke nach unten. Was passiert, wenn es *weg* ist?', 'Right now the weight pulls the bell down. What happens when it is *gone*?');
    return loc('Gerade hält der Schwimmer die Glocke nach oben. Was passiert, wenn er *weg* ist?', 'Right now the float holds the bell up. What happens when it is *gone*?');
  }

  private count(): Loc {
    const d = bellDelta(this.a);
    const n = Math.abs(d);
    const s = fmt(this.t.start);
    return d > 0
      ? loc(`Die Glocke *steigt* um ${n} m. Zähle auf der Skala von ${s} aus ${n} Schritte nach oben.`, `The bell *rises* by ${n} m. On the scale, count ${n} steps up from ${s}.`)
      : loc(`Die Glocke *sinkt* um ${n} m. Zähle auf der Skala von ${s} aus ${n} Schritte nach unten.`, `The bell *sinks* by ${n} m. On the scale, count ${n} steps down from ${s}.`);
  }

  dispose(): void {
    this.view.setPickable(null);
  }
}

type NamesT = Extract<BellTask, { kind: 'names' }>;

const PARTS: TermName[] = ['minuend', 'subtrahend', 'difference'];
const NOM: Partial<Record<TermName, Loc>> = {
  minuend: loc('der *Minuend*', 'the *minuend*'),
  subtrahend: loc('der *Subtrahend*', 'the *subtrahend*'),
  difference: loc('die *Differenz*', 'the *difference*'),
};
const ACC: Partial<Record<TermName, Loc>> = {
  minuend: loc('den *Minuenden*', 'the *minuend*'),
  subtrahend: loc('den *Subtrahenden*', 'the *subtrahend*'),
  difference: loc('die *Differenz*', 'the *difference*'),
};
const MEMO = loc(
  'Latein hilft: *minuere* heißt „verkleinern“ – der *Minuend* wird verkleinert. *subtrahere* heißt „abziehen“ – der *Subtrahend* wird abgezogen.',
  'Latin helps: *minuere* means “to make smaller” – the *minuend* is made smaller. *subtrahere* means “to take away” – the *subtrahend* is taken away.',
);
const POSITIONS = loc(
  'Der *Minuend* steht vorne, der *Subtrahend* hinter dem Minuszeichen, und die *Differenz* ist das Ergebnis hinter dem =.',
  'The *minuend* comes first, the *subtrahend* after the minus sign, and the *difference* is the result after the =.',
);

/** Egon's diving exam: tap minuend, subtrahend and difference in his logbook. */
class NamesTask implements PanelTask {
  readonly task = loc(
    'Egons Taucherprüfung: Tippe in der Rechnung auf den Teil, nach dem Egon fragt (oder Taste 1–3).',
    'Egon’s diving exam: in the calculation, tap the part Egon asks for (or key 1–3).',
  );
  readonly hideCheck = true;
  readonly hints: (() => HintContent)[] = [() => ({ text: MEMO }), () => ({ text: POSITIONS })];
  hintSlot?: HTMLElement;
  private api: TaskApi | null = null;
  private readonly parts: HTMLButtonElement[] = [];
  private readonly labels: HTMLElement[] = [];
  private readonly q = el('div', 'names-q');
  private readonly vals: number[];
  private step = 0;
  private tapped = -1;

  constructor(
    private mentors: Mentors,
    private t: NamesT,
  ) {
    this.vals = PARTS.map((p) => namesValue(t, p));
  }

  mount(content: HTMLElement, api: TaskApi): void {
    this.api = api;
    const book = el('div', 'logbook');
    const grid = el('div', 'names-eq');
    const cells: HTMLElement[] = [];
    PARTS.forEach((_, i) => {
      const b = button(null, () => this.tap(i), 'names-part');
      b.innerHTML = numHtml(this.vals[i], i === 1 ? fmtTerm(this.vals[i]) : undefined) + `<span class="key">${i + 1}</span>`;
      this.parts.push(b);
      this.labels.push(el('div', 'names-label'));
      cells.push(b);
      if (i < 2) cells.push(el('div', 'names-op', i === 0 ? '−' : '='));
    });
    grid.append(...cells, this.labels[0], el('div'), this.labels[1], el('div'), this.labels[2]);
    book.append(el('div', 'logbook-title', loc('Egons Taucherprüfung', 'Egon’s Diving Exam')), grid, this.q);
    this.ask();
    this.hintSlot = diveLayout(content, book, this.mentors);
  }

  async intro(): Promise<void> {
    await this.mentors.say(
      'egon',
      loc(
        'Ein echter Taucher kennt die Fachbegriffe! Bei 7 − 2 = 5 heißt die 7 *Minuend*, die 2 *Subtrahend* und die 5 *Differenz*.',
        'A real diver knows the technical terms! In 7 − 2 = 5, the 7 is the *minuend*, the 2 the *subtrahend* and the 5 the *difference*.',
      ),
    );
    this.mentors.show('egon', loc('Jetzt prüfe ich dich. Tippe auf das, wonach ich frage!', 'Now I’ll test you. Tap what I ask for!'));
  }

  private ask(): void {
    const p = this.t.ask[this.step];
    this.q.innerHTML = '';
    if (p) this.q.append(el('span', '', loc(`Tippe auf ${ACC[p]!.de}!`, `Tap ${ACC[p]!.en}!`), true));
  }

  private tap(i: number): void {
    if (!this.api?.accepting) return;
    this.tapped = i;
    this.api.submit();
  }

  private label(i: number): void {
    this.labels[i].textContent = '';
    this.labels[i].append(el('span', '', TERM_NAMES[PARTS[i]]));
    this.parts[i].classList.add('done');
  }

  evaluate(): EvalResult {
    this.mentors.hide();
    const want = this.t.ask[this.step];
    const i = this.tapped;
    this.tapped = -1;
    if (i < 0 || !want) return { kind: 'incomplete', msg: loc('Tippe auf einen Teil der Rechnung.', 'Tap a part of the calculation.') };
    const p = PARTS[i];
    if (this.parts[i].classList.contains('done'))
      return { kind: 'incomplete', msg: loc(`${fmt(this.vals[i])} hat schon seinen Namen.`, `${fmt(this.vals[i])} already has its name.`) };
    if (p !== want) {
      const b = this.parts[i];
      b.classList.remove('miss');
      void b.offsetWidth;
      b.classList.add('miss');
      return {
        kind: 'wrong',
        msg: loc(`Nein – ${fmt(this.vals[i])} ist ${NOM[p]!.de}. Gesucht ist ${NOM[want]!.de}.`, `No – ${fmt(this.vals[i])} is ${NOM[p]!.en}. You need ${NOM[want]!.en}.`),
      };
    }
    this.label(i);
    this.step++;
    const msg = loc(`Richtig: ${fmt(this.vals[i])} ist ${NOM[p]!.de}.`, `Right: ${fmt(this.vals[i])} is ${NOM[p]!.en}.`);
    this.ask();
    if (this.step < this.t.ask.length) return { kind: 'progress', msg };
    return { kind: 'ok', msg, explain: { text: this.summary() } };
  }

  solve(): HintContent {
    this.mentors.hide();
    PARTS.forEach((_, i) => this.label(i));
    this.step = this.t.ask.length;
    this.ask();
    return { text: this.summary() };
  }

  private summary(): Loc {
    const [a, b, r] = this.vals;
    const calc = `${fmt(a)} − ${fmtTerm(b)} = ${fmt(r)}`;
    return loc(
      `${calc}: *Minuend* − *Subtrahend* = *Differenz*. Und beim Addieren heißt es: *Summand* + *Summand* = *Summe*.`,
      `${calc}: *minuend* − *subtrahend* = *difference*. And when adding: *addend* + *addend* = *sum*.`,
    );
  }

  key(e: KeyboardEvent): boolean {
    const i = digit(e);
    if (i < 0 || i >= PARTS.length) return false;
    this.tap(i);
    return true;
  }

  setEnabled(on: boolean): void {
    this.parts.forEach((b) => (b.disabled = !on));
  }
}

type TwoT = Extract<BellTask, { kind: 'twoWays' }>;

/** Poly's hat lies on a ledge: exactly two of the offered moves take the bell there. */
class TwoWaysTask implements PanelTask {
  readonly task: Loc;
  readonly hints: (() => HintContent)[] = [() => ({ text: this.idea() }), () => ({ text: this.delta() })];
  hintSlot?: HTMLElement;
  private readonly view = new DiveView();
  private readonly opts: BellAction[];
  private readonly good: number[];
  private readonly btns: HTMLButtonElement[] = [];
  private readonly ways = el('div', 'dive-card dive-ways');
  private picks: number[] = [];

  constructor(
    private mentors: Mentors,
    private t: TwoT,
    private variant: boolean,
  ) {
    this.opts = twoWaysOptions(t);
    this.good = this.opts.flatMap((a, i) => (applyAction(t.start, a) === t.target ? [i] : []));
    this.task = loc(
      `Polys Hut liegt auf einem Felsvorsprung bei *${fmt(t.target)} m*. *Zwei* der Handgriffe bringen die Glocke genau dorthin – finde beide!`,
      `Poly’s hat lies on a rock ledge at *${fmt(t.target)} m*. *Two* of the moves take the bell exactly there – find both!`,
    );
  }

  mount(content: HTMLElement): void {
    const v = this.view;
    v.setup(this.t.attached);
    v.showHat(this.t.target);
    const box = el('div', 'dive-card dive-opts');
    this.opts.forEach((a, i) => {
      const b = button(actionName(a), () => this.toggle(i), 'dive-opt', chipSvg(a.item));
      b.append(el('span', 'key', String(i + 1)));
      this.btns.push(b);
      box.append(b);
    });
    this.renderWays(false);
    this.hintSlot = diveLayout(content, v.svg, this.mentors, box, this.ways);
  }

  async intro(): Promise<void> {
    await this.mentors.say('pi', loc('Da! Polys Hut – auf dem Felsvorsprung!', 'Look! Poly’s hat – on the rock ledge!'));
    await this.mentors.say(
      'egon',
      loc('Letzte Prüfung, Landratte: Oft führen *zwei* Wege zur selben Tiefe.', 'Final exam, landlubber: often *two* ways lead to the same depth.'),
    );
    this.mentors.show(
      'egon',
      loc(
        `Welche zwei Handgriffe bringen die Glocke von ${fmt(this.t.start)} m auf ${fmt(this.t.target)} m? Dann holen wir den Hut.`,
        `Which two moves take the bell from ${fmt(this.t.start)} m to ${fmt(this.t.target)} m? Then we’ll fetch the hat.`,
      ),
    );
  }

  private toggle(i: number): void {
    const k = this.picks.indexOf(i);
    if (k >= 0) this.picks.splice(k, 1);
    else {
      if (this.picks.length >= 2) this.picks.shift();
      this.picks.push(i);
    }
    this.btns.forEach((b, j) => b.classList.toggle('on', this.picks.includes(j)));
    this.renderWays(false);
  }

  private renderWays(solved: boolean): void {
    clear(this.ways);
    if (!this.picks.length) {
      this.ways.append(el('div', 'muted', loc('Wähle zwei Handgriffe.', 'Pick two moves.')));
      return;
    }
    this.picks.forEach((i, n) => {
      const a = this.opts[i];
      const row = el('div', 'way');
      const term = el('span');
      term.innerHTML = eqHtml(actionTerm(this.t.start, a)) + (solved ? numHtml(applyAction(this.t.start, a)) : '?');
      row.append(el('b', '', loc(`Weg ${n + 1}:`, `Way ${n + 1}:`)), term);
      this.ways.append(row);
    });
  }

  /** Way 1 (take off), back to the start, way 2 (attach) – and maybe fetch the hat. */
  private async showBoth(grab: boolean): Promise<void> {
    const [rem, att] = this.good.map((i) => this.opts[i]);
    const v = this.view;
    await v.remove(rem.item);
    await wait(0.5);
    await v.transition(this.t.attached, att.item);
    await v.attach();
    if (grab) await v.grabHat();
  }

  async evaluate(): Promise<EvalResult> {
    this.mentors.hide();
    if (this.picks.length < 2) return { kind: 'incomplete', msg: loc('Wähle *zwei* Handgriffe aus.', 'Pick *two* moves.') };
    const bad = this.picks.filter((i) => !this.good.includes(i));
    const land = (i: number) => {
      const n = actionName(this.opts[i]);
      const z = fmt(applyAction(this.t.start, this.opts[i]));
      return loc(`„${n.de}“ bringt die Glocke nach ${z} m`, `“${n.en}” takes the bell to ${z} m`);
    };
    if (bad.length) {
      // the message names the wrong moves: drop them, so the next tap adds the missing way
      this.picks = this.picks.filter((i) => !bad.includes(i));
      this.btns.forEach((b, j) => b.classList.toggle('on', this.picks.includes(j)));
      this.renderWays(false);
      for (const i of bad) {
        const b = this.btns[i];
        b.classList.remove('miss');
        void b.offsetWidth;
        b.classList.add('miss');
      }
    }
    if (bad.length === 1) {
      const w = land(bad[0]);
      return { kind: 'wrong', msg: loc(`Einer stimmt! Aber ${w.de}, nicht nach ${fmt(this.t.target)} m.`, `One is right! But ${w.en}, not to ${fmt(this.t.target)} m.`) };
    }
    if (bad.length === 2) {
      const [w1, w2] = bad.map(land);
      return { kind: 'wrong', msg: loc(`Beide nicht: ${w1.de}, ${w2.de}.`, `Neither: ${w1.en}, ${w2.en}.`) };
    }
    this.renderWays(true);
    await this.showBoth(true);
    return { kind: 'ok', msg: loc('Arrr – der Hut ist wieder da!', 'Arrr – the hat is back!'), explain: { text: this.explain() } };
  }

  async solve(): Promise<HintContent> {
    this.mentors.hide();
    this.picks = [...this.good];
    this.btns.forEach((b, j) => b.classList.toggle('on', this.picks.includes(j)));
    this.renderWays(true);
    await this.showBoth(this.variant);
    return { text: this.explain() };
  }

  private explain(): Loc {
    const [rem, att] = this.good.map((i) => this.opts[i]);
    const s = this.t.start;
    const z = fmt(this.t.target);
    const nr = actionName(rem);
    const na = actionName(att);
    return loc(
      `Beide Wege führen nach ${z}: ${actionTerm(s, rem)} = ${z} und ${actionTerm(s, att)} = ${z}. „${nr.de}“ wirkt genauso wie „${na.de}“: *Eine Zahl subtrahieren ist dasselbe wie ihre Gegenzahl addieren.*`,
      `Both ways lead to ${z}: ${actionTerm(s, rem)} = ${z} and ${actionTerm(s, att)} = ${z}. “${nr.en}” does the same as “${na.en}”: *subtracting a number is the same as adding its opposite.*`,
    );
  }

  private idea(): Loc {
    return loc(
      `Rechne jeden Handgriff durch: Start bei ${fmt(this.t.start)}, dann das Teil dazu (dranhängen) oder weg (abnehmen). Welche landen bei ${fmt(this.t.target)}?`,
      `Work out every move: start at ${fmt(this.t.start)}, then add the item (attach) or take it away (remove). Which ones end at ${fmt(this.t.target)}?`,
    );
  }

  private delta(): Loc {
    const d = this.t.target - this.t.start;
    const n = Math.abs(d);
    return loc(
      `Die Glocke muss um ${n} m ${d > 0 ? 'steigen' : 'sinken'}. Das schafft ein Teil mit ${fmtSigned(d)} zum Dranhängen – oder eins mit ${fmtSigned(-d)} zum Abnehmen!`,
      `The bell has to ${d > 0 ? 'rise' : 'sink'} by ${n} m. An item with ${fmtSigned(d)} to attach does that – or one with ${fmtSigned(-d)} to take off!`,
    );
  }

  key(e: KeyboardEvent): boolean {
    const i = digit(e);
    if (i < 0 || i >= this.opts.length) return false;
    audio.click();
    this.toggle(i);
    return true;
  }

  setEnabled(on: boolean): void {
    this.btns.forEach((b) => (b.disabled = !on));
  }
}

type RaiseT = Extract<BellTask, { kind: 'raise' }>;

/** Raising the Minus Zwei: lift bags add, ballast thrown overboard is subtracted – and lifts as well. */
class RaiseTask implements PanelTask {
  readonly task: Loc;
  readonly checkLabel = loc('Hoch damit!', 'Up she goes!');
  readonly hints: (() => HintContent)[] = [() => ({ text: this.idea() }), () => ({ text: this.tip() })];
  hintSlot?: HTMLElement;
  private readonly view: ShipView;
  private readonly chips: HTMLButtonElement[] = [];
  private readonly eq = el('div', 'dive-card dive-eq');
  private selF: number[] = [];
  private selB: number[] = [];
  private lifted = false;
  private resetting: Promise<void> | null = null;

  constructor(
    private mentors: Mentors,
    private t: RaiseT,
    private stage: number,
  ) {
    this.view = new ShipView(t, stage);
    this.task =
      stage === 0
        ? loc(
            'Die *Minus Zwei* liegt bei −12 m auf dem Grund. Bring sie genau auf *−6 m*, zu Egons Felsstufe: Wähle Hebesäcke und Ballast, dann „Hoch damit!“.',
            'The *Minus Two* lies on the seabed at −12 m. Bring her exactly to *−6 m*, level with Egon’s ledge: pick lift bags and ballast, then “Up she goes!”.',
          )
        : loc(
            'Das Leck ist dicht! Jetzt genau an die Oberfläche, auf *0 m*. Bei zu viel Auftrieb schießt sie aus dem Wasser!',
            'The leak is sealed! Now exactly to the surface, to *0 m*. With too much lift she’ll shoot out of the water!',
          );
  }

  mount(content: HTMLElement): void {
    const group = (title: Loc, items: number[], f: boolean) => {
      const g = el('div', 'raise-group');
      const row = el('div', 'raise-chips');
      items.forEach((v, i) => {
        const b = button(f ? fmtSigned(v) : fmt(v), () => this.toggle(f, i), 'raise-chip', chipSvg(v, true));
        b.append(el('span', 'key', String(this.chips.length + 1)));
        this.chips.push(b);
        row.append(b);
      });
      g.append(el('div', 'raise-title', title), row);
      return g;
    };
    const box = el('div', 'dive-card raise-box');
    box.append(group(loc('Hebesäcke anbinden', 'Attach lift bags'), this.t.floats, true), group(loc('Ballast abwerfen', 'Throw out ballast'), this.t.ballast, false));
    this.sync();
    this.hintSlot = diveLayout(content, this.view.svg, this.mentors, box, this.eq);
    addEventListener('resize', this.refit);
  }

  private readonly refit = () => fitLine(this.eq);

  dispose(): void {
    removeEventListener('resize', this.refit);
  }

  async intro(): Promise<void> {
    const m = this.mentors;
    if (this.stage === 0) {
      await m.say(
        'egon',
        loc(
          'Da unten liegt sie: die *Minus Zwei*, Minusbarts zweites Schiff. Hängt sie bei −6 m an meiner Felsstufe, flicke ich ihr Leck.',
          'There she lies: the *Minus Two*, Minusbeard’s second ship. Once she hangs at −6 m by my ledge, I’ll patch her leak.',
        ),
      );
      await m.say('pi', loc('Und wie kriegen wir sie da hoch?', 'And how do we get her up there?'));
      await m.say(
        'egon',
        loc(
          '*Hebesäcke* ziehen nach oben – plus! Und *Ballast abwerfen* hebt auch: Ballast ist negativ, und Abwerfen heißt subtrahieren. − (−4) = + 4!',
          '*Lift bags* pull up – plus! And *throwing out ballast* lifts too: ballast is negative, and throwing out means subtracting. − (−4) = + 4!',
        ),
      );
      m.show('egon', loc('Such dir die richtigen aus. Aber genau auf −6 – nicht höher, nicht tiefer!', 'Pick the right ones. But exactly to −6 – no higher, no deeper!'));
    } else {
      await m.say('egon', loc('Dicht wie ein Fass! Jetzt rauf an die Oberfläche – auf genau *0 m*.', 'Tight as a barrel! Now up to the surface – to exactly *0 m*.'));
      m.show('egon', loc('Aber nicht zu viel Auftrieb, sonst springt sie mir aus dem Wasser!', 'But not too much lift, or she’ll jump out of the water!'));
    }
  }

  private toggle(f: boolean, i: number): void {
    const sel = f ? this.selF : this.selB;
    const k = sel.indexOf(i);
    if (k >= 0) sel.splice(k, 1);
    else {
      sel.push(i);
      sel.sort((a, b) => a - b);
    }
    this.sync();
    if (this.lifted) void this.reset();
  }

  private sync(sum?: number): void {
    const nf = this.t.floats.length;
    this.chips.forEach((b, j) => b.classList.toggle('on', j < nf ? this.selF.includes(j) : this.selB.includes(j - nf)));
    this.view.setSel(this.selF, this.selB);
    const any = this.selF.length + this.selB.length > 0;
    const ans = sum === undefined ? '<span class="ans">?</span>' : `<span class="ans set">${numHtml(sum)}</span>`;
    // a long sum may wrap after an operator, never inside a number or before "="
    const lhs = termHtml(raiseTerm(this.t, this.selF, this.selB).replace(/ ([+\u2212]) /g, '\u00a0$1 '));
    this.eq.innerHTML = any ? `${lhs}\u00a0=\u00a0${ans}` : termHtml(fmtTerm(this.t.start)) + ' …';
    fitLine(this.eq);
  }

  private reset(): Promise<void> {
    this.lifted = false;
    const r = this.view.reset().then(() => {
      if (this.resetting === r) this.resetting = null;
    });
    this.resetting = r;
    return r;
  }

  private async lift(): Promise<number> {
    if (this.resetting) await this.resetting;
    if (this.lifted) await this.reset();
    const sum = raiseSum(this.t, this.selF, this.selB);
    this.lifted = true;
    await this.view.lift(this.selF, this.selB, sum);
    this.sync(sum);
    if (sum === this.t.target && this.stage === 0) await this.view.patch();
    return sum;
  }

  async evaluate(): Promise<EvalResult> {
    this.mentors.hide();
    if (!this.selF.length && !this.selB.length)
      return { kind: 'incomplete', msg: loc('Wähle zuerst Hebesäcke oder Ballast aus.', 'First pick lift bags or ballast.') };
    const sum = await this.lift();
    if (sum === this.t.target) return { kind: 'ok', explain: { text: this.explain() } };
    const term = raiseTerm(this.t, this.selF, this.selB);
    const z = fmt(this.t.target);
    const msg =
      sum > 0
        ? loc(
            `Zu viel Auftrieb! ${term} = ${fmt(sum)} – die Minus Zwei schießt aus dem Wasser. Gesucht ist genau ${z}.`,
            `Too much lift! ${term} = ${fmt(sum)} – the Minus Two shoots out of the water. You need exactly ${z}.`,
          )
        : sum > this.t.target
          ? loc(`Zu viel Auftrieb: ${term} = ${fmt(sum)}. Das ist höher als ${z}.`, `Too much lift: ${term} = ${fmt(sum)}. That is higher than ${z}.`)
          : loc(`Zu wenig Auftrieb: ${term} = ${fmt(sum)}. Das ist tiefer als ${z}.`, `Not enough lift: ${term} = ${fmt(sum)}. That is deeper than ${z}.`);
    return { kind: 'wrong', msg };
  }

  async solve(): Promise<HintContent> {
    this.mentors.hide();
    const s = raiseSolutions(this.t)[0];
    if (this.resetting) await this.resetting;
    if (this.lifted) await this.reset();
    this.selF = [...s.floats];
    this.selB = [...s.ballast];
    this.sync();
    await this.lift();
    return { text: this.explain() };
  }

  private explain(): Loc {
    const t = this.t;
    const term = raiseTerm(t, this.selF, this.selB);
    const sum = [fmtTerm(t.start), ...this.selF.map((i) => fmtTerm(t.floats[i])), ...this.selB.map((i) => fmtTerm(-t.ballast[i]))].join(' + ');
    const b = this.selB.length ? t.ballast[this.selB[0]] : null;
    const why =
      b === null
        ? loc('', '')
        : loc(
            ` Ballast abwerfen heißt *subtrahieren* – und eine negative Zahl subtrahieren *hebt*: − (${fmt(b)}) = + ${-b}.`,
            ` Throwing out ballast means *subtracting* – and subtracting a negative number *lifts*: − (${fmt(b)}) = + ${-b}.`,
          );
    return loc(`${term} = ${sum} = ${fmt(t.target)}.${why.de}`, `${term} = ${sum} = ${fmt(t.target)}.${why.en}`);
  }

  private idea(): Loc {
    const up = this.t.target - this.t.start;
    return loc(
      `Die Minus Zwei muss von ${fmt(this.t.start)} auf ${fmt(this.t.target)}, also ${up} m nach oben. Jeder Hebesack hebt um seine Zahl – und jedes abgeworfene Ballaststück hebt *auch*: − (−4) = + 4.`,
      `The Minus Two has to go from ${fmt(this.t.start)} to ${fmt(this.t.target)}, that is ${up} m up. Each lift bag lifts by its number – and each piece of ballast thrown out lifts *too*: − (−4) = + 4.`,
    );
  }

  private tip(): Loc {
    const t = this.t;
    const b = t.ballast[raiseSolutions(t)[0].ballast[0]];
    const mid = t.start - b;
    const rest = t.target - mid;
    return loc(
      `Wirf den Ballast ${fmt(b)} ab: ${fmtTerm(t.start)} − ${fmtTerm(b)} = ${fmt(mid)}. Bis ${fmt(t.target)} fehlen dann noch ${rest} m. Was hebt sie genau um ${rest} m?`,
      `Throw out the ballast ${fmt(b)}: ${fmtTerm(t.start)} − ${fmtTerm(b)} = ${fmt(mid)}. Then ${rest} m are still missing to ${fmt(t.target)}. What lifts her by exactly ${rest} m?`,
    );
  }

  key(e: KeyboardEvent): boolean {
    const i = digit(e);
    const nf = this.t.floats.length;
    if (i < 0 || i >= this.chips.length) return false;
    audio.click();
    this.toggle(i < nf, i < nf ? i : i - nf);
    return true;
  }

  setEnabled(on: boolean): void {
    this.chips.forEach((b) => (b.disabled = !on));
  }
}

export interface BellOpts {
  rng: Rng;
  startRound?: number;
  /** Only the first `rounds` rounds (practice without the hat round). */
  rounds?: number;
  onProgress?: (nextRound: number) => void;
  /** Scenes before/after a round (panel hidden). */
  before?: (round: number) => Promise<void>;
  after?: (round: number) => Promise<void>;
}

function makeBellTask(mentors: Mentors, kind: BellKind, t: BellTask, variant: boolean): PanelTask {
  switch (t.kind) {
    case 'predict':
      return new PredictTask(mentors, t, kind as PredictKind);
    case 'names':
      return new NamesTask(mentors, t);
    case 'twoWays':
      return new TwoWaysTask(mentors, t, variant);
    default:
      throw new Error(`no bell task for ${t.kind}`);
  }
}

/** Egon's diving lesson: five rounds with the bell; the last one brings back Poly's hat. */
export function runBellPuzzle(ctx: PuzzleCtx, opts: BellOpts): Promise<PuzzleResult> {
  const mentors = new Mentors(ctx);
  const { before, after } = opts;
  const rounds: PanelRound[] = BELL_ROUNDS.slice(0, opts.rounds ?? BELL_ROUNDS.length).map((kind, r) => ({
    make: (variant) => makeBellTask(mentors, kind, genBellTask(opts.rng, kind), variant),
    before: before && (() => before(r)),
    after: after && (() => after(r)),
  }));
  return runPanelPuzzle(ctx, {
    title: loc('Egons Tauchglocke', 'Egon’s Diving Bell'),
    width: 980,
    className: 'dive-panel',
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
  });
}

export interface RaiseOpts {
  rng: Rng;
  startRound?: number;
  onProgress?: (nextRound: number) => void;
  /** Scene after a stage (panel hidden), e.g. the ship rising in the 3D world. */
  afterStage?: (stage: number) => Promise<void>;
}

/** Raising the Minus Zwei in two stages: off the seabed to −6 m, then up to the surface. */
export function runRaisePuzzle(ctx: PuzzleCtx, opts: RaiseOpts): Promise<PuzzleResult> {
  const mentors = new Mentors(ctx);
  const { afterStage } = opts;
  const rounds: PanelRound[] = [0, 1].map((stage) => ({
    make: () => new RaiseTask(mentors, genRaiseTask(opts.rng, stage), stage),
    after: afterStage && (() => afterStage(stage)),
  }));
  return runPanelPuzzle(ctx, {
    title: loc('Die Minus Zwei heben', 'Raising the Minus Two'),
    width: 980,
    className: 'dive-panel',
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
  });
}
