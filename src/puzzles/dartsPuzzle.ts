import { loc, type Loc } from '../loc';
import { tr } from '../i18n';
import { audio } from '../audio';
import { ease, lerp, tween, wait } from '../engine/tween';
import type { Rng } from '../math/rng';
import { MINUS, fmt, fmtTerm } from '../math/integers';
import {
  BOARD,
  BULL,
  DARTS_ROUNDS,
  countMistake,
  countRests,
  dartsSum,
  dartsTerm,
  distance,
  distanceMistake,
  finishCheck,
  genDartsTask,
  matchCheck,
  matchSolution,
  scoreMistake,
  scoreSteps,
  sectorAngle,
  sectorOf,
  targetCheck,
  targetSolution,
  type DartsKind,
  type DartsTask,
} from '../math/darts';
import { BOARD_COLORS, DART_COLORS, RIM, RING, type Hit, type Thrower } from '../world/dartboard';
import { button, el, nbspMath, numHtml, termHtml, type Text } from '../ui/dom';
import { numberLineSvg, revealInPanel, type HintContent, type PuzzleCtx, type PuzzleResult } from './common';
import { svgEl } from './diveScene';
import { Mentors } from './mentors';
import { NumEntry } from './numEntry';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask } from './panelPuzzle';

type ScoreTask = Extract<DartsTask, { kind: 'score' }>;
type TargetTask = Extract<DartsTask, { kind: 'target' }>;
type CountTask = Extract<DartsTask, { kind: 'countdown' }>;
type MatchTask = Extract<DartsTask, { kind: 'match' }>;

/** The darts of a won round, thrown again on the real board in the pub (panel hidden). */
export interface DartsScene {
  /** `stuck` darts are in the board already; `hits` are thrown by Poly one after the other. */
  play(hits: Hit[], stuck?: Hit[]): Promise<void>;
  /** Pulls all darts out of the 3D board. */
  clear(): void;
}

export interface DartsOpts {
  rng: Rng;
  startRound?: number;
  onProgress?: (nextRound: number) => void;
  /** Scenes before/after a round (panel hidden); `after` runs once the darts have been replayed in the pub. */
  before?: (round: number) => Promise<void>;
  after?: (round: number) => Promise<void>;
  scene?: DartsScene;
}

/**
 * Darts in Penny's pub: Minusbart's real score, throwing a target total, the pirate countdown to exactly 0
 * and the final against Minusbart – closer to zero wins the sabre.
 */
export async function runDartsPuzzle(ctx: PuzzleCtx, opts: DartsOpts): Promise<PuzzleResult> {
  const { rng, before, after, scene } = opts;
  const m = new Mentors(ctx, 'penny', 'minusbart');
  let last: DartsRound | null = null;
  const make = (kind: DartsKind, first: boolean): DartsRound => {
    switch (kind) {
      case 'score':
        return new ScoreRound(m, genDartsTask(rng, kind) as ScoreTask, first);
      case 'target':
        return new TargetRound(m, genDartsTask(rng, kind) as TargetTask);
      case 'countdown':
        return new CountRound(m, genDartsTask(rng, kind) as CountTask, first);
      case 'match':
        return new MatchRound(m, genDartsTask(rng, kind) as MatchTask, rng, first);
    }
  };
  const rounds: PanelRound[] = DARTS_ROUNDS.map((kind, r) => ({
    make: (variant) => (last = make(kind, !variant)),
    before: before && (() => before(r)),
    after: async () => {
      const rp = last?.replay;
      if (scene && rp) await scene.play(rp.hits, rp.stuck);
      await after?.(r);
    },
  }));
  const res = await runPanelPuzzle(ctx, {
    title: loc('Darts um den Säbel', 'Darts for the Sabre'),
    width: 1000,
    className: 'darts-panel',
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
  });
  scene?.clear();
  return res;
}

// ---------- the board (SVG) ----------

/** The face radius in SVG units: a hit's `r` is a fraction of it, as on the 3D board. */
const U = 100;
const R = U * RIM;
const RF = R * RING.fields;
const RB = R * RING.bull;
const N = BOARD.length;
const HALF = Math.PI / N;
/** All fields Poly can hit, the bull included. */
const ALL = [...BOARD, BULL];

const q = (v: number) => Math.round(v * 100) / 100;
/** Point at angle a (clockwise from the top) and distance r from the centre (SVG: y points down). */
const pt = (a: number, r: number): [number, number] => [Math.sin(a) * r, -Math.cos(a) * r];

/** Outline of a ring sector from angle a0 to a1 between the radii r0 and r1. */
function wedge(a0: number, a1: number, r0: number, r1: number): string {
  const p = (a: number, r: number) => pt(a, r).map(q).join(' ');
  return `M${p(a0, r1)}A${q(r1)} ${q(r1)} 0 0 1 ${p(a1, r1)}L${p(a1, r0)}A${q(r0)} ${q(r0)} 0 0 0 ${p(a0, r0)}Z`;
}

const circlePath = (r: number) => `M0 ${q(-r)}A${q(r)} ${q(r)} 0 1 1 0 ${q(r)}A${q(r)} ${q(r)} 0 1 1 0 ${q(-r)}Z`;
/** Index of a field's sector; the bull is N. */
const fieldIdx = (f: number) => (f === BULL ? N : sectorOf(f));
const idxField = (i: number) => (i === N ? BULL : BOARD[i]);
/** A field with its number in the ring (the bull: just the bull). */
const outline = (i: number) => (i === N ? circlePath(RB) : wedge(sectorAngle(i) - HALF, sectorAngle(i) + HALF, RB, R));

/** Which way a stuck dart's flights point (degrees): towards the thrower – Poly stands right, Minusbart left. */
const TAIL: Record<Thrower, number> = {
  poly: (Math.atan2(0.9, 0.42) * 180) / Math.PI,
  minusbart: (Math.atan2(0.9, -0.42) * 180) / Math.PI,
};
const SIDE: Record<Thrower, number> = { poly: 1, minusbart: -1 };

/** A dart from the thrower's view: tip at the origin, body along +x. */
function dartBody(color: string, shadow: boolean): string {
  const f = (c: string) => (shadow ? '#000' : c);
  const s = shadow ? '' : ' stroke="#3a2a10" stroke-width=".7"';
  return (
    `<path d="M0 0L7.5 -1.2L7.5 1.2Z" fill="${f('#dfe3e8')}"/>` +
    `<rect x="7" y="-2.5" width="10.5" height="5" rx="1.6" fill="${f('#c99a3c')}"${s}/>` +
    (shadow ? '' : '<path d="M10 -2.3V2.3M12.5 -2.3V2.3M15 -2.3V2.3" stroke="#7a5a1c" stroke-width=".6"/>') +
    `<rect x="17" y="-1" width="8" height="2" fill="${f('#2b2b2b')}"/>` +
    `<path d="M23 0L28 -6.8L34.5 -4.8L33.2 0L34.5 4.8L28 6.8Z" fill="${f(color)}"${s}/>`
  );
}

interface DartRec {
  hit: Hit;
  g: SVGGElement;
  gone: boolean;
}

/**
 * Penny's dartboard as a picture to throw at: tap a field (or aim with the arrow keys and throw with Space).
 * Darts fly in from the thrower's corner and stay until they are pulled.
 */
class Board {
  readonly svg = svgEl('svg', { class: 'dt-board', viewBox: '-100 -100 200 200' });
  readonly keys = el(
    'div',
    'dt-keys hidden',
    loc('←/→ zielen · ↑/↓ Bull · Leertaste: werfen · ⌫ Pfeil ziehen', '←/→ aim · ↑/↓ bull · Space: throw · ⌫ pull a dart'),
  );
  onPick: (field: number) => void = () => {};
  private readonly secs: SVGGElement[] = [];
  private readonly hls: SVGElement[] = [];
  private readonly marks: SVGGElement;
  private readonly aimPath: SVGPathElement;
  private readonly layer: SVGGElement;
  private readonly darts: DartRec[] = [];
  private live = false;
  private enabled = true;
  private flying = 0;
  private aim = 0;
  private lastSector = 0;
  private aimShown = false;
  private hover = -1;

  constructor() {
    const C = BOARD_COLORS;
    const svg = this.svg;
    svg.setAttribute('aria-label', tr(loc('Dartscheibe', 'Dartboard')));
    svgEl('circle', { r: q(R), fill: C.ring }, svg);
    for (let i = 0; i < N; i++) {
      const v = BOARD[i];
      const a = sectorAngle(i);
      const g = svgEl('g', { class: 'dt-sec' }, svg);
      svgEl('path', { d: wedge(a - HALF, a + HALF, RB, RF), fill: (v > 0 ? C.pos : C.neg)[i % 2] }, g);
      const [x, y] = pt(a, (R + RF) / 2);
      const attrs = { x: q(x), y: q(y), dy: '.35em', 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 900 };
      svgEl('text', { ...attrs, fill: v > 0 ? C.numPos : C.numNeg }, g, fmt(v));
      this.hls[i] = svgEl('path', { class: 'dt-hl', d: outline(i) }, g);
      this.secs[i] = g;
    }
    const wires = svgEl('g', { class: 'dt-wires', stroke: C.wire, 'stroke-width': 0.6, fill: 'none' }, svg);
    for (let i = 0; i < N; i++) {
      const a = sectorAngle(i) - HALF;
      const [x0, y0] = pt(a, RB);
      const [x1, y1] = pt(a, RF);
      svgEl('line', { x1: q(x0), y1: q(y0), x2: q(x1), y2: q(y1) }, wires);
    }
    for (const r of [RF, R * 0.47]) svgEl('circle', { r: q(r) }, wires);
    const bull = svgEl('g', { class: 'dt-sec' }, svg);
    svgEl('circle', { r: q(RB), fill: C.bull, stroke: C.wire, 'stroke-width': 0.6 }, bull);
    svgEl('text', { dy: '.35em', 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 900, fill: '#1b1b1b' }, bull, '0');
    this.hls[N] = svgEl('circle', { class: 'dt-hl', r: q(RB) }, bull);
    this.secs[N] = bull;
    this.marks = svgEl('g', { class: 'dt-marks' }, svg);
    this.aimPath = svgEl('path', { class: 'dt-aim hidden' }, svg);
    this.layer = svgEl('g', { class: 'dt-darts' }, svg);
    // click, not pointerdown: scrolling the panel on a phone must not throw a dart
    svg.addEventListener('click', (e) => {
      if (!this.live || !this.enabled || this.flying) return;
      const f = this.fieldAt(e.clientX, e.clientY);
      if (f === null) return;
      this.hideAim();
      this.onPick(f);
    });
    svg.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const f = this.live && this.enabled ? this.fieldAt(e.clientX, e.clientY) : null;
      this.setHover(f === null ? -1 : fieldIdx(f));
    });
    svg.addEventListener('pointerleave', () => this.setHover(-1));
  }

  get busy(): boolean {
    return this.flying > 0;
  }

  /** The field under a screen point, or null outside the board. */
  private fieldAt(cx: number, cy: number): number | null {
    const m = this.svg.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    const r = Math.hypot(p.x, p.y);
    if (r > R + 1) return null;
    if (r <= RB) return BULL;
    let a = Math.atan2(p.x, -p.y);
    if (a < 0) a += 2 * Math.PI;
    return BOARD[Math.round(a / (2 * HALF)) % N];
  }

  private setHover(i: number): void {
    if (i === this.hover) return;
    this.secs[this.hover]?.classList.remove('hover');
    this.hover = i;
    this.secs[i]?.classList.add('hover');
  }

  /** Taps throw darts (otherwise the board is just a picture). */
  setLive(on: boolean): void {
    this.live = on;
    this.update();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.update();
  }

  private update(): void {
    const on = this.live && this.enabled;
    this.svg.classList.toggle('live', on);
    this.keys.classList.toggle('hidden', !this.live);
    if (!on) {
      this.setHover(-1);
      this.hideAim();
    }
  }

  private showAim(): void {
    this.aimShown = true;
    this.secs.forEach((s, i) => s.classList.toggle('aim', i === this.aim));
    this.aimPath.setAttribute('d', outline(this.aim));
    this.aimPath.classList.remove('hidden');
  }

  private hideAim(): void {
    this.aimShown = false;
    this.secs[this.aim]?.classList.remove('aim');
    this.aimPath.classList.add('hidden');
  }

  /** ←/→ (A/D) move the aim around the board, ↑/↓ (W/S) jump to the bull and back, Space throws. */
  aimKey(e: KeyboardEvent): boolean {
    if (!this.live || !this.enabled) return false;
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
      case 'ArrowRight':
      case 'KeyD': {
        if (this.aimShown) {
          const d = e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : 1;
          this.aim = this.aim === N ? this.lastSector : (this.aim + d + N) % N;
          this.lastSector = this.aim;
          audio.click();
        }
        this.showAim();
        return true;
      }
      case 'ArrowUp':
      case 'ArrowDown':
      case 'KeyW':
      case 'KeyS':
        if (this.aimShown) {
          this.aim = this.aim === N ? this.lastSector : N;
          audio.click();
        }
        this.showAim();
        return true;
      case 'Space':
        // the first press only shows where Poly aims
        if (!this.aimShown) this.showAim();
        else if (!this.flying) this.onPick(idxField(this.aim));
        return true;
    }
    return false;
  }

  /** Gold outlines around fields (an empty list clears them). */
  mark(fields: readonly number[]): void {
    this.marks.replaceChildren();
    for (const f of fields) svgEl('path', { class: 'dt-mark', d: outline(fieldIdx(f)) }, this.marks);
  }

  flash(field: number): void {
    this.hls[fieldIdx(field)]?.animate([{ opacity: 0 }, { opacity: 0.75 }, { opacity: 0 }], { duration: 650, easing: 'ease-out' });
  }

  recs(who: Thrower): DartRec[] {
    return this.darts.filter((d) => d.hit.who === who);
  }

  /** The fields of someone's darts in the board, in throwing order. */
  fields(who: Thrower): number[] {
    return this.recs(who).map((d) => d.hit.field);
  }

  hits(who: Thrower): Hit[] {
    return this.recs(who).map((d) => d.hit);
  }

  /** Where in the field a dart sticks: somewhere inside, as far as possible from the darts already there. */
  private place(field: number, who: Thrower): Hit {
    let best: Hit = { field, who, a: 0, r: 0 };
    let bestD = -1;
    for (let k = 0; k < 12; k++) {
      let a: number;
      let r: number;
      if (field === BULL) {
        a = Math.random() * 2 * Math.PI;
        r = (Math.random() * 0.6 * RB) / U;
      } else {
        a = sectorAngle(sectorOf(field)) + (Math.random() * 2 - 1) * 0.55 * HALF;
        r = (RB + (RF - RB) * (0.28 + Math.random() * 0.42)) / U;
      }
      const [x, y] = pt(a, r * U);
      let d = Infinity;
      for (const o of this.darts) {
        const [ox, oy] = pt(o.hit.a, o.hit.r * U);
        d = Math.min(d, Math.hypot(x - ox, y - oy));
      }
      if (d > bestD) {
        bestD = d;
        best = { field, who, a, r };
      }
    }
    return best;
  }

  /** A dart flies in from the thrower's corner and sticks (fast: it is simply there). */
  async throwAt(field: number, who: Thrower, fast = false): Promise<Hit> {
    const hit = this.place(field, who);
    const g = svgEl('g', { class: `dt-dart ${who}` }, this.layer);
    const rot = q(TAIL[who]);
    g.innerHTML =
      `<g transform="translate(2.6 2.2) rotate(${rot})" opacity=".32">${dartBody('', true)}</g>` +
      `<g transform="rotate(${rot})">${dartBody(DART_COLORS[who], false)}</g>`;
    const rec: DartRec = { hit, g, gone: false };
    this.darts.push(rec);
    const [x, y] = pt(hit.a, hit.r * U);
    const at = (tx: number, ty: number, s = 1, turn = 0) =>
      g.setAttribute('transform', `translate(${q(tx)} ${q(ty)}) rotate(${q(turn)}) scale(${q(s)})`);
    if (fast) {
      at(x, y);
      return hit;
    }
    this.flying++;
    this.hideAim();
    const [x0, y0] = [SIDE[who] * 95, 120];
    at(x0, y0, 2.6);
    audio.swish();
    await tween(0.34, (k) => at(lerp(x0, x, k), lerp(y0, y, k) - Math.sin(Math.PI * k) * 28, lerp(2.6, 1, k)), ease.out);
    this.flying--;
    audio.dart();
    void tween(0.32, (k) => !rec.gone && at(x, y, 1, Math.sin(k * Math.PI * 4) * 6 * (1 - k)), ease.linear);
    return hit;
  }

  /** Pulls a dart out: it comes towards the viewer and fades. */
  pull(rec: DartRec): Promise<void> {
    if (rec.gone) return Promise.resolve();
    rec.gone = true;
    const i = this.darts.indexOf(rec);
    if (i >= 0) this.darts.splice(i, 1);
    audio.click();
    const [x, y] = pt(rec.hit.a, rec.hit.r * U);
    const t = (TAIL[rec.hit.who] * Math.PI) / 180;
    const [dx, dy] = [Math.cos(t) * 12, Math.sin(t) * 12];
    return tween(
      0.28,
      (k) => {
        rec.g.setAttribute('transform', `translate(${q(x + dx * k)} ${q(y + dy * k)}) scale(${q(1 + 0.5 * k)})`);
        rec.g.setAttribute('opacity', String(q(1 - k)));
      },
      ease.in,
    ).then(() => rec.g.remove());
  }

  /** Pulls all darts (of one thrower), one after the other. */
  async pullAll(who?: Thrower): Promise<void> {
    const list = this.darts.filter((d) => !who || d.hit.who === who);
    if (!list.length) return;
    for (const d of list) {
      void this.pull(d);
      await wait(0.09);
    }
    await wait(0.28);
  }

  /** Waits until no dart is in the air. */
  async settle(): Promise<void> {
    while (this.flying) await wait(0.05);
  }
}

// ---------- shared pieces of the rounds ----------

/** Restarts a one-shot CSS animation class. */
function flash(e: HTMLElement, cls: string): void {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}

/** Coloured numbers in a calculation. */
const mathHtml = (s: string): string => termHtml(nbspMath(s));
/** "5 + (−3) + 2 = 2 + 2 = 4" → "5 + (−3) + 2 = 2 + 2 = ?" */
const openEnd = (s: string): string => s.replace(/ = [^=]+$/, ' = ?');
const op = (s: string): HTMLElement => el('span', 'dt-op', s);

function span(cls: string, html: string): HTMLElement {
  const e = el('span', cls);
  e.innerHTML = html;
  return e;
}

const sortedKey = (a: readonly number[]) => [...a].sort((x, y) => x - y).join();
/** The same fields, in any order. */
const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && sortedKey(a) === sortedKey(b);
/** "1 Punkt", "−7 Punkte". */
const points = (v: number): Loc => (Math.abs(v) === 1 ? loc(`${fmt(v)} Punkt`, `${fmt(v)} point`) : loc(`${fmt(v)} Punkte`, `${fmt(v)} points`));

const SAME_AGAIN = loc('Genau das hattest du eben schon – versuch etwas anderes!', 'You just tried exactly that – try something else!');
const THREE_IN = loc(
  'Drei Pfeile stecken schon. Tipp einen Pfeil auf der Tafel an, um ihn zu ziehen.',
  'Three darts are in already. Tap a dart on the slate to pull it out.',
);

/** Fields for the missing darts so that all three make the target and keep the plus/minus rule (null: impossible). */
function complete(target: number, picks: readonly number[]): number[] | null {
  const n = 3 - picks.length;
  if (n < 0) return null;
  const dir = Math.sign(target - dartsSum(picks)) || 1;
  // small fields first, the needed sign first, the bull last: the simplest example for a hint
  const order = [...BOARD].sort((a, b) => Math.abs(a) - Math.abs(b) || (Math.sign(b) === dir ? 1 : 0) - (Math.sign(a) === dir ? 1 : 0));
  order.push(BULL);
  const rec = (rest: number[]): number[] | null => {
    if (rest.length === n) return targetCheck(target, [...picks, ...rest]) ? null : rest;
    for (const f of order) {
      const r = rec([...rest, f]);
      if (r) return r;
    }
    return null;
  };
  return rec([]);
}

/** Another way to throw the target than the player's, for the explanation. */
function otherSolution(target: number, picks: readonly number[]): number[] {
  const s = targetSolution(target);
  if (!same(s, picks)) return s;
  const dir = Math.sign(target);
  for (let against = 2; against <= 10; against++)
    for (let a = 10; a >= 1; a--) {
      const b = Math.abs(target) + against - a;
      if (b >= 1 && b <= 10) return [dir * a, dir * b, -dir * against];
    }
  return s;
}

/** Opposite numbers first (together they make 0), otherwise as thrown. */
function addOrder(darts: readonly number[]): number[] {
  const [a, b, c] = darts;
  if (a === -b) return [a, b, c];
  if (a === -c) return [a, c, b];
  if (b === -c) return [b, c, a];
  return [...darts];
}

/** The darts as jumps on the number line, starting at 0. */
function walkSvg(order: readonly number[]): string {
  const stops = [0];
  for (const d of order) stops.push(stops[stops.length - 1] + d);
  const arcs = order.map((_, i) => ({ from: stops[i], to: stops[i + 1] }));
  return numberLineSvg(Math.min(...stops) - 1, Math.max(...stops) + 1, [{ v: stops[stops.length - 1] }], arcs);
}

/** A typed number on the slate ("?" while empty). */
function entryHtml(num: NumEntry, k: number): string {
  const v = num.value(k);
  if (v !== null) return numHtml(v);
  return num.entry[k] === MINUS ? '<span class="num neg">−</span>' : '<span class="dt-q">?</span>';
}

type Mark = 'wrong' | 'right' | null;

/** A result box on the slate ("?" while unknown). */
function setRes(e: HTMLElement, v: number | null, mark: Mark = null): void {
  e.innerHTML = v === null ? '<span class="dt-q">?</span>' : numHtml(v);
  e.classList.toggle('right', mark === 'right');
  e.classList.toggle('wrong', mark === 'wrong');
}

interface Field {
  el: HTMLButtonElement;
  mark: Mark;
}

/**
 * A round at Penny's dartboard: the board on the left; on the right the slate (Minusbart's darts, the
 * calculations, Poly's darts), the keypad or the dart tools, the bubbles and Pi's hints.
 */
abstract class DartsRound implements PanelTask {
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.tip()];
  readonly hintSlot = el('div', 'dt-hint');
  /** The darts to throw again in the pub once the round is won. */
  replay: { hits: Hit[]; stuck?: Hit[] } | null = null;
  protected readonly board = new Board();
  protected readonly slate = el('div', 'dt-slate');
  protected readonly num: NumEntry | null;
  protected readonly fields: Field[] = [];
  /** Poly's darts on the slate, in throwing order; a tap pulls the dart out again. */
  protected readonly slots: { el: HTMLButtonElement; bracket: boolean }[] = [];
  protected enabled = true;
  /** Poly is throwing: the board is live, the keypad put away. */
  protected throwing = false;
  /** The fields of the last wrong throw: the same throw again is not a new attempt. */
  protected lastWrong: number[] | null = null;
  private readonly work = el('div', 'dt-work');
  private readonly tools = el('div', 'dt-tools hidden');
  private readonly pullBtn = button(loc('↶ Pfeil ziehen', '↶ Pull a dart'), () => this.pullLast(), 'btn dt-tool');
  private readonly layout = el('div', 'dt-layout');
  private readonly boardBox = el('div', 'dt-board-box');

  constructor(
    protected readonly m: Mentors,
    readonly task: Text,
    nums: number,
  ) {
    this.num = nums ? new NumEntry(nums, (k) => this.edited(k)) : null;
    this.board.onPick = (f) => {
      if (this.enabled && this.throwing && !this.board.busy) this.pick(f);
    };
  }

  /** Fills the slate (once, on mount). */
  protected abstract build(): void;
  protected abstract idea(): HintContent;
  protected abstract tip(): HintContent;
  abstract evaluate(): EvalResult | Promise<EvalResult>;
  abstract solve(): HintContent | Promise<HintContent>;

  mount(content: HTMLElement): void {
    this.m.hide();
    this.boardBox.append(this.board.svg, this.board.keys);
    this.work.append(this.slate);
    if (this.num) this.work.append(this.num.pad);
    this.tools.append(this.pullBtn);
    const side = el('div', 'dt-side');
    side.append(this.work, this.tools, ...this.m.els, this.hintSlot);
    this.layout.append(this.boardBox, side);
    content.append(this.layout);
    this.build();
    if (this.num && !this.throwing) this.num.select(0);
    this.render();
  }

  protected head(t: Loc): void {
    this.slate.append(el('div', 'dt-head', t));
  }

  protected line(...parts: (Node | string)[]): HTMLElement {
    const l = el('div', 'dt-line');
    l.append(...parts);
    this.slate.append(l);
    return l;
  }

  protected addField(k: number): HTMLButtonElement {
    const b = button(null, () => this.select(k), 'dt-field');
    this.fields[k] = { el: b, mark: null };
    return b;
  }

  protected addSlot(bracket = true): HTMLButtonElement {
    const k = this.slots.length;
    const b = button(null, () => this.pullSlot(k), 'dt-slot');
    b.setAttribute('aria-label', tr(loc(`Pfeil ${k + 1}`, `Dart ${k + 1}`)));
    this.slots.push({ el: b, bracket });
    return b;
  }

  protected render(): void {
    const num = this.num;
    if (num)
      this.fields.forEach((f, k) => {
        const right = f.mark === 'right';
        f.el.innerHTML = entryHtml(num, k);
        f.el.classList.toggle('sel', !right && num.sel === k);
        f.el.classList.toggle('wrong', f.mark === 'wrong');
        f.el.classList.toggle('right', right);
        f.el.disabled = right || !this.enabled || this.throwing;
      });
    const darts = this.board.fields('poly');
    this.slots.forEach((s, k) => {
      const v = darts[k];
      const has = v !== undefined;
      s.el.innerHTML = has ? numHtml(v, s.bracket ? fmtTerm(v) : undefined) : '<span class="dt-q">?</span>';
      s.el.classList.toggle('full', has);
      s.el.disabled = !has || !this.enabled || !this.throwing;
    });
    this.pullBtn.disabled = !this.enabled || !darts.length;
  }

  /** Fields still to be filled in (not yet right). */
  protected open(): number[] {
    return this.fields.flatMap((f, k) => (f.mark === 'right' ? [] : [k]));
  }

  /** The player taps a field. */
  protected select(k: number): void {
    if (!this.enabled || this.throwing) return;
    this.focus(k);
  }

  /** Selects a field, also while the controls are disabled (checking, the solution). */
  protected focus(k: number): void {
    this.num?.select(k);
    this.render();
  }

  private step(d: number): void {
    const open = this.open();
    if (!open.length || !this.num) return;
    const i = open.indexOf(this.num.sel);
    this.focus(open[i < 0 ? (d > 0 ? 0 : open.length - 1) : (i + d + open.length) % open.length]);
  }

  protected edited(k: number): void {
    const f = this.fields[k];
    if (f) f.mark = null;
    this.render();
  }

  protected markField(k: number, mark: 'wrong' | 'right'): void {
    this.fields[k].mark = mark;
    if (mark === 'right' && this.num?.sel === k) {
      const next = this.open()[0];
      if (next === undefined) this.num.sel = -1;
      else this.num.select(next);
    }
    this.render();
    flash(this.fields[k].el, mark === 'wrong' ? 'shake' : 'pop');
  }

  /** Puts the keypad away and makes the board live (or the other way round). */
  protected setThrowing(on: boolean): void {
    this.throwing = on;
    this.num?.pad.classList.toggle('hidden', on);
    this.tools.classList.toggle('hidden', !on);
    this.layout.classList.toggle('throwing', on);
    this.board.setLive(on);
    if (on && this.num) this.num.sel = -1;
    this.render();
    // on a phone the panel may have scrolled down to the keypad
    if (on) requestAnimationFrame(() => revealInPanel(this.boardBox));
  }

  /** Poly picked a field on the live board. */
  protected pick(f: number): void {
    void this.throwPoly(f);
  }

  /** Poly's darts changed (a throw or a pull). */
  protected changed(): void {
    this.render();
  }

  protected async throwPoly(f: number): Promise<void> {
    this.m.hide();
    await this.board.throwAt(f, 'poly');
    this.changed();
  }

  /** Pulls Poly's last dart (the button, Backspace). */
  private pullLast(): void {
    const recs = this.board.recs('poly');
    if (recs.length) this.pullRec(recs[recs.length - 1]);
  }

  /** A tap on a dart on the slate pulls it out of the board. */
  private pullSlot(k: number): void {
    const rec = this.board.recs('poly')[k];
    if (rec) this.pullRec(rec);
  }

  private pullRec(rec: DartRec): void {
    if (!this.enabled || !this.throwing || this.board.busy) return;
    this.m.hide();
    void this.board.pull(rec);
    this.changed();
    // the next throw follows: on a phone a hint may have pushed the board up out of view
    revealInPanel(this.boardBox);
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    if (this.throwing) {
      if (e.code === 'Backspace' || e.code === 'Delete') {
        this.pullLast();
        return true;
      }
      return this.board.aimKey(e);
    }
    if (this.num?.key(e)) return true;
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
    this.num?.setEnabled(on);
    this.board.setEnabled(on);
    this.render();
  }
}

// ---------- round 1: Minusbart's real score ----------

class ScoreRound extends DartsRound {
  /** Minusbart's darts thrown so far (the term on the slate grows with them). */
  private shown = 0;
  private readonly termEl = el('span', 'dt-term');

  constructor(
    m: Mentors,
    private readonly t: ScoreTask,
    private readonly first: boolean,
  ) {
    super(
      m,
      loc(
        'Minusbart hat drei Pfeile geworfen. *Blaue* Felder zählen plus, *rote* minus. Wie viele Punkte hat er wirklich?',
        'Minusbeard has thrown three darts. *Blue* fields count plus, *red* ones minus. How many points does he really have?',
      ),
      1,
    );
  }

  protected build(): void {
    this.head(loc('Minusbarts Pfeile', 'Minusbeard’s darts'));
    this.line(this.termEl, op('='), this.addField(0));
    if (!this.first) {
      for (const f of this.t.darts) void this.board.throwAt(f, 'minusbart', true);
      this.shown = 3;
    }
  }

  protected render(): void {
    super.render();
    const d = this.t.darts.slice(0, this.shown);
    this.termEl.innerHTML = d.length ? mathHtml(dartsTerm(d) + (d.length < 3 ? ' + …' : '')) : '…';
  }

  async intro(): Promise<void> {
    const { m, board, t } = this;
    const abs = t.darts.reduce((s, v) => s + Math.abs(v), 0);
    board.mark([5, -5]);
    await m.say(
      'penny',
      loc(
        'Willkommen an meiner Scheibe, Schätzchen! *Blaue* Felder zählen *plus*, *rote* zählen *minus*. Und gegenüber von jeder Zahl steht ihre *Gegenzahl*: oben die 5, unten die −5.',
        'Welcome to my board, darling! *Blue* fields count *plus*, *red* ones count *minus*. And opposite every number sits its *opposite number*: 5 at the top, −5 at the bottom.',
      ),
    );
    board.mark([BULL]);
    await m.say(
      'penny',
      loc(
        'In der Mitte das Bull – das ist die *Null*. Meine Scheibe ist wie ein Zahlenstrahl, den man um die Null herumgewickelt hat.',
        'In the middle, the bull – that is *zero*. My board is like a number line wrapped around zero.',
      ),
    );
    board.mark([]);
    await m.say('minusbart', loc('Zuschauen und staunen, Landratte!', 'Watch and marvel, landlubber!'));
    for (const f of t.darts) {
      await board.throwAt(f, 'minusbart');
      this.shown++;
      this.render();
      await wait(0.35);
    }
    await m.say('minusbart', loc(`${abs} Punkte! Rekord!`, `${abs} points! A record!`));
    await m.say('pi', loc('Kraah! Die *roten* Felder zählen doch *minus*!', 'Squawk! But the *red* fields count *minus*!'));
    m.show('penny', loc('Rechne du nach, Poly: Wie viele Punkte hat er wirklich?', 'You check it, Poly: how many points does he really have?'));
  }

  evaluate(): EvalResult {
    this.m.hide();
    const v = this.num!.value(0);
    if (v === null) {
      this.focus(0);
      return { kind: 'incomplete', msg: loc('Trag Minusbarts Punkte ein.', 'Enter Minusbeard’s points.') };
    }
    if (v !== dartsSum(this.t.darts)) {
      this.markField(0, 'wrong');
      this.focus(0);
      return {
        kind: 'wrong',
        msg: scoreMistake(this.t.darts, v) ?? loc('Das stimmt noch nicht. Rechne Pfeil für Pfeil.', 'Not right yet. Work it out dart by dart.'),
      };
    }
    this.markField(0, 'right');
    this.board.mark([]);
    return { kind: 'ok', explain: this.explain() };
  }

  private explain(): HintContent {
    const { darts } = this.t;
    const steps = scoreSteps(darts);
    const s = points(dartsSum(darts));
    const abs = darts.reduce((a, v) => a + Math.abs(v), 0);
    return {
      text: this.first ? loc(`${steps}\nAlso ${s.de} – nicht ${abs}!`, `${steps}\nSo ${s.en} – not ${abs}!`) : steps,
      svg: walkSvg(addOrder(darts)),
    };
  }

  protected idea(): HintContent {
    this.m.hide();
    const d = this.t.darts;
    const pair = d.find((v) => d.includes(-v));
    if (pair !== undefined) {
      this.board.mark([pair, -pair]);
      return {
        text: loc(
          `Schau genau hin: ${fmt(pair)} und ${fmt(-pair)} sind *Gegenzahlen* – zusammen ergeben sie 0. Fass sie zuerst zusammen!`,
          `Look closely: ${fmt(pair)} and ${fmt(-pair)} are *opposite numbers* – together they make 0. Add them first!`,
        ),
      };
    }
    return {
      text: loc(
        `Rechne Pfeil für Pfeil: Ein blaues Feld bringt Punkte, ein rotes nimmt welche weg. Zum Beispiel 5 + (${MINUS}3) = 2.`,
        `Work dart by dart: a blue field adds points, a red one takes some away. For example 5 + (${MINUS}3) = 2.`,
      ),
    };
  }

  protected tip(): HintContent {
    this.m.hide();
    const s = openEnd(scoreSteps(this.t.darts));
    return { text: loc(`Rechne so: ${s}`, `Work it out like this: ${s}`) };
  }

  solve(): HintContent {
    this.m.hide();
    this.num!.set(0, dartsSum(this.t.darts));
    this.markField(0, 'right');
    this.board.mark([]);
    return { text: scoreSteps(this.t.darts), svg: walkSvg(addOrder(this.t.darts)) };
  }
}

// ---------- round 2: throw a called total ----------

class TargetRound extends DartsRound {
  private readonly res = el('span', 'dt-res');

  constructor(
    m: Mentors,
    private readonly t: TargetTask,
  ) {
    super(
      m,
      loc(
        `Wirf genau *${fmt(t.target)}* Punkte mit drei Pfeilen – mindestens einen auf ein *Plus*-Feld und einen auf ein *Minus*-Feld. Tipp ein Feld an, um zu werfen.`,
        `Throw exactly *${fmt(t.target)}* points with three darts – at least one on a *plus* field and one on a *minus* field. Tap a field to throw.`,
      ),
      0,
    );
  }

  protected build(): void {
    const goal = el('div', 'dt-goal');
    goal.append(el('span', 'dt-label', loc('Ziel:', 'Target:')), span('dt-big', numHtml(this.t.target)));
    this.slate.append(goal);
    this.head(loc('Deine Pfeile', 'Your darts'));
    this.line(this.addSlot(false), op('+'), this.addSlot(), op('+'), this.addSlot(), op('='), this.res);
    setRes(this.res, null);
    this.setThrowing(true);
  }

  async intro(): Promise<void> {
    const { m } = this;
    await m.say(
      'penny',
      loc(
        'Jetzt du, Poly. Bei mir heißt es *ansagen und treffen*: erst die Punkte ansagen, dann genau die werfen. Und mindestens ein Pfeil auf Blau, einer auf Rot – Hausregel!',
        'Your turn, Poly. In my pub it’s *call it and hit it*: call the points first, then throw exactly that. And at least one dart on blue, one on red – house rule!',
      ),
    );
    await m.say('pi', loc('Kraah! Kneif ein Auge zu beim Zielen, Poly! … Ach so. Vergiss es.', 'Squawk! Close one eye when you aim, Poly! … Oh. Never mind.'));
    await m.say(
      'minusbart',
      loc('Har har! Ein Zyklop beim Darts! Der trifft doch nicht mal das Brett!', 'Har har! A cyclops playing darts! He won’t even hit the board!'),
    );
    const ts = fmt(this.t.target);
    m.show(
      'penny',
      loc(`Ein Auge reicht, wenn man rechnen kann. Dein Ziel: genau *${ts}* Punkte. Tipp die Felder an!`, `One eye is enough if you can do the maths. Your target: exactly *${ts}* points. Tap the fields!`),
    );
  }

  protected pick(f: number): void {
    if (this.board.fields('poly').length >= 3) this.m.show('penny', THREE_IN);
    else void this.throwPoly(f);
  }

  protected changed(): void {
    setRes(this.res, null);
    super.changed();
  }

  async evaluate(): Promise<EvalResult> {
    this.m.hide();
    await this.board.settle();
    const T = this.t.target;
    const p = this.board.fields('poly');
    if (p.length < 3) return { kind: 'incomplete', msg: targetCheck(T, p)! };
    if (this.lastWrong && same(p, this.lastWrong)) return { kind: 'incomplete', msg: SAME_AGAIN };
    const why = targetCheck(T, p);
    setRes(this.res, dartsSum(p), why ? 'wrong' : 'right');
    flash(this.res, why ? 'shake' : 'pop');
    if (why) {
      this.lastWrong = p;
      return { kind: 'wrong', msg: why };
    }
    this.replay = { hits: this.board.hits('poly') };
    this.board.setLive(false);
    const ts = fmt(T);
    const o = dartsTerm(otherSolution(T, p));
    return {
      kind: 'ok',
      explain: {
        text: loc(
          `${dartsTerm(p)} = ${ts} ✓\nEs gibt noch mehr Lösungen, zum Beispiel ${o} = ${ts}.`,
          `${dartsTerm(p)} = ${ts} ✓\nThere are more solutions, for example ${o} = ${ts}.`,
        ),
      },
    };
  }

  protected idea(): HintContent {
    this.m.hide();
    const T = this.t.target;
    const pos = T > 0;
    return {
      text: pos
        ? loc(
            `Das Ziel ${fmt(T)} ist *positiv*: Die meisten Punkte müssen von *blauen* Feldern kommen. Einen Pfeil musst du aber auf ein *rotes* Feld werfen – nimm ein kleines, z. B. ${fmt(-1)}. Die anderen zwei gleichen das wieder aus.`,
            `The target ${fmt(T)} is *positive*: most points must come from *blue* fields. But one dart has to hit a *red* field – take a small one, e.g. ${fmt(-1)}. The other two make up for it.`,
          )
        : loc(
            `Das Ziel ${fmt(T)} ist *negativ*: Die meisten Punkte müssen von *roten* Feldern kommen. Einen Pfeil musst du aber auf ein *blaues* Feld werfen – nimm ein kleines, z. B. 1. Die anderen zwei gleichen das wieder aus.`,
            `The target ${fmt(T)} is *negative*: most points must come from *red* fields. But one dart has to hit a *blue* field – take a small one, e.g. 1. The other two make up for it.`,
          ),
    };
  }

  protected tip(): HintContent {
    this.m.hide();
    const T = this.t.target;
    const ts = fmt(T);
    const p = this.board.fields('poly');
    const need = T - dartsSum(p);
    const plus = p.some((v) => v > 0);
    const minus = p.some((v) => v < 0);
    if (!p.length) {
      const [a, b, c] = targetSolution(T);
      const ab = fmt(a + b);
      return {
        text: loc(
          `Wirf zuerst ${fmt(c)}. Dann fehlen noch ${ts} ${MINUS} ${fmtTerm(c)} = ${ab} – zum Beispiel ${dartsTerm([a, b])} = ${ab}.`,
          `Throw ${fmt(c)} first. Then you still need ${ts} ${MINUS} ${fmtTerm(c)} = ${ab} – for example ${dartsTerm([a, b])} = ${ab}.`,
        ),
      };
    }
    if (p.length === 1) {
      if (!complete(T, p))
        return {
          text: loc(
            `Mit ${fmt(p[0])} wird das nichts: Die anderen zwei müssten zusammen ${fmt(need)} bringen. Zieh den Pfeil und fang anders an!`,
            `${fmt(p[0])} won’t work: the other two would have to make ${fmt(need)} together. Pull the dart and start differently!`,
          ),
        };
      const rule = !plus && !minus ? [' Einer davon auf *Blau*, einer auf *Rot*!', ' One of them on *blue*, one on *red*!'] : !minus ? [' Einer davon muss auf ein *rotes* Feld!', ' One of them must hit a *red* field!'] : !plus ? [' Einer davon muss auf ein *blaues* Feld!', ' One of them must hit a *blue* field!'] : ['', ''];
      return {
        text: loc(
          `${fmtTerm(p[0])} + ? + ? = ${ts}\nDie anderen zwei müssen zusammen ${fmt(need)} ergeben.${rule[0]}`,
          `${fmtTerm(p[0])} + ? + ? = ${ts}\nThe other two must make ${fmt(need)} together.${rule[1]}`,
        ),
      };
    }
    if (p.length === 2)
      return complete(T, p)
        ? { text: loc(`${dartsTerm(p)} + ? = ${ts}\nWelches Feld fehlt noch?`, `${dartsTerm(p)} + ? = ${ts}\nWhich field is missing?`) }
        : {
            text: loc(
              `${dartsTerm(p)} + ? = ${ts}\nDas schafft ein einziger Pfeil nicht mehr. Zieh einen Pfeil und versuch es anders!`,
              `${dartsTerm(p)} + ? = ${ts}\nOne dart alone can’t do that any more. Pull a dart and try another way!`,
            ),
          };
    if (!plus || !minus)
      return {
        text: !minus
          ? loc('Hausregel: Mindestens ein Pfeil muss auf ein *rotes* Feld. Zieh einen Pfeil und tausch ihn!', 'House rule: at least one dart must hit a *red* field. Pull a dart and swap it!')
          : loc('Hausregel: Mindestens ein Pfeil muss auf ein *blaues* Feld. Zieh einen Pfeil und tausch ihn!', 'House rule: at least one dart must hit a *blue* field. Pull a dart and swap it!'),
      };
    if (!need) return { text: loc(`${dartsTerm(p)} = ${ts} – das passt schon. Prüf es!`, `${dartsTerm(p)} = ${ts} – that works already. Check it!`) };
    const s = dartsSum(p);
    const calc = `${dartsTerm(p)} = ${fmt(s)}, ${ts} ${MINUS} ${fmtTerm(s)} = ${fmt(need)}`;
    const swap = p.findIndex((v, i) => ALL.includes(v + need) && !targetCheck(T, p.map((x, j) => (j === i ? v + need : x))));
    if (swap < 0)
      return {
        text: loc(
          `${calc}\nMit nur einem neuen Pfeil klappt das nicht. Zieh zwei Pfeile und versuch es neu!`,
          `${calc}\nOne new dart is not enough. Pull two darts and try again!`,
        ),
      };
    const [v, w] = [p[swap], p[swap] + need];
    const by = Math.abs(need);
    return {
      text: loc(
        `${calc}\nTausch einen Pfeil gegen ein Feld, das um ${by} ${need > 0 ? 'größer' : 'kleiner'} ist – zum Beispiel ${fmt(v)} gegen ${fmt(w)}.`,
        `${calc}\nSwap one dart for a field that is ${by} ${need > 0 ? 'bigger' : 'smaller'} – for example ${fmt(v)} for ${fmt(w)}.`,
      ),
    };
  }

  async solve(): Promise<HintContent> {
    this.m.hide();
    await this.board.settle();
    await this.board.pullAll('poly');
    this.changed();
    const T = this.t.target;
    const [a, b, c] = targetSolution(T);
    for (const f of [c, a, b]) {
      await this.board.throwAt(f, 'poly');
      this.render();
      await wait(0.15);
    }
    setRes(this.res, T, 'right');
    flash(this.res, 'pop');
    this.board.setLive(false);
    const ts = fmt(T);
    const ab = fmt(a + b);
    return {
      text: loc(
        `${dartsTerm([c, a, b])} = ${ts}\nErst ein kleines Feld gegen das Ziel: ${fmt(c)}. Dann fehlen noch ${ts} ${MINUS} ${fmtTerm(c)} = ${ab} – das schaffen ${fmt(a)} und ${fmt(b)}.`,
        `${dartsTerm([c, a, b])} = ${ts}\nFirst a small field against the target: ${fmt(c)}. Then you still need ${ts} ${MINUS} ${fmtTerm(c)} = ${ab} – ${fmt(a)} and ${fmt(b)} make that.`,
      ),
    };
  }
}

// ---------- round 3: the pirate countdown ----------

class CountRound extends DartsRound {
  /** The rests after Minusbart's two darts. */
  private readonly rests: number[];
  private shown = 0;
  /** The typed rests again at the start of the next line. */
  private readonly mirrors = [el('span', 'dt-mirror'), el('span', 'dt-mirror')];
  private readonly dartEls = [el('span', 'dt-term'), el('span', 'dt-term')];
  private readonly res = el('span', 'dt-res');

  constructor(
    m: Mentors,
    private readonly t: CountTask,
    private readonly first: boolean,
  ) {
    super(
      m,
      loc(
        'Piraten-Countdown: Jeder Pfeil wird vom Rest *abgezogen*. Rechne nach jedem Pfeil aus, was übrig bleibt – und triff mit dem letzten Pfeil genau die *0*.',
        'Pirate countdown: every dart is *subtracted* from the rest. After each dart, work out what is left – and hit exactly *0* with the last dart.',
      ),
      2,
    );
    this.rests = countRests(t.start, t.darts);
  }

  protected build(): void {
    const table = el('table', 'dt-count');
    const row = (label: Loc, calc: (Node | string)[], val: Node) => {
      const tr = el('tr');
      const c = el('td', 'calc');
      c.append(...calc);
      const v = el('td', 'val');
      v.append(val);
      tr.append(el('th', '', label), c, v);
      table.append(tr);
    };
    const start = span('dt-term', numHtml(this.t.start));
    row(loc('Start', 'Start'), [], span('dt-big', numHtml(this.t.start)));
    row(loc('1. Pfeil', '1st dart'), [start, op(MINUS), this.dartEls[0], op('=')], this.addField(0));
    row(loc('2. Pfeil', '2nd dart'), [this.mirrors[0], op(MINUS), this.dartEls[1], op('=')], this.addField(1));
    row(loc('Dein Pfeil', 'Your dart'), [this.mirrors[1], op(MINUS), this.addSlot(), op('=')], this.res);
    this.slate.append(table);
    setRes(this.res, null);
    if (!this.first) {
      for (const f of this.t.darts) void this.board.throwAt(f, 'minusbart', true);
      this.shown = 2;
    }
  }

  protected render(): void {
    super.render();
    const num = this.num!;
    this.mirrors.forEach((e, k) => (e.innerHTML = entryHtml(num, k)));
    this.dartEls.forEach((e, k) => (e.innerHTML = k < this.shown ? mathHtml(fmtTerm(this.t.darts[k])) : '…'));
  }

  async intro(): Promise<void> {
    const { m, board } = this;
    await m.say(
      'penny',
      loc(
        `Piraten-Countdown! Man fängt bei *${this.t.start}* an, und jeder Pfeil wird vom Rest *abgezogen*. Wer genau auf *0* kommt, gewinnt.`,
        `Pirate countdown! You start at *${this.t.start}*, and every dart is *subtracted* from the rest. Whoever gets to exactly *0* wins.`,
      ),
    );
    await m.say('minusbart', loc('Lass mich anfangen, Kleiner – ich werf die ersten zwei für dich!', 'Let me start, little one – I’ll throw the first two for you!'));
    for (const f of this.t.darts) {
      await board.throwAt(f, 'minusbart');
      this.shown++;
      this.render();
      await wait(0.35);
    }
    await m.say(
      'minusbart',
      loc('Na bitte! Und ein Minus-Feld macht den Rest *kleiner*, ist doch klar.', 'There you go! And a minus field makes the rest *smaller*, obviously.'),
    );
    await m.say('pi', loc('Kraah! Stimmt das? Minus eine *negative* Zahl …?', 'Squawk! Is that right? Minus a *negative* number …?'));
    m.show('penny', loc('Rechne nach, Poly: Trag nach jedem Pfeil ein, was übrig bleibt.', 'Check it, Poly: after each dart, enter what is left.'));
  }

  /** Poly has one dart: a new throw replaces it. */
  protected pick(f: number): void {
    const rec = this.board.recs('poly')[0];
    if (rec) {
      void this.board.pull(rec);
      this.changed();
    }
    void this.throwPoly(f);
  }

  protected changed(): void {
    setRes(this.res, null);
    super.changed();
  }

  async evaluate(): Promise<EvalResult> {
    this.m.hide();
    return this.throwing ? this.checkFinish() : this.checkRests();
  }

  private checkRests(): EvalResult {
    const num = this.num!;
    const { start, darts } = this.t;
    for (const k of this.open()) {
      const v = num.value(k);
      if (v === null) {
        this.focus(k);
        return {
          kind: 'incomplete',
          msg: k ? loc('Trag den Rest nach dem 2. Pfeil ein.', 'Enter the rest after the 2nd dart.') : loc('Trag den Rest nach dem 1. Pfeil ein.', 'Enter the rest after the 1st dart.'),
        };
      }
      const rest = k ? this.rests[0] : start;
      if (v !== this.rests[k]) {
        this.markField(k, 'wrong');
        this.focus(k);
        const calc = `${fmt(rest)} ${MINUS} ${fmtTerm(darts[k])}`;
        return { kind: 'wrong', msg: countMistake(rest, darts[k], v) ?? loc(`${calc} – rechne noch einmal nach.`, `${calc} – work it out again.`) };
      }
      this.markField(k, 'right');
    }
    this.setThrowing(true);
    const r2 = fmt(this.rests[1]);
    return {
      kind: 'progress',
      step: true,
      msg: loc(
        `Richtig! Es bleiben ${r2}. Jetzt du: Wirf den letzten Pfeil – der Rest muss genau *0* werden.`,
        `Right! ${r2} left. Your turn: throw the last dart – the rest must become exactly *0*.`,
      ),
    };
  }

  private async checkFinish(): Promise<EvalResult> {
    await this.board.settle();
    const p = this.board.fields('poly');
    if (!p.length) return { kind: 'incomplete', msg: loc('Wirf den letzten Pfeil: Tipp ein Feld an.', 'Throw the last dart: tap a field.') };
    if (this.lastWrong && same(p, this.lastWrong)) return { kind: 'incomplete', msg: SAME_AGAIN };
    const r2 = this.rests[1];
    const why = finishCheck(r2, p[0]);
    setRes(this.res, r2 - p[0], why ? 'wrong' : 'right');
    flash(this.res, why ? 'shake' : 'pop');
    if (why) {
      this.lastWrong = p;
      return { kind: 'wrong', msg: why };
    }
    this.replay = { stuck: this.board.hits('minusbart'), hits: this.board.hits('poly') };
    this.board.setLive(false);
    return { kind: 'ok', explain: { text: this.explain() } };
  }

  private explain(): Loc {
    const { start, darts } = this.t;
    const [r1, r2] = this.rests;
    const lines = [
      `${fmt(start)} ${MINUS} ${fmtTerm(darts[0])} = ${fmt(r1)}`,
      `${fmt(r1)} ${MINUS} ${fmtTerm(darts[1])} = ${fmt(r2)}`,
      `${fmt(r2)} ${MINUS} ${fmtTerm(r2)} = 0`,
    ].join('\n');
    const neg = darts.find((v) => v < 0) ?? -4;
    return loc(
      `${lines}\nEin Minus-Feld macht den Rest *größer*: Minus (${fmt(neg)}) ist dasselbe wie plus ${-neg}.`,
      `${lines}\nA minus field makes the rest *bigger*: minus (${fmt(neg)}) is the same as plus ${-neg}.`,
    );
  }

  protected idea(): HintContent {
    this.m.hide();
    const r2 = fmt(this.rests[1]);
    if (this.throwing)
      return { text: loc(`${r2} ${MINUS} ? = 0\nWelches Feld macht den Rest genau zu null?`, `${r2} ${MINUS} ? = 0\nWhich field makes the rest exactly zero?`) };
    return {
      text: loc(
        `Minus eine *negative* Zahl heißt: *plus* ihre Gegenzahl. Zum Beispiel 9 ${MINUS} (${MINUS}4) = 9 + 4 = 13. Ein rotes Feld macht den Rest also *größer*!`,
        `Minus a *negative* number means: *plus* its opposite. For example 9 ${MINUS} (${MINUS}4) = 9 + 4 = 13. So a red field makes the rest *bigger*!`,
      ),
    };
  }

  protected tip(): HintContent {
    this.m.hide();
    if (this.throwing) {
      const r2 = fmt(this.rests[1]);
      return {
        text: loc(
          `Eine Zahl minus *sich selbst* ist immer 0: 7 ${MINUS} 7 = 0, (${MINUS}2) ${MINUS} (${MINUS}2) = 0. Dein Rest ist ${r2}.`,
          `A number minus *itself* is always 0: 7 ${MINUS} 7 = 0, (${MINUS}2) ${MINUS} (${MINUS}2) = 0. Your rest is ${r2}.`,
        ),
      };
    }
    const k = this.open()[0] ?? 0;
    const rest = fmt(k ? this.rests[0] : this.t.start);
    const d = this.t.darts[k];
    const calc = `${rest} ${MINUS} ${fmtTerm(d)}`;
    return { text: d < 0 ? `${calc} = ${rest} + ${-d} = ?` : `${calc} = ?` };
  }

  async solve(): Promise<HintContent> {
    this.m.hide();
    if (!this.throwing) {
      const num = this.num!;
      for (const k of this.open()) {
        num.set(k, this.rests[k]);
        this.focus(k);
        await wait(0.3);
        this.markField(k, 'right');
      }
      this.setThrowing(true);
    }
    await this.board.settle();
    await this.board.pullAll('poly');
    this.changed();
    await this.board.throwAt(this.rests[1], 'poly');
    this.render();
    setRes(this.res, 0, 'right');
    flash(this.res, 'pop');
    this.board.setLive(false);
    return { text: this.explain() };
  }
}

// ---------- round 4: the final – closer to zero wins ----------

class MatchRound extends DartsRound {
  private shown = 0;
  private readonly rivalEl = el('span', 'dt-term');
  private readonly polyBlock = el('div', 'dt-block dim');
  private readonly sumRes = el('span', 'dt-res');
  private readonly distRes = el('span', 'dt-res');

  constructor(
    m: Mentors,
    private readonly t: MatchTask,
    private readonly rng: Rng,
    private readonly first: boolean,
  ) {
    super(
      m,
      loc(
        'Das Finale: Wessen drei Pfeile zusammen *näher an der 0* liegen, gewinnt den Säbel. Rechne zuerst Minusbarts Punkte und ihren *Abstand zur 0* aus – dann wirfst du. Hausregel: drei *verschiedene* Felder, kein Bull.',
        'The final: whoever’s three darts add up *closer to 0* wins the sabre. First work out Minusbeard’s points and their *distance from 0* – then it’s your throw. House rule: three *different* fields, no bull.',
      ),
      2,
    );
  }

  protected build(): void {
    const dist = () => el('span', 'dt-label', loc('Abstand zur 0:', 'Distance from 0:'));
    const mb = el('div', 'dt-block');
    mb.append(el('div', 'dt-head', loc('Minusbart', 'Minusbeard')), this.line(this.rivalEl, op('='), this.addField(0)), this.line(dist(), this.addField(1)));
    this.polyBlock.append(
      el('div', 'dt-head', 'Poly'),
      this.line(this.addSlot(false), op('+'), this.addSlot(), op('+'), this.addSlot(), op('='), this.sumRes),
      this.line(dist(), this.distRes),
    );
    this.slate.append(mb, this.polyBlock);
    setRes(this.sumRes, null);
    setRes(this.distRes, null);
    if (!this.first) {
      for (const f of this.t.rival) void this.board.throwAt(f, 'minusbart', true);
      this.shown = 3;
    }
  }

  protected render(): void {
    super.render();
    const d = this.t.rival.slice(0, this.shown);
    this.rivalEl.innerHTML = d.length ? mathHtml(dartsTerm(d) + (d.length < 3 ? ' + …' : '')) : '…';
  }

  async intro(): Promise<void> {
    const { m, board } = this;
    await m.say(
      'penny',
      loc(
        'Das Finale um den Säbel! Jeder wirft drei Pfeile, und wessen Summe *näher an der 0* liegt, gewinnt. Hausregel: drei *verschiedene* Felder, kein Bull.',
        'The final for the sabre! Each of you throws three darts, and whoever’s total is *closer to 0* wins. House rule: three *different* fields, no bull.',
      ),
    );
    await m.say('minusbart', loc('Pass auf, wie ein Meister wirft!', 'Watch how a master throws!'));
    for (const f of this.t.rival) {
      await board.throwAt(f, 'minusbart');
      this.shown++;
      this.render();
      await wait(0.35);
    }
    if (dartsSum(this.t.rival) < 0) {
      await m.say('minusbart', loc('Har! Unter null – weniger als nichts! Unschlagbar!', 'Har! Below zero – less than nothing! Unbeatable!'));
      await m.say('pi', loc('Kraah! Es zählt, wer *näher an der Null* ist – nicht, wer *weniger* hat!', 'Squawk! What counts is who is *closer to zero* – not who has *less*!'));
    } else {
      await m.say('minusbart', loc('Har! Das ist so gut wie null! Das schlägt keiner!', 'Har! That’s as good as zero! Nobody beats that!'));
      await m.say('pi', loc('Kraah! *So gut wie* null ist nicht *genau* null …', 'Squawk! *As good as* zero isn’t *exactly* zero …'));
    }
    m.show(
      'penny',
      loc('Erst nachrechnen, Poly: Wie viele Punkte hat er – und wie weit ist das von der 0 entfernt?', 'Check first, Poly: how many points does he have – and how far is that from 0?'),
    );
  }

  protected pick(f: number): void {
    const p = this.board.fields('poly');
    if (f === BULL) this.m.show('penny', loc('Das Bull ist heute verboten – Hausregel!', 'The bull is not allowed today – house rule!'));
    else if (p.includes(f))
      this.m.show('penny', loc(`In der ${fmt(f)} steckt schon dein Pfeil. Drei *verschiedene* Felder!`, `Your dart is already in the ${fmt(f)}. Three *different* fields!`));
    else if (p.length >= 3) this.m.show('penny', THREE_IN);
    else void this.throwPoly(f);
  }

  protected changed(): void {
    setRes(this.sumRes, null);
    setRes(this.distRes, null);
    super.changed();
  }

  async evaluate(): Promise<EvalResult> {
    this.m.hide();
    return this.throwing ? this.checkMatch() : this.checkRival();
  }

  private async checkRival(): Promise<EvalResult> {
    const num = this.num!;
    const { rival } = this.t;
    const r = dartsSum(rival);
    const fresh = this.fields[0].mark !== 'right';
    if (fresh) {
      const s = num.value(0);
      if (s === null) {
        this.focus(0);
        return { kind: 'incomplete', msg: loc('Wie viele Punkte hat Minusbart? Trag sie ein.', 'How many points does Minusbeard have? Enter them.') };
      }
      if (s !== r) {
        this.markField(0, 'wrong');
        this.focus(0);
        return { kind: 'wrong', msg: scoreMistake(rival, s) ?? loc('Das stimmt noch nicht. Rechne Pfeil für Pfeil.', 'Not right yet. Work it out dart by dart.') };
      }
      this.markField(0, 'right');
    }
    const d = num.value(1);
    if (d === null) {
      this.focus(1);
      return fresh
        ? { kind: 'progress', msg: loc(`Richtig, ${points(r).de}! Und wie weit ist das von der 0 entfernt?`, `Right, ${points(r).en}! And how far is that from 0?`) }
        : { kind: 'incomplete', msg: loc('Trag den Abstand zur 0 ein.', 'Enter the distance from 0.') };
    }
    if (d !== distance(r)) {
      this.markField(1, 'wrong');
      this.focus(1);
      return {
        kind: 'wrong',
        msg: distanceMistake(r, d) ?? loc(`Zähl auf dem Zahlenstrahl die Schritte von ${fmt(r)} bis zur 0.`, `Count the steps from ${fmt(r)} to 0 on the number line.`),
      };
    }
    this.markField(1, 'right');
    await this.toThrow();
    return {
      kind: 'progress',
      step: true,
      msg: loc(
        `Richtig: ${fmt(r)} ist ${distance(r)} von der 0 entfernt. Jetzt du! Wirf drei Pfeile und komm *näher* an die 0.`,
        `Right: ${fmt(r)} is ${distance(r)} away from 0. Your turn! Throw three darts and get *closer* to 0.`,
      ),
    };
  }

  /** Minusbart pulls his darts, Poly steps up. */
  private async toThrow(): Promise<void> {
    await wait(0.3);
    await this.board.pullAll('minusbart');
    this.polyBlock.classList.remove('dim');
    this.setThrowing(true);
  }

  private async checkMatch(): Promise<EvalResult> {
    await this.board.settle();
    const p = this.board.fields('poly');
    const { rival } = this.t;
    if (p.length < 3) return { kind: 'incomplete', msg: matchCheck(p, rival)! };
    if (this.lastWrong && same(p, this.lastWrong)) return { kind: 'incomplete', msg: SAME_AGAIN };
    const why = matchCheck(p, rival);
    const s = dartsSum(p);
    setRes(this.sumRes, s, why ? 'wrong' : 'right');
    setRes(this.distRes, distance(s), why ? 'wrong' : 'right');
    flash(this.distRes, why ? 'shake' : 'pop');
    if (why) {
      this.lastWrong = p;
      return { kind: 'wrong', msg: why };
    }
    this.replay = { hits: this.board.hits('poly') };
    this.board.setLive(false);
    return { kind: 'ok', explain: { text: this.explain(p) } };
  }

  private explain(p: readonly number[]): Loc {
    const { rival } = this.t;
    const r = dartsSum(rival);
    const s = dartsSum(p);
    const [dr, ds] = [distance(r), distance(s)];
    const de = [`Minusbart: ${dartsTerm(rival)} = ${fmt(r)}, Abstand ${dr}`, `Poly: ${dartsTerm(p)} = ${fmt(s)}, Abstand ${ds}`];
    const en = [`Minusbeard: ${dartsTerm(rival)} = ${fmt(r)}, distance ${dr}`, `Poly: ${dartsTerm(p)} = ${fmt(s)}, distance ${ds}`];
    if (s === 0) {
      de.push('Genau auf der Null – näher geht es nicht!');
      en.push('Exactly on zero – you can’t get any closer!');
    } else {
      de.push(`${ds} ist weniger als ${dr}: Du bist näher an der 0!`);
      en.push(`${ds} is less than ${dr}: you are closer to 0!`);
    }
    if (r < 0) {
      de.push(`${fmt(s)} ist größer als ${fmt(r)} – und trotzdem näher an der 0. Weniger als nichts gewinnt eben nicht!`);
      en.push(`${fmt(s)} is bigger than ${fmt(r)} – and still closer to 0. Less than nothing doesn’t win!`);
    }
    return loc(de.join('\n'), en.join('\n'));
  }

  protected idea(): HintContent {
    this.m.hide();
    if (this.throwing)
      return {
        text: loc(
          'Am besten landest du genau auf der *0*. Gegenzahlen helfen hier nicht – dann müsste der dritte Pfeil ins verbotene Bull. Nimm zwei Felder auf der einen Seite und ihre Summe als *Gegenzahl* auf der anderen.',
          'Best of all, land exactly on *0*. Opposite numbers don’t help here – the third dart would have to go in the forbidden bull. Take two fields on one side and their sum as the *opposite number* on the other.',
        ),
      };
    return {
      text: loc(
        'Erst addieren: Blau zählt plus, Rot minus. Der *Abstand zur 0* ist die Zahl der Schritte auf dem Zahlenstrahl bis zur 0 – er ist nie negativ.',
        'First add: blue counts plus, red minus. The *distance from 0* is the number of steps on the number line to 0 – it is never negative.',
      ),
    };
  }

  protected tip(): HintContent {
    this.m.hide();
    const r = dartsSum(this.t.rival);
    if (!this.throwing) {
      if (this.fields[0].mark !== 'right') {
        const s = openEnd(scoreSteps(this.t.rival));
        return { text: loc(`Rechne so: ${s}`, `Work it out like this: ${s}`) };
      }
      return {
        text: loc(`Zähl die Schritte von ${fmt(r)} bis zur 0:`, `Count the steps from ${fmt(r)} to 0:`),
        svg: numberLineSvg(Math.min(r, 0) - 2, Math.max(r, 0) + 2, [{ v: r }, { v: 0, color: '#3f8a4f' }]),
      };
    }
    const p = this.board.fields('poly');
    if (p.length === 2) {
      const need = -dartsSum(p);
      const t = `${dartsTerm(p)} + ? = 0`;
      return {
        text:
          need !== BULL && BOARD.includes(need) && !p.includes(need)
            ? loc(`${t}\nWelches Feld fehlt?`, `${t}\nWhich field is missing?`)
            : loc(`${t}\nDas schafft kein drittes Feld. Zieh einen Pfeil und versuch es anders!`, `${t}\nNo third field can do that. Pull a dart and try another way!`),
      };
    }
    const again = p.length ? loc(' Zieh deine Pfeile und versuch es so!', ' Pull your darts and try it like that!') : loc('', '');
    return {
      text: loc(
        `Zum Beispiel 2 + 3 + (${MINUS}5) = 0: zwei Felder auf der einen Seite, ihre Summe als Gegenzahl auf der anderen.${again.de}`,
        `For example 2 + 3 + (${MINUS}5) = 0: two fields on one side, their sum as the opposite number on the other.${again.en}`,
      ),
    };
  }

  async solve(): Promise<HintContent> {
    this.m.hide();
    if (!this.throwing) {
      const num = this.num!;
      const r = dartsSum(this.t.rival);
      const vals = [r, distance(r)];
      for (const k of this.open()) {
        num.set(k, vals[k]);
        this.focus(k);
        await wait(0.3);
        this.markField(k, 'right');
      }
      await this.toThrow();
    }
    await this.board.settle();
    await this.board.pullAll('poly');
    this.changed();
    const sol = matchSolution(this.rng);
    for (const f of sol) {
      await this.board.throwAt(f, 'poly');
      this.render();
      await wait(0.15);
    }
    setRes(this.sumRes, 0, 'right');
    setRes(this.distRes, 0, 'right');
    flash(this.distRes, 'pop');
    this.board.setLive(false);
    return { text: this.explain(sol) };
  }
}
