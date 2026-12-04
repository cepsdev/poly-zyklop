/**
 * Egon's cannon practice in the lagoon (Riff-Insel): first a flight table (new height = old height + change),
 * then aiming with rise and powder at targets on deck height, below it and behind an obstacle –
 * and on its own the rock in the reef gate.
 */
import { loc, joinLoc, type Loc } from '../loc';
import { audio } from '../audio';
import type { Rng } from '../math/rng';
import { MINUS, fmt, fmtSigned } from '../math/integers';
import {
  CANNON_ROUNDS,
  POWDER_MAX,
  POWDER_MIN,
  RISE_MAX,
  RISE_MIN,
  aimExplain,
  aimHints,
  distAt,
  fly,
  genCannonTask,
  heightAt,
  landTick,
  missText,
  shotTable,
  symmetryExplain,
  tableExplain,
  tableMistake,
  tableTerm,
  tickChange,
  type AimTask,
  type CannonKind,
  type CannonTask,
  type Shot,
  type TableTask,
} from '../math/cannon';
import { clamp, wait } from '../engine/tween';
import { button, el, numHtml } from '../ui/dom';
import type { HintContent, PuzzleCtx, PuzzleResult } from './common';
import { Mentors, diveLayout } from './mentors';
import { NumEntry } from './numEntry';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask } from './panelPuzzle';
import { CannonView, type DotMark } from './cannonScene';

/** Rows of the flight table. */
const R_TICK = 0;
const R_CHANGE = 1;
const R_H = 2;
const R_X = 3;
const ROWS = [loc('Takt', 'Tick'), loc('Änderung', 'Change'), loc('Höhe', 'Height'), loc('Weite x', 'Distance x')];
/** Columns while aiming: enough for the longest flight above the water (rise 8 lands after 9 ticks). */
const AIM_TICKS = landTick(RISE_MAX);

function restart(e: HTMLElement, cls: string): void {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}

/** Under the picture: one column per tick with the change, the height and the distance. */
class FlightTable {
  readonly el = el('div', 'cn-table');
  /** Height cells the player fills in (table round), index = tick. */
  readonly inputs: HTMLButtonElement[] = [];
  /** cells[tick][row]; column 0 is the start. */
  private readonly cells: HTMLTableCellElement[][] = [];

  constructor(
    readonly n: number,
    onTap?: (tick: number) => void,
  ) {
    const table = el('table');
    const rows = ROWS.map((name) => {
      const tr = el('tr');
      tr.append(el('th', '', name));
      table.append(tr);
      return tr;
    });
    for (let t = 0; t <= n; t++) {
      this.cells.push(rows.map((tr) => tr.appendChild(el('td'))));
      this.cells[t][R_TICK].textContent = t ? String(t) : 'Start';
      if (t && onTap) {
        const b = button(null, () => onTap(t), 'cn-cell');
        this.inputs[t] = b;
        this.cells[t][R_H].append(b);
      }
    }
    this.cells[0][R_H].innerHTML = numHtml(0);
    this.cells[0][R_X].textContent = '0';
    this.el.append(table);
  }

  cell(tick: number, row: number): HTMLTableCellElement {
    return this.cells[tick][row];
  }

  /** Changes and distances of a shot; heights that are not typed in become unknown again. */
  setShot(s: Shot): void {
    for (let t = 1; t <= this.n; t++) {
      const c = tickChange(s.rise, t);
      this.cells[t][R_CHANGE].innerHTML = numHtml(c, fmtSigned(c));
      this.cells[t][R_X].textContent = String(distAt(s, t));
      if (!this.inputs[t]) this.setHeight(t, null);
    }
  }

  /** null: unknown ("?"), or not reached by the last shot ("–"). */
  setHeight(tick: number, h: number | null, unreached = false): void {
    this.cells[tick][R_H].innerHTML = h !== null ? numHtml(h) : unreached ? '–' : '<span class="q">?</span>';
  }

  /** Marks the tick at which the ball is at the target's distance. */
  setGoal(x: number, s: Shot): void {
    for (let t = 1; t <= this.n; t++) this.colClass(t, 'goal', distAt(s, t) === x);
  }

  /** The tick the flying ball has just reached (−1: none). */
  setNow(tick: number): void {
    for (let t = 0; t <= this.n; t++) this.colClass(t, 'now', t === tick);
  }

  rowClass(row: number, cls: string, on: boolean): void {
    for (const col of this.cells) col[row].classList.toggle(cls, on);
  }

  private colClass(tick: number, cls: string, on: boolean): void {
    for (const c of this.cells[tick]) c.classList.toggle(cls, on);
  }
}

/** Picture and table on the left; the controls, the mentors and Pi's hint slot (returned) on the right. */
function cannonLayout(content: HTMLElement, view: CannonView, table: FlightTable, mentors: Mentors, card: HTMLElement): HTMLElement {
  const main = el('div', 'cn-main');
  main.append(view.svg, table.el);
  const slot = diveLayout(content, main, mentors, card);
  slot.closest('.dive')!.classList.add('cannon');
  return slot;
}

/** Egon fires with a given rise and powder; the player works out the heights tick by tick first. */
class TableRound implements PanelTask {
  readonly task: Loc;
  readonly checkLabel = loc('Tabelle prüfen', 'Check the table');
  readonly hints: (() => HintContent)[] = [() => ({ text: this.idea() }), () => this.tip()];
  hintSlot?: HTMLElement;
  private readonly view: CannonView;
  private readonly table: FlightTable;
  private readonly num: NumEntry;
  private readonly s: Shot;
  /** The right heights after tick 1, 2, … (index tick − 1). */
  private readonly hs: number[];
  /** Cells Egon filled in during the demo. */
  private readonly locked = new Set<number>();
  private readonly marks: DotMark[];
  private hlCells: HTMLElement[] = [];
  private enabled = true;

  constructor(
    private mentors: Mentors,
    t: TableTask,
    private onShot: (s: Shot) => void,
    ship: number,
  ) {
    this.s = t.shot;
    this.view = new CannonView(ship);
    this.view.setTask(t);
    this.hs = shotTable(t.shot).map((r) => r.h);
    this.table = new FlightTable(this.hs.length, (tick) => this.tap(tick - 1));
    this.num = new NumEntry(this.hs.length, (k) => this.edited(k));
    this.marks = this.hs.map(() => null);
    const { rise, powder } = t.shot;
    this.task = loc(
      `Egon schießt mit *Steigung ${rise}* und *Pulver ${powder}*. Wie hoch ist die Kugel nach jedem Takt? Tippe ein Feld der Tabelle an und gib die Höhe ein.`,
      `Egon fires with *rise ${rise}* and *powder ${powder}*. How high is the ball after each tick? Tap a cell in the table and type the height.`,
    );
  }

  mount(content: HTMLElement): void {
    this.table.setShot(this.s);
    const card = el('div', 'dive-card cn-pad');
    card.append(this.num.pad);
    this.hintSlot = cannonLayout(content, this.view, this.table, this.mentors, card);
    this.select(this.open()[0] ?? -1);
  }

  /** Cells the player fills in (index tick − 1). */
  private open(): number[] {
    return this.hs.map((_, k) => k).filter((k) => !this.locked.has(k));
  }

  private value(k: number): number | null {
    return this.locked.has(k) ? this.hs[k] : this.num.value(k);
  }

  private render(): void {
    const sel = this.num.sel;
    this.hs.forEach((_, k) => {
      const b = this.table.inputs[k + 1];
      const v = this.value(k);
      b.innerHTML = v !== null ? numHtml(v) : this.num.entry[k] === MINUS ? '<span class="num neg">−</span>' : '<span class="q">?</span>';
      b.classList.toggle('sel', k === sel);
      b.classList.toggle('given', this.locked.has(k));
      b.classList.toggle('wrong', this.marks[k] === 'wrong');
      b.classList.toggle('right', this.marks[k] === 'right');
      b.disabled = !this.enabled || this.locked.has(k);
    });
    this.view.setTyped(
      this.hs.map((_, k) => this.value(k)),
      this.marks,
      sel,
    );
  }

  private select(k: number): void {
    this.num.select(k);
    this.highlight(null);
    this.render();
  }

  private tap(k: number): void {
    if (this.enabled && !this.locked.has(k)) this.select(k);
  }

  private step(d: number): void {
    const list = this.open();
    if (!list.length) return;
    const i = list.indexOf(this.num.sel);
    this.select(list[i < 0 ? 0 : (i + d + list.length) % list.length]);
  }

  private edited(k: number): void {
    this.marks[k] = null;
    this.render();
  }

  /** Blue frames around what the height of tick k + 1 is calculated from: the height before and the change. */
  private highlight(k: number | null): void {
    this.hlCells.forEach((c) => c.classList.remove('hl'));
    this.hlCells = k === null ? [] : [this.table.cell(k, R_H), this.table.cell(k + 1, R_CHANGE)];
    this.hlCells.forEach((c) => c.classList.add('hl'));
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
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.num.setEnabled(on);
    this.render();
  }

  async intro(): Promise<void> {
    const m = this.mentors;
    const { rise, powder } = this.s;
    this.table.rowClass(R_CHANGE, 'hl', true);
    await m.say(
      'egon',
      loc(
        `Kanonen! Endlich wieder. Hör zu, Landratte: Ich messe den Flug in *Takten*. Die *Steigung* sagt, um wie viel die Kugel im ersten Takt steigt – hier um ${rise}. Danach zieht die Schwerkraft jeden Takt *2 ab*.`,
        `Cannons! At last. Listen, landlubber: I measure the flight in *ticks*. The *rise* says how much the ball climbs in the first tick – here ${rise}. After that, gravity takes away *2* every tick.`,
      ),
    );
    this.table.rowClass(R_CHANGE, 'hl', false);
    this.table.rowClass(R_X, 'hl', true);
    await m.say(
      'egon',
      loc(
        `Das *Pulver* sagt, wie viele Felder sie pro Takt nach vorne fliegt – hier ${powder}. Höhe 0 ist unser Deck, das Wasser ist bei −6.`,
        `The *powder* says how many fields it flies forward per tick – here ${powder}. Height 0 is our deck, the water is at −6.`,
      ),
    );
    this.table.rowClass(R_X, 'hl', false);
    this.num.sel = 0;
    this.highlight(0);
    this.render();
    await wait(0.9);
    this.locked.add(0);
    this.num.set(0, this.hs[0]);
    restart(this.table.inputs[1], 'pop');
    audio.click();
    this.render();
    await m.say(
      'egon',
      loc(
        `Die Kugel startet auf Höhe 0, die Änderung ist ${fmtSigned(rise)}: 0 + ${rise} = ${rise}. Also immer: *neue Höhe = alte Höhe + Änderung*.`,
        `The ball starts at height 0, the change is ${fmtSigned(rise)}: 0 + ${rise} = ${rise}. So always: *new height = old height + change*.`,
      ),
    );
    this.select(this.open()[0] ?? -1);
    m.show('pi', loc('Den Rest rechnen wir aus! Vorsicht bei den negativen Änderungen, Großer.', 'We’ll work out the rest! Careful with the negative changes, big fella.'));
  }

  private async fire(): Promise<void> {
    this.onShot(this.s);
    await wait(0.3);
    await this.view.fire(fly(this.s, null, []), (t) => this.table.setNow(t));
    this.table.setNow(-1);
  }

  async evaluate(): Promise<EvalResult> {
    this.mentors.hide();
    this.highlight(null);
    const open = this.open();
    const empty = open.filter((k) => this.value(k) === null);
    if (empty.length) {
      if (!empty.includes(this.num.sel)) this.select(empty[0]);
      else this.render();
      const n = empty.length;
      return {
        kind: 'incomplete',
        msg: loc(n === 1 ? 'Ein Feld ist noch leer.' : `Noch ${n} Felder sind leer.`, n === 1 ? 'One cell is still empty.' : `${n} cells are still empty.`),
      };
    }
    const wrong = open.filter((k) => this.value(k) !== this.hs[k]);
    if (!wrong.length) {
      for (const k of open) this.marks[k] = 'right';
      this.num.sel = -1;
      this.render();
      await this.fire();
      return {
        kind: 'ok',
        msg: loc('Volltreffer – genau durch deine Punkte!', 'Spot on – right through your dots!'),
        explain: { text: symmetryExplain(this.s.rise) },
      };
    }
    for (const k of wrong) {
      this.marks[k] = 'wrong';
      restart(this.table.inputs[k + 1], 'shake');
    }
    // the first wrong cell is the one to fix: all heights before it are right
    const k = wrong[0];
    const t = k + 1;
    this.select(k);
    let msg =
      tableMistake(this.s, t, this.value(k)!) ??
      (wrong.length === 1
        ? loc(`Die Höhe bei Takt ${t} stimmt noch nicht.`, `The height at tick ${t} is not right yet.`)
        : loc(`${wrong.length} Höhen stimmen noch nicht (rot). Fang bei Takt ${t} an.`, `${wrong.length} heights are not right yet (red). Start at tick ${t}.`));
    const followUp = wrong.length > 1 && wrong.slice(1).every((j) => this.value(j) === (this.value(j - 1) ?? NaN) + tickChange(this.s.rise, j + 1));
    if (followUp)
      msg = joinLoc([
        msg,
        loc('Danach hast du richtig weitergerechnet – nur eben mit der falschen Zahl.', 'After that you calculated correctly – just with the wrong number.'),
      ]);
    return { kind: 'wrong', msg };
  }

  async solve(): Promise<HintContent> {
    this.mentors.hide();
    this.highlight(null);
    for (const k of this.open()) {
      this.marks[k] = 'right';
      if (this.value(k) === this.hs[k]) continue;
      this.num.set(k, this.hs[k]);
      this.num.sel = k;
      this.render();
      restart(this.table.inputs[k + 1], 'pop');
      audio.click();
      await wait(0.35);
    }
    this.num.sel = -1;
    this.render();
    await this.fire();
    return { text: tableExplain(this.s) };
  }

  private idea(): Loc {
    const r = this.s.rise;
    return loc(
      `*Neue Höhe = alte Höhe + Änderung.* Am Anfang ist die Kugel auf Höhe 0: 0 + ${r} = ${r}. Ist die Änderung negativ, wird die Kugel wieder *tiefer*.`,
      `*New height = old height + change.* At the start the ball is at height 0: 0 + ${r} = ${r}. When the change is negative, the ball goes *down* again.`,
    );
  }

  /** Points at the first cell that is still empty or wrong, and at what it is calculated from. */
  private tip(): HintContent {
    const k = this.open().find((j) => this.value(j) !== this.hs[j]);
    if (k === undefined) return { text: loc('Alle Höhen stimmen – prüf die Tabelle!', 'All heights are right – check the table!') };
    const t = k + 1;
    const prev = heightAt(this.s.rise, t - 1);
    const c = tickChange(this.s.rise, t);
    this.select(k);
    this.highlight(k);
    return {
      text: loc(
        `Schau auf Takt ${t}: Vorher war die Kugel auf Höhe ${fmt(prev)}, die Änderung ist ${fmtSigned(c)}. Rechne ${tableTerm(this.s, t)} = ?`,
        `Look at tick ${t}: before, the ball was at height ${fmt(prev)}, and the change is ${fmtSigned(c)}. Calculate ${tableTerm(this.s, t)} = ?`,
      ),
    };
  }
}
const FIRE = loc('Feuer!', 'Fire!');

const AIM_TASK: Record<AimTask['kind'], (t: AimTask) => Loc> = {
  land: ({ target: { x } }) =>
    loc(
      `Triff die Scheibe auf der Korallensäule: bei x = ${x}, auf Deckhöhe 0. Stell *Steigung* und *Pulver* ein, dann „Feuer!“.`,
      `Hit the target on the coral pillar: at x = ${x}, at deck height 0. Set the *rise* and the *powder*, then “Fire!”.`,
    ),
  below: ({ target: { x, h } }) =>
    loc(
      `Ein Pulverfass von Minusbart treibt bei x = ${x} – auf Höhe ${fmt(h)}, also *unter* Deckhöhe. Versenk es!`,
      `One of Minusbeard’s powder kegs is drifting at x = ${x} – at height ${fmt(h)}, that is *below* deck height. Sink it!`,
    ),
  obstacle: ({ target: { x, h } }) =>
    loc(
      `Triff die Scheibe bei x = ${x} auf Höhe ${fmt(h)}. Aber Vorsicht: Davor ragt ein Fels aus dem Wasser!`,
      `Hit the target at x = ${x}, height ${fmt(h)}. But careful: a rock sticks out of the water in front of it!`,
    ),
  rock: ({ target: { x, h } }) =>
    loc(
      `Triff die Schwachstelle von Minusbarts Felsen: den Riss bei x = ${x} auf Höhe ${fmt(h)}. Über den Felsen kommt keine Kugel drüber!`,
      `Hit the weak spot of Minusbeard’s rock: the crack at x = ${x}, height ${fmt(h)}. No ball gets over the rock!`,
    ),
};

const KEG =
  '<svg viewBox="0 0 24 28" width="24" height="28" aria-hidden="true">' +
  '<path d="M5 2 H19 Q23.5 14 19 26 H5 Q0.5 14 5 2 Z" fill="#8a5a2c" stroke="#3e2714" stroke-width="1.6"/>' +
  '<path d="M3.2 8 H20.8 M3.2 20 H20.8" stroke="#2a2e33" stroke-width="2.2"/>' +
  '<path d="M9 4 Q7.5 14 9 24" stroke="#c48a4e" stroke-width="1.4" fill="none"/></svg>';

/** How an aiming round looks and talks elsewhere than in the lagoon (out at sea on the voyage). */
export interface AimStyle {
  /** The task text; undefined: the one from the lagoon. */
  task?: (t: AimTask) => Loc | undefined;
  intro?: (m: Mentors, t: AimTask) => Promise<void>;
  /** Minusbart's skull targets instead of the red and white discs. */
  skull?: boolean;
}

/** The player sets rise and powder and fires at a target. */
class AimRound implements PanelTask {
  readonly task: Loc;
  readonly checkLabel = FIRE;
  readonly hints: (() => HintContent)[];
  hintSlot?: HTMLElement;
  private readonly view: CannonView;
  private readonly table = new FlightTable(AIM_TICKS);
  private readonly riseVal = el('div', 'cn-val');
  private readonly powderVal = el('div', 'cn-val');
  private readonly steps: HTMLButtonElement[] = [];
  private readonly kegs: HTMLButtonElement[] = [];
  private shot: Shot = { rise: RISE_MIN, powder: POWDER_MIN };
  private enabled = true;

  constructor(
    private mentors: Mentors,
    private t: AimTask,
    private onShot: (s: Shot) => void,
    ship: number,
    private style: AimStyle = {},
  ) {
    this.view = new CannonView(ship, style.skull);
    this.view.setTask(t);
    this.task = style.task?.(t) ?? AIM_TASK[t.kind](t);
    this.hints = aimHints(t).map((h) => () => ({ text: h }));
  }

  mount(content: HTMLElement): void {
    const card = el('div', 'dive-card cn-dials');
    const rise = el('div', 'cn-dial');
    const down = button('−', () => this.setRise(this.shot.rise - 1), 'btn cn-step');
    const up = button('+', () => this.setRise(this.shot.rise + 1), 'btn cn-step');
    this.steps.push(down, up);
    rise.append(el('div', 'cn-name', loc('Steigung', 'Rise')), down, this.riseVal, up);
    const powder = el('div', 'cn-dial');
    const kegs = el('div', 'cn-kegs');
    for (let p = POWDER_MIN; p <= POWDER_MAX; p++) {
      const b = button(null, () => this.setPowder(p), 'cn-keg', KEG);
      b.title = String(p);
      this.kegs.push(b);
      kegs.append(b);
    }
    powder.append(el('div', 'cn-name', loc('Pulver', 'Powder')), kegs, this.powderVal);
    card.append(rise, powder);
    this.hintSlot = cannonLayout(content, this.view, this.table, this.mentors, card);
    this.apply(false);
  }

  /** Shows the dial setting: barrel, table columns and the marked target tick. */
  private apply(animate = true): void {
    const s = this.shot;
    this.riseVal.textContent = String(s.rise);
    this.powderVal.textContent = String(s.powder);
    this.kegs.forEach((b, i) => b.classList.toggle('on', i < s.powder));
    this.sync();
    this.view.setShot(s, animate);
    this.table.setShot(s);
    this.table.setGoal(this.t.target.x, s);
  }

  private sync(): void {
    const { rise } = this.shot;
    const on = this.enabled;
    this.steps[0].disabled = !on || rise <= RISE_MIN;
    this.steps[1].disabled = !on || rise >= RISE_MAX;
    this.kegs.forEach((b) => (b.disabled = !on));
  }

  private setRise(v: number): void {
    this.set({ ...this.shot, rise: clamp(v, RISE_MIN, RISE_MAX) });
  }

  private setPowder(v: number): void {
    this.set({ ...this.shot, powder: clamp(v, POWDER_MIN, POWDER_MAX) });
  }

  private set(s: Shot): void {
    if (!this.enabled || (s.rise === this.shot.rise && s.powder === this.shot.powder)) return;
    this.shot = s;
    this.view.fadeShots();
    this.apply();
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    const { rise, powder } = this.shot;
    const d = /^(?:Digit|Numpad)([1-8])$/.exec(e.code);
    if (d) this.setRise(Number(d[1]));
    else
      switch (e.code) {
        case 'ArrowUp':
        case 'KeyW':
          this.setRise(rise + 1);
          break;
        case 'ArrowDown':
        case 'KeyS':
          this.setRise(rise - 1);
          break;
        case 'ArrowRight':
        case 'KeyD':
          this.setPowder(powder + 1);
          break;
        case 'ArrowLeft':
        case 'KeyA':
          this.setPowder(powder - 1);
          break;
        default:
          return false;
      }
    audio.click();
    return true;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.sync();
  }

  async intro(): Promise<void> {
    const m = this.mentors;
    if (this.style.intro) return this.style.intro(m, this.t);
    const { x } = this.t.target;
    switch (this.t.kind) {
      case 'land':
        await m.say(
          'egon',
          loc(
            'Genug gerechnet – jetzt wird gezielt! Du stellst *Steigung* und *Pulver* ein. Die Tabelle zeigt dir für jeden Takt die Änderung und wie weit die Kugel schon ist.',
            'Enough sums – now we aim! You set the *rise* and the *powder*. The table shows you the change for every tick and how far the ball has got.',
          ),
        );
        await m.say('pi', loc('Und die Höhen? Da stehen nur Fragezeichen.', 'And the heights? There are only question marks.'));
        m.show(
          'egon',
          loc(
            `Die rechnest du selbst aus, Federvieh – oder ihr feuert und schaut zu. Ist eine Spalte gelb, ist die Kugel in diesem Takt bei x = ${x}.`,
            `You work those out yourselves, featherbrain – or you fire and watch. If a column turns yellow, that is the tick when the ball is at x = ${x}.`,
          ),
        );
        return;
      case 'below':
        await m.say(
          'egon',
          loc(
            'Da! Ein Pulverfass von Minusbart treibt in der Lagune. Es liegt *unter* unserem Deck – also bei einer *negativen* Höhe.',
            'Look! One of Minusbeard’s powder kegs is drifting in the lagoon. It lies *below* our deck – so at a *negative* height.',
          ),
        );
        m.show('egon', loc('Versenk es! Rumms!', 'Sink it! Kaboom!'));
        return;
      case 'obstacle':
        await m.say(
          'egon',
          loc(
            'Jetzt wird’s knifflig: Vor der Scheibe ragt ein Fels aus dem Wasser. Eine flache Kugel kracht dagegen.',
            'Now it gets tricky: a rock sticks out of the water in front of the target. A flat shot crashes into it.',
          ),
        );
        m.show('egon', loc('Triff die Scheibe dahinter – aber knutsch nicht den Felsen!', 'Hit the target behind it – but don’t kiss the rock!'));
        return;
      case 'rock':
        await m.say(
          'egon',
          loc(
            'Da ist er: Minusbarts Felsen im Riff-Tor. Siehst du den Riss? Das ist seine *Schwachstelle*.',
            'There it is: Minusbeard’s rock in the reef gate. See the crack? That is its *weak spot*.',
          ),
        );
        await m.say('pi', loc('Und wenn wir einfach drüber schießen?', 'And if we just shoot over it?'));
        m.show(
          'egon',
          loc('Bringt nichts, Federvieh. Triff den Riss, dann zerbröselt der ganze Brocken!', 'No use, featherbrain. Hit the crack, and the whole thing crumbles!'),
        );
    }
  }

  /** Fires; the table fills in the heights of the ticks the ball reaches. */
  private async fire(s: Shot): Promise<boolean> {
    const f = fly(s, this.t.target, this.t.obstacles);
    this.table.setShot(s);
    this.table.setGoal(this.t.target.x, s);
    let reached = 0;
    await this.view.fire(f, (tick) => {
      if (tick > AIM_TICKS) return;
      reached = tick;
      this.table.setHeight(tick, heightAt(s.rise, tick));
      this.table.setNow(tick);
    });
    for (let tick = reached + 1; tick <= AIM_TICKS; tick++) this.table.setHeight(tick, null, true);
    this.table.setNow(-1);
    return f.result === 'hit';
  }

  async evaluate(): Promise<EvalResult> {
    this.mentors.hide();
    const s = { ...this.shot };
    if (await this.fire(s)) {
      this.onShot(s);
      return { kind: 'ok', explain: { text: aimExplain(this.t, s) } };
    }
    return { kind: 'wrong', msg: missText(this.t, s) };
  }

  async solve(): Promise<HintContent> {
    this.mentors.hide();
    this.shot = { ...this.t.solution };
    this.view.fadeShots();
    this.apply();
    await wait(0.6);
    await this.fire(this.shot);
    this.onShot(this.shot);
    return { text: aimExplain(this.t) };
  }
}

/** The shots in the 3D world. */
export interface CannonScene {
  /** Sets up the targets of a task (called when the task is made). */
  show(task: CannonTask): void;
  /** The successful (or shown) shot, with the panel hidden. */
  fire(task: CannonTask, shot: Shot): Promise<void>;
  /** Removes what is left of the targets. */
  clear(): void;
}

export interface CannonOpts {
  rng: Rng;
  /** Default: the practice in the lagoon; ['rock'] for the reef gate. */
  kinds?: CannonKind[];
  startRound?: number;
  onProgress?: (nextRound: number) => void;
  /** Scenes before/after a round (panel hidden); after the round the 3D scene fires first. */
  before?: (round: number) => Promise<void>;
  after?: (round: number) => Promise<void>;
  scene?: CannonScene;
  /** The number on the ship's pennant. */
  ship?: number;
}

export interface CannonRoundOpts {
  rng: Rng;
  kind: CannonKind;
  mentors: Mentors;
  scene?: CannonScene;
  ship?: number;
  style?: AimStyle;
  before?: () => Promise<void>;
  after?: () => Promise<void>;
}

/** One cannon round for a panel puzzle; with a scene the successful shot is fired in 3D before `after`. */
export function cannonRound(o: CannonRoundOpts): PanelRound {
  const { rng, kind, mentors, scene, ship = 2, style, after } = o;
  let last: { task: CannonTask; shot: Shot } | null = null;
  return {
    make: () => {
      const task = genCannonTask(rng, kind);
      last = null;
      scene?.show(task);
      const done = (shot: Shot) => (last = { task, shot });
      return task.kind === 'table' ? new TableRound(mentors, task, done, ship) : new AimRound(mentors, task, done, ship, style);
    },
    before: o.before,
    after:
      scene || after
        ? async () => {
            if (scene && last) await scene.fire(last.task, last.shot);
            await after?.();
          }
        : undefined,
  };
}

/** Egon's cannon practice: the flight table, then three targets – or the rock in the reef gate. */
export function runCannonPuzzle(ctx: PuzzleCtx, opts: CannonOpts): Promise<PuzzleResult> {
  const mentors = new Mentors(ctx);
  const { scene, before, after, ship = 2 } = opts;
  const kinds = opts.kinds ?? CANNON_ROUNDS;
  const rounds = kinds.map((kind, r) =>
    cannonRound({ rng: opts.rng, kind, mentors, scene, ship, before: before && (() => before(r)), after: after && (() => after(r)) }),
  );
  const gate = kinds.length === 1 && kinds[0] === 'rock';
  return runPanelPuzzle(ctx, {
    title: gate ? loc('Der Felsen im Riff-Tor', 'The Rock in the Reef Gate') : loc('Kanonenübung', 'Cannon Practice'),
    width: 1000,
    className: 'dive-panel',
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
  }).then((res) => {
    scene?.clear();
    return res;
  });
}
