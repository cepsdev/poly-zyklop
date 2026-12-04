/**
 * SVG scenes for Egon's diving lessons at the Blue Hole: the diving bell on his crane and the sunken Minus Zwei.
 * One depth scale for both: sea level at y = SURF, M px per metre; a ruler on the left reads 0 … −12 m.
 */
import { audio } from '../audio';
import { fmt, fmtSigned } from '../math/integers';
import { BELL_MAX, BELL_MIN, type BellTask } from '../math/bell';
import { clamp, ease, lerp, tween, wait } from '../engine/tween';

const NS = 'http://www.w3.org/2000/svg';

export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  parent?: Element,
  html?: string,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  if (html !== undefined) e.innerHTML = html;
  parent?.append(e);
  return e;
}

/** translate(x y) plus an optional rotate/scale suffix. */
function at(e: Element, x: number, y: number, extra = ''): void {
  e.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})${extra}`);
}

const fade = (e: Element, o: number) => e.setAttribute('opacity', o.toFixed(2));
const sumOf = (xs: readonly number[]) => xs.reduce((s, v) => s + v, 0);

const W = 400;
const SURF = 84;
const M = 30;
const Y = (d: number) => SURF - d * M;
const BELL_X = 222;

// gradient/clip ids are global in the document, hence the prefix
const DEFS = `<defs>
<linearGradient id="dv-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fd0ee"/><stop offset="1" stop-color="#d6f3fa"/></linearGradient>
<linearGradient id="dv-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4fc3d0"/><stop offset="0.35" stop-color="#1f86a8"/><stop offset="1" stop-color="#0a2c55"/></linearGradient>
<linearGradient id="dv-ray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="dv-sand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3cb8f"/><stop offset="1" stop-color="#b89a5c"/></linearGradient>
<linearGradient id="dv-brass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8a6424"/><stop offset="0.35" stop-color="#e8c06a"/><stop offset="0.6" stop-color="#c99a3c"/><stop offset="1" stop-color="#7a5520"/></linearGradient>
<radialGradient id="dv-copper" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#eeaa72"/><stop offset="0.55" stop-color="#c27b45"/><stop offset="1" stop-color="#7d4520"/></radialGradient>
<clipPath id="dv-port"><circle cx="0" cy="6" r="10"/></clipPath>
</defs>`;

const ROCK = 'fill="#43535a" stroke="#2c393e" stroke-width="2" stroke-linejoin="round"';

function cloud(x: number, y: number, s: number): string {
  return `<g transform="translate(${x} ${y}) scale(${s})" fill="#fff" opacity="0.9"><ellipse rx="24" ry="8"/><ellipse cx="-10" cy="-6" rx="12" ry="9"/><ellipse cx="8" cy="-9" rx="13" ry="11"/></g>`;
}

function backdrop(h: number, floorY: number, crane: boolean): string {
  let s = `<rect width="${W}" height="${SURF}" fill="url(#dv-sky)"/>` + cloud(130, 34, 1) + cloud(290, 24, 0.7);
  s += `<rect y="${SURF}" width="${W}" height="${h - SURF}" fill="url(#dv-sea)"/>`;
  for (const x of [96, 196, 262]) s += `<path d="M ${x} ${SURF} h 20 L ${x + 120} ${floorY} h -72 Z" fill="url(#dv-ray)"/>`;
  for (let d = -1; d >= BELL_MIN; d--)
    s += `<line x1="50" x2="${W}" y1="${Y(d)}" y2="${Y(d)}" stroke="#fff" stroke-opacity="${d % 5 ? 0.08 : 0.18}" stroke-dasharray="3 7"/>`;
  s += `<path d="M 0 ${SURF + 8} H 60 L 74 ${SURF + 64} L 62 ${SURF + 126} L 80 ${SURF + 196} L 66 ${SURF + 262} L 82 ${SURF + 330} L 68 ${floorY} H 0 Z" ${ROCK}/>`;
  s += `<path d="M ${W} ${SURF + 12} H 346 L 338 ${SURF + 72} L 352 ${SURF + 140} L 340 ${SURF + 212} L 354 ${SURF + 284} L 342 ${SURF + 352} L 350 ${floorY} H ${W} Z" ${ROCK}/>`;
  s += `<g fill="#ff8f8f"><circle cx="70" cy="${SURF + 150}" r="5"/><circle cx="64" cy="${SURF + 158}" r="3"/><circle cx="347" cy="${SURF + 236}" r="4"/></g>`;
  s += `<path d="M 0 ${floorY} Q 100 ${floorY - 8} 200 ${floorY - 2} T ${W} ${floorY - 4} V ${h} H 0 Z" fill="url(#dv-sand)"/>`;
  for (const [x, t] of [[92, 34], [104, 26], [296, 30], [372, 38]])
    s += `<path d="M ${x} ${floorY} q -7 ${-t / 3} 0 ${-t * 0.6} q 7 ${-t / 4} 0 ${-t * 0.4}" stroke="#2f8f5a" stroke-width="4" fill="none" stroke-linecap="round"/>`;
  s += `<path d="M0,-7 L2,-2 7,-2 3,1 5,6 0,3 -5,6 -3,1 -7,-2 -2,-2Z" fill="#f08a4b" transform="translate(150 ${floorY + 10})"/>`;
  let wave = `M 0 ${SURF}`;
  for (let x = 0; x < W; x += 20) wave += ' q 5 -4 10 0 t 10 0';
  s += `<path d="${wave}" stroke="#e9fbff" stroke-width="2.5" fill="none" opacity="0.85"/>`;
  // Egon's dock (and crane) on the right
  s += `<g fill="#7a4f27" stroke="#3e2714" stroke-width="1.5"><rect x="326" y="${SURF - 12}" width="7" height="40"/><rect x="384" y="${SURF - 12}" width="7" height="34"/><rect x="316" y="${SURF - 18}" width="${W - 314}" height="8" rx="2"/>`;
  if (crane)
    s += `<rect x="366" y="10" width="9" height="${SURF - 28}"/><path d="M 370 13 L ${BELL_X} 16 L ${BELL_X} 21 L 370 21 Z"/><path d="M 368 46 L 340 21" stroke="#7a4f27" stroke-width="4"/>`;
  s += '</g>';
  if (crane) s += `<circle cx="${BELL_X}" cy="22" r="6" fill="#c99a3c" stroke="#5a3d12" stroke-width="2"/>`;
  return s;
}

function ruler(svg: SVGSVGElement): { hl: SVGRectElement; ptr: SVGPathElement } {
  const g = svgEl('g', {}, svg);
  svgEl('rect', { x: 4, y: SURF - 30, width: 44, height: Y(BELL_MIN) - SURF + 48, rx: 6, fill: '#f6ecd2', stroke: '#8a6a35', 'stroke-width': 2 }, g);
  svgEl('text', { x: 26, y: SURF - 13, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 800, fill: '#6b4a1e' }, g).textContent = 'm';
  const hl = svgEl('rect', { x: 6, y: 0, width: 40, height: 24, rx: 5, fill: '#ffc93c', opacity: 0 }, g);
  for (let d = BELL_MAX; d >= BELL_MIN; d--) {
    svgEl('line', { x1: 40, x2: 48, y1: Y(d), y2: Y(d), stroke: '#2b1d10', 'stroke-width': 2 }, g);
    const t = svgEl('text', { x: 37, y: Y(d) + 6, 'text-anchor': 'end', 'font-size': 17, 'font-weight': 800, fill: d < 0 ? '#b3261e' : '#2b1d10' }, g);
    t.textContent = fmt(d);
  }
  const ptr = svgEl('path', { d: 'M 48 0 l 12 -8 v 16 z', fill: '#b3261e', stroke: '#fff', 'stroke-width': 1.5 }, g);
  return { hl, ptr };
}

/** Orange float (+), local centre 0,0, 30 × 40. */
export function floatSvg(v: number): string {
  return (
    `<rect x="-15" y="-20" width="30" height="40" rx="14" fill="#ff8a2a" stroke="#b85a12" stroke-width="2"/>` +
    `<rect x="-14" y="-6" width="28" height="12" fill="#fff"/>` +
    `<path d="M -8 -13 q 2 -4 7 -4" stroke="#ffd0a0" stroke-width="3" fill="none" stroke-linecap="round"/>` +
    `<text y="5" text-anchor="middle" font-size="14" font-weight="900" fill="#1d4fa3">${fmtSigned(v)}</text>`
  );
}

/** Dark weight (−) with a ring on top; heavier weights are wider. */
export function weightSvg(v: number): string {
  const w = 26 + 2.2 * Math.abs(v);
  const t = w * 0.72;
  return (
    `<circle cy="-15" r="5" fill="none" stroke="#2a2e33" stroke-width="3"/>` +
    `<path d="M ${-t / 2} -10 H ${t / 2} L ${w / 2} 14 H ${-w / 2} Z" fill="#3b4148" stroke="#1f2327" stroke-width="2" stroke-linejoin="round"/>` +
    `<rect x="-12" y="-4" width="24" height="14" rx="3" fill="#f3e9cf"/>` +
    `<text y="7.5" text-anchor="middle" font-size="12.5" font-weight="900" fill="#b3261e">${fmt(v)}</text>`
  );
}

const gearSvg = (v: number) => (v > 0 ? floatSvg(v) : weightSvg(v));

/** Small picture of an item for buttons: float/weight for the bell, lift bag/ballast block for the ship. */
export function chipSvg(v: number, ship = false): string {
  const inner = ship ? (v > 0 ? bagSvg(v) : blockSvg(v)) : v > 0 ? floatSvg(v) : `<g transform="translate(0 4)">${weightSvg(v)}</g>`;
  return `<svg viewBox="-24 -24 48 48" aria-hidden="true" font-family="Nunito, sans-serif">${inner}</svg>`;
}

/** Mini Egon: hermit crab in a copper diving helmet, looking right; origin = helmet centre, claw tip ≈ (37, 4). */
export function egonSvg(hose: string): string {
  return (
    `<path d="${hose}" fill="none" stroke="#3d3732" stroke-width="3.5" stroke-linecap="round"/>` +
    `<g stroke="#e2643a" stroke-width="3" stroke-linecap="round" fill="none"><path d="M -8 18 l -5 8"/><path d="M -1 19 l -2 8"/><path d="M 7 19 l 3 8"/></g>` +
    `<circle r="17" fill="url(#dv-copper)" stroke="#7d4520" stroke-width="2"/>` +
    `<g fill="#5ea88d" opacity="0.85"><circle cx="-9" cy="-8" r="3"/><circle cx="-6" cy="9" r="2.2"/><circle cx="11" cy="-11" r="1.8"/></g>` +
    `<rect x="-16" y="12" width="32" height="7" rx="3" fill="#dcaa48" stroke="#8a6424" stroke-width="1.5"/>` +
    `<circle cx="6" cy="-1" r="9" fill="#2b4a52" stroke="#dcaa48" stroke-width="2.5"/>` +
    `<path d="M 0.5 5 Q 6 -2 11.5 5 Z" fill="#e2643a"/>` +
    `<g stroke="#e2643a" stroke-width="1.6"><path d="M 3.5 4 L 3 -3"/><path d="M 8.5 4 L 9 -3"/></g>` +
    `<circle cx="3" cy="-4" r="2.4" fill="#fff"/><circle cx="9" cy="-4" r="2.4" fill="#fff"/>` +
    `<circle cx="3.6" cy="-3.6" r="1.2" fill="#101018"/><circle cx="9.6" cy="-3.6" r="1.2" fill="#101018"/>` +
    `<g stroke="#6b2d17" stroke-width="1.6" stroke-linecap="round"><path d="M 0.5 -8.5 L 5 -6.8"/><path d="M 11.5 -8.5 L 7 -6.8"/></g>` +
    `<path d="M 13 6 Q 22 10 30 5" stroke="#e2643a" stroke-width="4" fill="none" stroke-linecap="round"/>` +
    `<path d="M 29 1 q 8 -5 10 2 l -6 1 z M 29 8 q 8 5 10 -2 l -6 -1 z" fill="#e2643a" stroke="#b5452a" stroke-width="1"/>`
  );
}

const BELL_OUTLINE = 'M -30 24 L -27 0 C -26 -22 -15 -32 0 -32 C 15 -32 26 -22 27 0 L 30 24 Z';

/** Poly's tricorn, resting on its brim at y ≈ 5. */
const HAT_SVG =
  `<path d="M -17 5 Q -15 -6 -6 -9 Q 0 -14 6 -9 Q 15 -6 17 5 Q 0 0 -17 5 Z" fill="#2a2019" stroke="#120d09" stroke-width="1.5"/>` +
  `<path d="M -14 1 Q 0 -4 14 1" stroke="#d9a93a" stroke-width="2.5" fill="none"/>` +
  `<circle cy="-12" r="3.2" fill="#fff"/>` +
  `<path class="dv-glint" d="M 12 -16 l 1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5 z" fill="#fff"/>`;

/** Where Poly's hat sits once he has it back: jauntily on the bell's right shoulder. */
const HAT_ON_BELL = { x: 17, y: -30, rot: 40, s: 0.8 };

/** Brass bell, centre 0,0; Poly looks out of the porthole (his hat appears on the bell once he has it back). */
const BELL_BODY =
  `<path d="${BELL_OUTLINE}" fill="url(#dv-brass)" stroke="#5a3d12" stroke-width="2"/>` +
  `<path d="M -25 -13 Q 0 -9 25 -13" stroke="#8a6424" stroke-width="3" fill="none"/>` +
  `<rect x="-33" y="19" width="66" height="8" rx="3" fill="#8a6424" stroke="#5a3d12" stroke-width="1.5"/>` +
  `<circle cy="-37" r="5" fill="none" stroke="#8a6424" stroke-width="3"/>` +
  `<circle cy="6" r="11.5" fill="#24434d" stroke="#8a6424" stroke-width="3"/>` +
  `<g clip-path="url(#dv-port)"><circle cy="15" r="13" fill="#6dbb7b"/>` +
  `<circle cy="7" r="5.2" fill="#fff"/><circle cx="0.6" cy="7.6" r="3" fill="#3f8fe0"/><circle cx="0.8" cy="7.8" r="1.5" fill="#101018"/>` +
  `</g>` +
  `<path d="M -6 0 A 8 8 0 0 1 -1 -4" stroke="#fff" stroke-opacity="0.55" stroke-width="1.5" fill="none"/>` +
  `<g class="dv-polyhat" opacity="0" transform="translate(${HAT_ON_BELL.x} ${HAT_ON_BELL.y}) rotate(${HAT_ON_BELL.rot}) scale(${HAT_ON_BELL.s})">${HAT_SVG}</g>`;

/** Shared frame: backdrop, a stage layer for the view, an effects layer and the depth ruler on top. */
abstract class Scene {
  readonly svg: SVGSVGElement;
  protected readonly stage: SVGGElement;
  protected readonly fx: SVGGElement;
  private readonly hl: SVGRectElement;
  private readonly ptr: SVGPathElement;

  constructor(h: number, floorY: number, crane: boolean) {
    this.svg = svgEl('svg', { viewBox: `0 0 ${W} ${h}`, class: 'dive-svg', 'font-family': 'Nunito, sans-serif' });
    this.svg.innerHTML = DEFS + backdrop(h, floorY, crane);
    this.stage = svgEl('g', {}, this.svg);
    this.fx = svgEl('g', {}, this.svg);
    const r = ruler(this.svg);
    this.hl = r.hl;
    this.ptr = r.ptr;
  }

  /** The red arrow on the ruler. */
  protected pointer(depth: number): void {
    at(this.ptr, 0, Y(depth));
  }

  /** Gold highlight of a depth on the ruler (null = off). */
  protected highlight(d: number | null): void {
    fade(this.hl, d === null ? 0 : 1);
    if (d !== null) this.hl.setAttribute('y', String(Y(d) - 12));
  }

  bubbles(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const c = svgEl('circle', { r: (1.5 + Math.random() * 3).toFixed(1), fill: 'none', stroke: '#e9fbff', 'stroke-width': 1.2, opacity: 0 }, this.fx);
      const dx = (Math.random() - 0.5) * 34;
      const rise = 40 + Math.random() * 60;
      const dur = 0.8 + Math.random() * 0.6;
      at(c, x + dx, y);
      void wait(Math.random() * 0.35)
        .then(() =>
          tween(
            dur,
            (k) => {
              at(c, x + dx + Math.sin(k * 7 + i) * 3, Math.max(SURF + 2, y - rise * k));
              fade(c, 0.9 * (1 - k));
            },
            ease.out,
          ),
        )
        .then(() => c.remove());
    }
  }
}

const BELL_H = 540;
const BELL_FLOOR = 518;
const FLOAT_X = [60, -60];
const FLOAT_Y = -12;
const WEIGHT_Y = 58;
const PEND_X = -80;
const PEND_Y = 56;
const HAT_X = 326;
const BELL_HOSE = 'M 3 -16 C 14 -60 74 -74 100 -56';

interface Gear {
  v: number;
  g: SVGGElement;
  x: number;
  y: number;
  tx: number;
  ty: number;
  /** floats only: 0 = right, 1 = left */
  slot: number;
}

/** Egon's crane with the bell: floats (+) on the sides, weights (−) below, Egon swimming alongside. */
export class DiveView extends Scene {
  private readonly hatLayer: SVGGElement;
  private readonly drop: SVGGElement;
  private readonly marker: SVGGElement;
  private readonly rope: SVGLineElement;
  private readonly bell: SVGGElement;
  private readonly sway: SVGGElement;
  private readonly tieF: SVGPathElement;
  private readonly tieW: SVGPathElement;
  private readonly items: SVGGElement;
  private readonly hand: SVGGElement;
  private readonly polyHat: SVGGElement;
  private gear: Gear[] = [];
  private pending: Gear | null = null;
  private glow: SVGCircleElement | null = null;
  private hat: SVGGElement | null = null;
  private hatY = 0;
  private target: number | null = null;
  private cur = 0;
  private picker: ((d: number) => void) | null = null;

  constructor() {
    super(BELL_H, BELL_FLOOR, true);
    this.hatLayer = svgEl('g', {}, this.stage);
    this.drop = svgEl('g', {}, this.stage);
    this.marker = svgEl('g', { opacity: 0 }, this.stage);
    svgEl('line', { x1: 58, x2: 330, stroke: '#ffc93c', 'stroke-width': 2.5, 'stroke-dasharray': '8 6' }, this.marker);
    svgEl('path', { d: BELL_OUTLINE, transform: `translate(${BELL_X} 0)`, fill: '#ffc93c', 'fill-opacity': 0.2, stroke: '#ffc93c', 'stroke-width': 2, 'stroke-dasharray': '5 4' }, this.marker);
    this.rope = svgEl('line', { x1: BELL_X, x2: BELL_X, y1: 22, y2: 40, stroke: '#5b4630', 'stroke-width': 2.5 }, this.stage);
    this.bell = svgEl('g', {}, this.stage);
    at(svgEl('g', {}, this.bell, egonSvg(BELL_HOSE)), -112, 30);
    this.sway = svgEl('g', {}, this.bell);
    this.tieF = svgEl('path', { fill: 'none', stroke: '#5b4630', 'stroke-width': 2 }, this.sway);
    this.tieW = svgEl('path', { fill: 'none', stroke: '#2a2e33', 'stroke-width': 2.5, 'stroke-dasharray': '4 2' }, this.sway);
    this.items = svgEl('g', {}, this.sway);
    svgEl('g', {}, this.sway, BELL_BODY);
    this.polyHat = this.sway.querySelector('.dv-polyhat') as SVGGElement;
    this.hand = svgEl('g', {}, this.bell);
    this.svg.addEventListener('pointerdown', (e) => {
      const pick = this.picker;
      const m = this.svg.getScreenCTM();
      if (!pick || !m) return;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      pick(clamp(Math.round((SURF - p.y) / M), BELL_MIN, BELL_MAX));
    });
    this.place(0);
  }

  get depth(): number {
    return this.cur;
  }

  /** While set, a tap on the picture reports the depth at that height. */
  setPickable(fn: ((d: number) => void) | null): void {
    this.picker = fn;
    this.svg.classList.toggle('pick', !!fn);
  }

  private place(depth: number, tilt = 0): void {
    this.cur = depth;
    at(this.bell, BELL_X, Y(depth));
    this.sway.setAttribute('transform', `rotate(${tilt.toFixed(2)})`);
    this.rope.setAttribute('y2', (Y(depth) - 42).toFixed(1));
    this.pointer(depth);
  }

  private sum(): number {
    return sumOf(this.gear.map((g) => g.v));
  }

  private makeGear(v: number, parent: SVGGElement): Gear {
    return { v, g: svgEl('g', {}, parent, gearSvg(v)), x: PEND_X, y: PEND_Y, tx: 0, ty: 0, slot: 0 };
  }

  private targets(): void {
    const ws = this.gear.filter((g) => g.v < 0);
    ws.forEach((g, i) => {
      g.tx = (i - (ws.length - 1) / 2) * 50;
      g.ty = WEIGHT_Y;
    });
    for (const g of this.gear)
      if (g.v > 0) {
        g.tx = FLOAT_X[g.slot];
        g.ty = FLOAT_Y;
      }
  }

  private drawTies(): void {
    let f = '';
    let w = '';
    for (const g of this.gear) {
      const s = g.x < 0 ? -1 : 1;
      if (g.v > 0) f += `M ${22 * s} -10 L ${(g.x - 14 * s).toFixed(1)} ${g.y.toFixed(1)} `;
      else w += `M ${(0.45 * g.x).toFixed(1)} 25 L ${g.x.toFixed(1)} ${(g.y - 20).toFixed(1)} `;
    }
    this.tieF.setAttribute('d', f);
    this.tieW.setAttribute('d', w);
  }

  private async relayout(dur: number, arc?: Gear): Promise<void> {
    this.targets();
    const from = this.gear.map((g) => [g.x, g.y]);
    await tween(dur, (k) => {
      this.gear.forEach((g, i) => {
        g.x = lerp(from[i][0], g.tx, k);
        g.y = lerp(from[i][1], g.ty, k) - (g === arc ? Math.sin(k * Math.PI) * 28 : 0);
        at(g.g, g.x, g.y);
      });
      this.drawTies();
    });
  }

  /** Shows the bell with this gear (and optionally an item in Egon's claw), without animation. */
  setup(attached: readonly number[], pending: number | null = null, depth = sumOf(attached)): void {
    this.items.replaceChildren();
    this.drop.replaceChildren();
    this.glow = null;
    this.gear = attached.map((v) => this.makeGear(v, this.items));
    this.gear.filter((g) => g.v > 0).forEach((g, i) => (g.slot = i));
    this.targets();
    for (const g of this.gear) {
      g.x = g.tx;
      g.y = g.ty;
      at(g.g, g.x, g.y);
    }
    this.drawTies();
    void this.setPending(pending, false);
    this.setMarker(null);
    this.place(depth);
  }

  /** Puts an item into Egon's claw (null = empty claw). */
  async setPending(v: number | null, animate = true): Promise<void> {
    this.hand.replaceChildren();
    const p = v === null ? null : this.makeGear(v, this.hand);
    this.pending = p;
    if (!p) return;
    at(p.g, p.x, p.y);
    if (!animate) return;
    audio.pickup();
    await tween(0.45, (k) => {
      at(p.g, p.x, p.y + 30 * (1 - k));
      fade(p.g, k);
    }, ease.out);
  }

  /** Egon hooks the item from his claw onto the bell; then the bell moves to its new depth. */
  async attach(): Promise<void> {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    this.items.append(p.g);
    if (p.v > 0) p.slot = this.gear.some((g) => g.v > 0 && g.slot === 1) ? 0 : 1;
    this.gear.unshift(p);
    await this.relayout(0.65, p);
    audio.clank();
    await this.moveTo(this.sum());
  }

  /** Egon unhooks an item: a weight sinks to the sea floor, a float pops up to the surface. */
  async remove(v: number): Promise<void> {
    const i = this.gear.findIndex((g) => g.v === v);
    if (i < 0) return;
    const [g] = this.gear.splice(i, 1);
    this.markItem(null);
    const x = BELL_X + g.x;
    const y0 = Y(this.cur) + g.y;
    this.drop.append(g.g);
    at(g.g, x, y0);
    this.drawTies();
    audio.clank();
    const y1 = v < 0 ? BELL_FLOOR - 11 : SURF + 2;
    const fly = tween(0.5 + Math.abs(y1 - y0) / 320, (k) => at(g.g, x, lerp(y0, y1, k)), v < 0 ? ease.in : ease.out).then(async () => {
      if (v < 0) return this.bubbles(x, y1, 5);
      audio.splash();
      await tween(0.6, (k) => fade(g.g, 1 - k), ease.linear);
      g.g.remove();
    });
    await Promise.all([fly, this.relayout(0.45), this.moveTo(this.sum())]);
  }

  /** The bell glides to a depth, tilting a little, then bobs. */
  async moveTo(d: number): Promise<void> {
    const from = this.cur;
    const dist = d - from;
    if (Math.abs(dist) < 1e-6) return;
    audio.bubbles(Math.min(10, 3 + Math.abs(dist)));
    this.bubbles(BELL_X, Y(from) - 34, 4 + Math.min(6, Math.abs(dist)));
    const tilt = clamp(dist, -5, 5) * 1.2;
    await tween(0.5 + 0.13 * Math.abs(dist), (k) => this.place(lerp(from, d, k), Math.sin(k * Math.PI) * tilt));
    await tween(0.7, (k) => this.place(d + Math.sin(k * Math.PI * 2) * 0.12 * (1 - k)), ease.linear);
    this.place(d);
  }

  /** Fades to a new set-up at the current depth, then the bell settles where the new gear takes it. */
  async transition(attached: readonly number[], pending: number | null = null): Promise<void> {
    const parts = [this.bell, this.drop];
    await tween(0.35, (k) => parts.forEach((p) => fade(p, 1 - k)));
    this.setup(attached, pending, this.cur);
    await tween(0.35, (k) => parts.forEach((p) => fade(p, k)));
    await this.moveTo(sumOf(attached));
  }

  /** The player's prediction: a ghost bell at that depth (null = none). */
  setMarker(d: number | null): void {
    fade(this.marker, d === null ? 0 : 1);
    if (d !== null) at(this.marker, 0, Y(d));
    this.highlight(d ?? this.target);
  }

  /** Pulsing glow around an attached item (null = off). */
  markItem(v: number | null): void {
    this.glow?.remove();
    this.glow = null;
    const g = this.gear.find((x) => x.v === v);
    if (!g) return;
    this.glow = svgEl('circle', { r: 28, cy: g.v < 0 ? -3 : 0, class: 'dv-glow' });
    g.g.prepend(this.glow);
  }

  /** Poly's hat on a rock ledge at depth d (null = no hat). */
  showHat(d: number | null): void {
    this.hatLayer.replaceChildren();
    this.hat = null;
    this.target = d;
    this.highlight(d);
    if (d === null) return;
    const y = Y(d);
    this.hatLayer.innerHTML = `<path d="M ${W} ${y + 2} L 318 ${y + 7} Q 304 ${y + 9} 310 ${y + 16} L 352 ${y + 26} L ${W} ${y + 28} Z" ${ROCK}/>`;
    this.hat = svgEl('g', {}, this.hatLayer, HAT_SVG);
    this.hatY = y + 2;
    at(this.hat, HAT_X, this.hatY);
  }

  /** The hat floats over and lands on the bell – Poly has it back. */
  async grabHat(): Promise<void> {
    const hat = this.hat;
    if (!hat) return;
    this.hat = null;
    const { x, y, rot, s } = HAT_ON_BELL;
    const y1 = Y(this.cur) + y;
    audio.whoosh();
    await tween(1, (k) =>
      at(hat, lerp(HAT_X, BELL_X + x, k), lerp(this.hatY, y1, k) - Math.sin(k * Math.PI) * 50, ` rotate(${(rot * k).toFixed(1)}) scale(${lerp(1, s, k).toFixed(3)})`),
    );
    hat.remove();
    this.wearHat(true);
    audio.pickup();
    this.bubbles(BELL_X, Y(this.cur) - 30, 8);
  }

  wearHat(on: boolean): void {
    fade(this.polyHat, on ? 1 : 0);
  }
}

const SHIP_X = 214;
const SHIP_H = 510;
const SHIP_FLOOR = 480;
/** Egon's ledge, level with the ship's keel when she hangs at −6 m. */
const LEDGE_Y = Y(-6) + 36;
const SHIP_HOSE = 'M 3 -16 C 8 -80 -30 -130 -20 -190';

type RaiseT = Extract<BellTask, { kind: 'raise' }>;

/** Yellow lift bag (+), centre 0,0, 36 × 44. */
export function bagSvg(v: number): string {
  return (
    `<path class="balloon" d="M 0 22 C -10 18 -18 8 -18 -4 C -18 -16 -10 -22 0 -22 C 10 -22 18 -16 18 -4 C 18 8 10 18 0 22 Z" fill="#f2c14e" stroke="#9a6b12" stroke-width="2"/>` +
    `<path d="M -10 -11 q 3 -6 9 -7" stroke="#fff3c4" stroke-width="3" fill="none" stroke-linecap="round"/>` +
    `<text y="6" text-anchor="middle" font-size="14" font-weight="900" fill="#1d4fa3">${fmtSigned(v)}</text>`
  );
}

/** Ballast block (−), centre 0,0, 36 × 20. */
export function blockSvg(v: number): string {
  return (
    `<rect class="blk" x="-18" y="-10" width="36" height="20" rx="3" fill="#5d6166" stroke="#2f3236" stroke-width="2"/>` +
    `<rect x="-12" y="-7" width="24" height="14" rx="3" fill="#f3e9cf"/>` +
    `<text y="4.5" text-anchor="middle" font-size="12" font-weight="900" fill="#b3261e">${fmt(v)}</text>`
  );
}

const SHIP_SVG =
  `<path d="M -7 0 L -6 -19 L -2 -14 L 1 -22 L 4 -16 L 6 0 Z" fill="#6b4423" stroke="#3e2714" stroke-width="1.5"/>` +
  `<path d="M -96 0 L -95 -20 H -58 V 0 Z" fill="#7a4f27" stroke="#3e2714" stroke-width="1.5"/>` +
  `<rect x="-90" y="-15" width="8" height="7" fill="#2b1a0c"/><rect x="-76" y="-15" width="8" height="7" fill="#2b1a0c"/>` +
  `<path d="M -96 0 L 84 0 Q 100 -2 108 -16 L 104 4 Q 96 28 70 36 L -76 36 Q -94 30 -96 0 Z" fill="#8a5a2e" stroke="#3e2714" stroke-width="2"/>` +
  `<path d="M -95 12 H 100 M -88 24 H 93" stroke="#5c3a1b" stroke-width="1.5" fill="none"/>` +
  `<rect x="-66" y="5" width="132" height="27" rx="3" fill="#2e1d0f" stroke="#1d1209" stroke-width="1.5"/>` +
  `<path d="M -40 36 q -3 8 2 14 M 30 36 q 4 7 -1 12 M 60 33 q 3 6 0 10" stroke="#2f8f5a" stroke-width="3" fill="none" stroke-linecap="round"/>`;

const LEAK = `<path d="M -87 13 l 4 2 2 -4 3 4 4 0 -2 4 3 4 -5 1 -2 4 -3 -4 -5 0 2 -4 z" fill="#120a04" stroke="#3e2714" stroke-width="1"/>`;
const PATCH =
  `<g transform="rotate(-8 -81 18)"><rect x="-91" y="10" width="20" height="16" rx="2" fill="#c49a5a" stroke="#5c3a1b" stroke-width="1.5"/>` +
  `<g fill="#3b3b3b"><circle cx="-88" cy="13" r="1.2"/><circle cx="-74" cy="13" r="1.2"/><circle cx="-88" cy="23" r="1.2"/><circle cx="-74" cy="23" r="1.2"/></g></g>`;

/** The sunken Minus Zwei: lift bags (+) on deck, ballast blocks (−) in the open hold, Egon on a ledge. */
export class ShipView extends Scene {
  private readonly t: RaiseT;
  private readonly ship: SVGGElement;
  private readonly ropes: SVGPathElement;
  private readonly bags: SVGGElement[];
  private readonly bagX: number[];
  private readonly bagS: number[];
  private readonly hold: SVGGElement;
  private readonly blocks: SVGGElement[];
  private readonly blockX: number[];
  private readonly leak: SVGGElement;
  private readonly egon: SVGGElement;
  private readonly drop: SVGGElement;
  private selF: number[] = [];
  private dumped: number[] = [];
  private cur = 0;

  constructor(t: RaiseT, stage: number) {
    super(SHIP_H, SHIP_FLOOR, false);
    this.t = t;
    const s = this.stage;
    svgEl('line', { x1: 58, x2: 330, y1: Y(t.target), y2: Y(t.target), stroke: '#ffc93c', 'stroke-width': 2.5, 'stroke-dasharray': '8 6' }, s);
    this.highlight(t.target);
    svgEl('g', {}, s, `<path d="M 0 ${LEDGE_Y} H 104 Q 116 ${LEDGE_Y + 3} 108 ${LEDGE_Y + 12} L 80 ${LEDGE_Y + 26} L 0 ${LEDGE_Y + 36} Z" ${ROCK}/>`);
    this.egon = svgEl('g', {}, s, egonSvg(SHIP_HOSE));
    at(this.egon, 86, LEDGE_Y - 27);
    this.ship = svgEl('g', {}, s);
    this.ropes = svgEl('path', { fill: 'none', stroke: '#5b4630', 'stroke-width': 2 }, this.ship);
    this.bagX = t.floats.length === 2 ? [-40, 40] : [-62, 0, 62];
    this.bagS = t.floats.map(() => 0.72);
    this.bags = t.floats.map((v) => svgEl('g', { class: 'dv-bag ghost' }, this.ship, bagSvg(v)));
    this.bags.forEach((_, i) => this.scaleBag(i, 0.72));
    svgEl('g', {}, this.ship, SHIP_SVG);
    this.leak = svgEl('g', {}, this.ship, stage === 0 ? LEAK : PATCH);
    this.hold = svgEl('g', {}, this.ship);
    this.blockX = t.ballast.length === 2 ? [-22, 22] : [-42, 0, 42];
    this.blocks = t.ballast.map((v, i) => {
      const g = svgEl('g', { class: 'dv-block' }, this.hold, blockSvg(v));
      at(g, this.blockX[i], 18);
      return g;
    });
    this.drop = svgEl('g', {}, s);
    this.place(t.start);
  }

  private place(depth: number): void {
    this.cur = depth;
    at(this.ship, SHIP_X, Y(depth));
    this.pointer(depth);
  }

  private scaleBag(i: number, s: number): void {
    this.bagS[i] = s;
    at(this.bags[i], this.bagX[i], -46 + 22 * (1 - s), ` scale(${s.toFixed(3)})`);
  }

  private drawRopes(): void {
    this.ropes.setAttribute('d', this.selF.map((i) => `M ${this.bagX[i]} -24 L ${(this.bagX[i] * 0.85).toFixed(1)} 0`).join(' '));
  }

  /** Chosen bags are tied on, chosen ballast is marked. */
  setSel(selF: readonly number[], selB: readonly number[]): void {
    this.selF = [...selF];
    this.bags.forEach((g, i) => g.classList.toggle('ghost', !selF.includes(i)));
    this.blocks.forEach((g, i) => g.classList.toggle('on', selB.includes(i)));
    this.drawRopes();
  }

  /** Bags inflate, ballast goes overboard, the ship rises to `sum` (and pops out of the water if that is above 0). */
  async lift(selF: readonly number[], selB: readonly number[], sum: number): Promise<void> {
    if (selF.length) {
      audio.whoosh();
      await tween(0.6, (k) => selF.forEach((i) => this.scaleBag(i, lerp(0.72, 1, k))), ease.outBack);
    }
    const dumps = selB.map((i, j) => wait(0.3 * j).then(() => this.dump(i)));
    if (selB.length) await wait(0.35);
    const from = this.cur;
    const to = Math.min(sum, 0.6);
    if (to !== from) {
      audio.creak();
      this.bubbles(SHIP_X, Y(from) + 30, 10);
    }
    await Promise.all([tween(0.7 + 0.16 * Math.abs(to - from), (k) => this.place(lerp(from, to, k))), ...dumps]);
    if (sum > 0) {
      audio.splash();
      this.bubbles(SHIP_X, SURF + 8, 12);
      await tween(1.2, (k) => this.place(to + Math.sin(k * Math.PI * 3) * 0.25 * (1 - k)), ease.linear);
      this.place(to);
    }
  }

  /** A ballast block flies over the bow and sinks to the sea floor, stacking up there. */
  private async dump(i: number): Promise<void> {
    const g = this.blocks[i];
    const j = this.dumped.push(i) - 1;
    const x0 = SHIP_X + this.blockX[i];
    const y0 = Y(this.cur) + 18;
    const xm = SHIP_X + 108;
    const ym = y0 - 46;
    this.drop.append(g);
    audio.pickup();
    await tween(0.5, (k) => at(g, lerp(x0, xm, k), lerp(y0, ym, k) - Math.sin(k * Math.PI) * 24, ` rotate(${(120 * k).toFixed(1)})`), ease.out);
    const x1 = SHIP_X + 100;
    const y1 = SHIP_FLOOR - 9 - 19 * j;
    await tween(0.5 + (y1 - ym) / 400, (k) => at(g, lerp(xm, x1, k), lerp(ym, y1, k), ` rotate(${lerp(120, 360, k).toFixed(1)})`), ease.in);
    this.bubbles(x1, y1, 4);
  }

  /** Undo a lift: ballast back into the hold, bags deflated, ship back at the start. */
  async reset(): Promise<void> {
    const back = this.dumped.splice(0);
    const infl = this.bagS.map((s, i) => (s > 0.75 ? i : -1)).filter((i) => i >= 0);
    if (back.length) await tween(0.3, (k) => back.forEach((i) => fade(this.blocks[i], 1 - k)), ease.linear);
    for (const i of back) {
      this.hold.append(this.blocks[i]);
      at(this.blocks[i], this.blockX[i], 18);
    }
    const from = this.cur;
    await tween(0.6, (k) => {
      back.forEach((i) => fade(this.blocks[i], k));
      infl.forEach((i) => this.scaleBag(i, lerp(1, 0.72, k)));
      this.place(lerp(from, this.t.start, k));
    });
  }

  /** Egon hops over and nails a plank over the leak. */
  async patch(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      await tween(0.3, (k) => at(this.egon, 86 + 4 * Math.sin(k * Math.PI), LEDGE_Y - 27 - 12 * Math.sin(k * Math.PI)), ease.linear);
      audio.hammer();
    }
    this.leak.innerHTML = PATCH;
    this.bubbles(SHIP_X - 81, Y(this.cur) + 18, 6);
  }
}
