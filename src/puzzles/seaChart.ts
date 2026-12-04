import { loc } from '../loc';
import { audio } from '../audio';
import { fmt, fmtSigned } from '../math/integers';
import { tween, wait } from '../engine/tween';
import { button, el, numHtml } from '../ui/dom';

/** What the sea chart shows of a leg (both sailing puzzles). */
export interface ChartLeg {
  start: number;
  target: number;
  reefs: readonly number[];
  min: number;
  max: number;
}

const U = 34;
const PAD = 34;
const LINE_Y = 128;
const H = 182;
const SVGNS = 'http://www.w3.org/2000/svg';

const WIND_ICON =
  '<svg viewBox="0 0 40 30"><path d="M3 10 H24 a5 5 0 1 0 -5 -5 M3 17 H32 a5 5 0 1 1 -5 5 M3 24 H18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
const WAVE_ICON =
  '<svg viewBox="0 0 40 30"><path d="M2 12 q5 -6 9 0 t9 0 t9 0 t9 0 M2 22 q5 -6 9 0 t9 0 t9 0 t9 0" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';

/** A wind (+) or current (−) card with its value, the order it is played in and its key. */
export function sailCard(v: number, key: number, onClick: () => void, cls = ''): HTMLButtonElement {
  const wind = v > 0;
  const b = button(null, onClick, `card ${wind ? 'wind' : 'current'}${cls ? ' ' + cls : ''}`, wind ? WIND_ICON : WAVE_ICON);
  const val = el('span', 'val');
  val.innerHTML = numHtml(v, fmtSigned(v));
  b.append(el('span', 'kind', wind ? loc('Wind', 'Wind') : loc('Strömung', 'Current')), val, el('span', 'order'), el('span', 'key', String(key)));
  return b;
}

/** Poly's raft (chapter 1); origin on the number line. */
export const RAFT_SVG =
  `<rect x="-17" y="-6" width="34" height="9" rx="3" fill="#a8743f" stroke="#5a3a1a" stroke-width="2"/>` +
  `<line x1="0" y1="-6" x2="0" y2="-46" stroke="#5a3a1a" stroke-width="3"/>` +
  `<path d="M2 -44 L2 -12 L24 -14 Z" fill="#fff8e6" stroke="#8a6a35" stroke-width="2"/>` +
  `<circle cx="-7" cy="-14" r="6" fill="#7cc0d8" stroke="#2b1d10" stroke-width="1.5"/><circle cx="-7" cy="-15" r="2.4" fill="#fff"/><circle cx="-7" cy="-15" r="1.2" fill="#2b1d10"/>`;

/** The Plus Zwei (chapter 2): two masts, a blue pennant and Poly's eye over the stern. */
export const SHIP_SVG =
  `<path d="M-6 -60 V-10 M11 -50 V-10" stroke="#5a3a1a" stroke-width="3"/>` +
  `<path d="M-6 -60 h15 l-4 4 l4 4 h-15 z" fill="#1d4fa3" stroke="#0f2d63" stroke-width="1"/>` +
  `<path d="M-18 -50 Q-6 -46 6 -50 L5 -20 Q-6 -16 -17 -20 Z" fill="#fff8e6" stroke="#8a6a35" stroke-width="2"/>` +
  `<path d="M2 -44 Q11 -41 20 -44 L19 -19 Q11 -16 3 -19 Z" fill="#fff8e6" stroke="#8a6a35" stroke-width="2"/>` +
  `<circle cx="-21" cy="-20" r="5.5" fill="#7cc0d8" stroke="#2b1d10" stroke-width="1.5"/><circle cx="-20" cy="-21" r="2.2" fill="#fff"/><circle cx="-19.6" cy="-21" r="1.1" fill="#2b1d10"/>` +
  `<path d="M-28 -15 H-14 V-9 H24 L31 -14 L24 4 H-21 Z" fill="#7a4a22" stroke="#3e2714" stroke-width="2" stroke-linejoin="round"/>` +
  `<path d="M-24 -5 H25" stroke="#c48a4e" stroke-width="1.5"/>` +
  `<circle cx="-7" cy="-1" r="2" fill="#2a2e33"/><circle cx="6" cy="-1" r="2" fill="#2a2e33"/>`;

export interface ChartEnd {
  reefHit: number | null;
  offChart: boolean;
}

/** The sea chart: number line, island at the target, reefs and the boat, which sails routes hop by hop. */
export class SeaChart {
  readonly el = el('div', 'chart-wrap');
  private readonly svg: SVGSVGElement;
  private readonly boat: SVGGElement;
  private readonly trail: SVGGElement;

  /** pirate: a black flag on the island (Pirate Harbour). */
  constructor(
    private leg: ChartLeg,
    boat: string,
    pirate = false,
  ) {
    this.el.innerHTML = this.chartSvg(boat, pirate);
    this.svg = this.el.querySelector('svg')!;
    this.boat = this.svg.querySelector('.boat') as SVGGElement;
    this.trail = this.svg.querySelector('.trail') as SVGGElement;
    this.placeBoat(leg.start);
  }

  private X(v: number): number {
    return PAD + (v - this.leg.min) * U;
  }

  private chartSvg(boat: string, pirate: boolean): string {
    const { min, max, start, target, reefs } = this.leg;
    const W = (max - min) * U + PAD * 2;
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" xmlns="${SVGNS}" font-family="Nunito, sans-serif">`;
    s += `<defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fdbe6"/><stop offset="1" stop-color="#5fb8c9"/></linearGradient></defs>`;
    s += `<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="18" fill="url(#sea)" stroke="#8a6a35" stroke-width="4"/>`;
    for (let i = 0; i < 9; i++) {
      const x = 40 + ((i * 97) % (W - 80));
      const y = 26 + ((i * 37) % 60);
      s += `<path d="M${x} ${y} q6 -5 12 0 t12 0" fill="none" stroke="#e8fbff" stroke-width="2" opacity="0.6"/>`;
    }
    // island at the target
    const tx = this.X(target);
    s += `<ellipse cx="${tx}" cy="${LINE_Y - 16}" rx="30" ry="11" fill="#f2d58f" stroke="#c9a55a" stroke-width="2"/>`;
    s += `<path d="M${tx + 4} ${LINE_Y - 22} q-2 -26 6 -44" fill="none" stroke="#7a5230" stroke-width="5" stroke-linecap="round"/>`;
    s += `<path d="M${tx + 10} ${LINE_Y - 66} q-18 -6 -26 8 M${tx + 10} ${LINE_Y - 66} q16 -8 26 6 M${tx + 10} ${LINE_Y - 66} q-6 -14 -20 -14 M${tx + 10} ${LINE_Y - 66} q10 -14 22 -10" fill="none" stroke="#2f9d4a" stroke-width="7" stroke-linecap="round"/>`;
    s += `<path d="M${tx - 18} ${LINE_Y - 20} v-30 l16 6 l-16 6" fill="${pirate ? '#1b1b1f' : '#e2492f'}" stroke="#5a2a10" stroke-width="2"/>`;
    if (pirate) s += `<circle cx="${tx - 12}" cy="${LINE_Y - 44}" r="2.6" fill="#f3ead2"/>`;
    // reefs
    for (const r of reefs) {
      const x = this.X(r);
      s += `<path d="M${x - 16} ${LINE_Y - 6} l6 -16 l5 7 l6 -14 l6 12 l5 -6 l4 17 z" fill="#6b5d50" stroke="#3b3128" stroke-width="2"/>`;
      s += `<path d="M${x - 18} ${LINE_Y - 4} q9 -5 18 0 t18 0" fill="none" stroke="#fff" stroke-width="2.5"/>`;
      s += `<text x="${x}" y="${LINE_Y - 30}" text-anchor="middle" font-size="18" font-weight="900" fill="#b3261e">⚠</text>`;
    }
    // number line
    s += `<line x1="${PAD - 18}" y1="${LINE_Y}" x2="${W - PAD + 14}" y2="${LINE_Y}" stroke="#2b1d10" stroke-width="3"/>`;
    s += `<path d="M ${W - PAD + 22} ${LINE_Y} l -12 -7 l 0 14 z" fill="#2b1d10"/>`;
    for (let v = min; v <= max; v++) {
      const x = this.X(v);
      const big = v % 5 === 0;
      const color = v < 0 ? '#b3261e' : v > 0 ? '#1d4fa3' : '#2b1d10';
      s += `<line x1="${x}" y1="${LINE_Y - (big ? 9 : 5)}" x2="${x}" y2="${LINE_Y + (big ? 9 : 5)}" stroke="#2b1d10" stroke-width="${big ? 3 : 2}"/>`;
      const strong = big || v === start || v === target || reefs.includes(v);
      s += `<text x="${x}" y="${LINE_Y + 30}" text-anchor="middle" font-size="${strong ? 19 : 15}" font-weight="${strong ? 900 : 700}" fill="${color}">${fmt(v)}</text>`;
    }
    s += `<circle cx="${this.X(start)}" cy="${LINE_Y}" r="7" fill="#ffc93c" stroke="#2b1d10" stroke-width="2"/>`;
    s += `<g class="trail"></g>`;
    s += `<g class="boat"><g transform="translate(0 ${LINE_Y - 10})">${boat}</g></g>`;
    return s + '</svg>';
  }

  private placeBoat(v: number, dy = 0, rot = 0): void {
    this.boat.setAttribute('transform', `translate(${this.X(v)} ${dy}) rotate(${rot} 0 ${LINE_Y})`);
  }

  /** The boat back at the start, no trail. */
  reset(): void {
    this.clearTrail();
    this.boat.setAttribute('opacity', '1');
    this.placeBoat(this.leg.start);
  }

  clearTrail(): void {
    while (this.trail.firstChild) this.trail.removeChild(this.trail.firstChild);
  }

  private svgEl(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text !== undefined) e.textContent = text;
    this.trail.append(e);
    return e;
  }

  /** A dashed arc from one value to another, labelled in the middle; returns the arc's peak. */
  private arc(from: number, to: number, label: string, opacity = 1): number {
    const x1 = this.X(from);
    const x2 = this.X(Math.max(this.leg.min - 1.2, Math.min(this.leg.max + 1.2, to)));
    const peak = LINE_Y - 62 - Math.min(30, Math.abs(to - from) * 3);
    const color = to > from ? '#2f7cf6' : '#e2492f';
    const g = { opacity };
    this.svgEl('path', {
      d: `M ${x1} ${LINE_Y - 4} Q ${(x1 + x2) / 2} ${peak} ${x2} ${LINE_Y - 4}`,
      fill: 'none',
      stroke: color,
      'stroke-width': 3.5,
      'stroke-dasharray': '7 5',
      ...g,
    });
    this.svgEl(
      'text',
      {
        x: (x1 + x2) / 2,
        y: (LINE_Y - 4 + peak) / 2 - 2,
        'text-anchor': 'middle',
        'font-size': 20,
        'font-weight': 900,
        fill: color,
        stroke: '#e8fbff',
        'stroke-width': 4,
        'paint-order': 'stroke',
        ...g,
      },
      label,
    );
    return peak;
  }

  /** A faint arc without the boat moving (a mentor's demo). */
  ghost(from: number, to: number, label: string): void {
    this.arc(from, to, label, 0.6);
    this.svgEl('circle', { cx: this.X(to), cy: LINE_Y, r: 6, fill: '#fff', stroke: '#2b1d10', 'stroke-width': 2, opacity: 0.6 });
  }

  /**
   * Sails from the start over the stops (labels[k] on the arc to stops[k]);
   * the last stop may be a reef (the boat crashes) or off the chart (it fades away).
   */
  async sail(stops: readonly number[], labels: readonly string[], end: ChartEnd): Promise<void> {
    this.reset();
    audio.whoosh();
    let pos = this.leg.start;
    for (let k = 0; k < stops.length; k++) {
      const next = stops[k];
      this.arc(pos, next, labels[k]);
      const from = pos;
      await tween(0.45 + Math.abs(next - from) * 0.07, (t) => {
        const v = from + (next - from) * t;
        this.placeBoat(v, -Math.sin(t * Math.PI) * 8, Math.sin(t * Math.PI * 4) * 4);
      });
      pos = next;
      if (k === stops.length - 1 && (end.offChart || end.reefHit !== null)) break;
      this.svgEl('circle', { cx: this.X(pos), cy: LINE_Y, r: 6, fill: '#fff', stroke: '#2b1d10', 'stroke-width': 2 });
      audio.splash();
      await wait(0.15);
    }
    if (end.reefHit !== null) {
      const reef = end.reefHit;
      audio.wrong();
      await tween(0.6, (t) => this.placeBoat(reef, 0, Math.sin(t * Math.PI * 8) * 14 * (1 - t)));
      this.placeBoat(reef, 0, 18);
    } else if (end.offChart) {
      await tween(0.5, (t) => this.boat.setAttribute('opacity', String(1 - t)));
    }
  }
}
