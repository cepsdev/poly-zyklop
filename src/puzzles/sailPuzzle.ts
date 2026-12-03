import { loc, type Loc } from '../loc';
import { audio } from '../audio';
import type { Rng } from '../math/rng';
import { fmt, fmtSigned, fmtTerm } from '../math/integers';
import { genSailLeg, runRoute, sailHint, sailSolutionText, type SailLeg } from '../math/sailing';
import { button, clear, el, numHtml } from '../ui/dom';
import { tween, wait } from '../engine/tween';
import type { HintContent, PuzzleCtx, PuzzleResult } from './common';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask } from './panelPuzzle';

export interface SailOpts {
  rng: Rng;
  startRound?: number;
  /** The raft sails on in 3D after each leg (panel hidden meanwhile). */
  afterLeg?: (leg: number) => Promise<void>;
  onProgress?: (nextRound: number) => void;
}

export const SAIL_LEGS = 3;

export function runSailPuzzle(ctx: PuzzleCtx, opts: SailOpts): Promise<PuzzleResult> {
  const rounds: PanelRound[] = [];
  for (let i = 0; i < SAIL_LEGS; i++)
    rounds.push({
      make: () => new SailTask(genSailLeg(opts.rng, i)),
      after: opts.afterLeg ? () => opts.afterLeg!(i) : undefined,
    });
  return runPanelPuzzle(ctx, {
    title: loc('Kurs auf die Riff-Insel', 'Course for Reef Island'),
    width: 960,
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
    className: 'sail-panel',
  });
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

class SailTask implements PanelTask {
  readonly task: Loc;
  readonly checkLabel = loc('Lossegeln!', 'Set sail!');
  readonly hints: (() => HintContent)[] = [
    () => ({ text: sailHint(this.leg, this.lastTry)[0] }),
    () => ({ text: sailHint(this.leg, this.lastTry)[1] }),
  ];
  private route: number[] = [];
  private lastTry: number[] | null = null;
  private cardEls: HTMLButtonElement[] = [];
  private routeEl = el('div', 'route');
  private svg!: SVGSVGElement;
  private boat!: SVGGElement;
  private trail!: SVGGElement;
  private enabled = true;
  private result: number | null = null;

  constructor(private leg: SailLeg) {
    const reefs = leg.reefs.map(fmt).join(' und ');
    const reefsEn = leg.reefs.map(fmt).join(' and ');
    this.task = loc(
      `Segle von *${fmt(leg.start)}* zur Insel bei *${fmt(leg.target)}*. Lege genau *${leg.picks} Karten* in der Reihenfolge, in der du sie spielen willst.\nWind schiebt nach Plus, Strömung nach Minus. Halte nie auf einem Riff an (${reefs})!`,
      `Sail from *${fmt(leg.start)}* to the island at *${fmt(leg.target)}*. Lay exactly *${leg.picks} cards* in the order you want to play them.\nWind pushes towards plus, current towards minus. Never stop on a reef (${reefsEn})!`,
    );
  }

  private X(v: number): number {
    return PAD + (v - this.leg.min) * U;
  }

  mount(content: HTMLElement): void {
    const wrap = el('div', 'chart-wrap');
    wrap.innerHTML = this.chartSvg();
    this.svg = wrap.querySelector('svg')!;
    this.boat = this.svg.querySelector('#boat') as SVGGElement;
    this.trail = this.svg.querySelector('#trail') as SVGGElement;
    this.placeBoat(this.leg.start);

    const cards = el('div', 'cards');
    this.leg.cards.forEach((c, i) => {
      const wind = c > 0;
      const b = button(null, () => this.toggleCard(i), `card ${wind ? 'wind' : 'current'}`, wind ? WIND_ICON : WAVE_ICON);
      const val = el('span', 'val');
      val.innerHTML = numHtml(c, fmtSigned(c));
      b.append(el('span', 'kind', wind ? loc('Wind', 'Wind') : loc('Strömung', 'Current')), val, el('span', 'order'), el('span', 'key', String(i + 1)));
      this.cardEls.push(b);
      cards.append(b);
    });
    content.append(wrap, this.routeEl, cards);
    this.render();
  }

  private chartSvg(): string {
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
    s += `<path d="M${tx - 18} ${LINE_Y - 20} v-30 l16 6 l-16 6" fill="#e2492f" stroke="#5a2a10" stroke-width="2"/>`;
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
    s += `<g id="trail"></g>`;
    // the raft
    s += `<g id="boat"><g transform="translate(0 ${LINE_Y - 10})">`;
    s += `<rect x="-17" y="-6" width="34" height="9" rx="3" fill="#a8743f" stroke="#5a3a1a" stroke-width="2"/>`;
    s += `<line x1="0" y1="-6" x2="0" y2="-46" stroke="#5a3a1a" stroke-width="3"/>`;
    s += `<path d="M2 -44 L2 -12 L24 -14 Z" fill="#fff8e6" stroke="#8a6a35" stroke-width="2"/>`;
    s += `<circle cx="-7" cy="-14" r="6" fill="#7cc0d8" stroke="#2b1d10" stroke-width="1.5"/><circle cx="-7" cy="-15" r="2.4" fill="#fff"/><circle cx="-7" cy="-15" r="1.2" fill="#2b1d10"/>`;
    s += `</g></g>`;
    return s + '</svg>';
  }

  private placeBoat(v: number, dy = 0, rot = 0): void {
    this.boat.setAttribute('transform', `translate(${this.X(v)} ${dy}) rotate(${rot} 0 ${LINE_Y})`);
  }

  private render(): void {
    const used = new Set(this.route);
    this.cardEls.forEach((b, i) => {
      b.classList.toggle('used', used.has(i));
      const o = b.querySelector('.order') as HTMLElement;
      const k = this.route.indexOf(i);
      o.textContent = k >= 0 ? `${k + 1}.` : '';
      b.disabled = !this.enabled;
    });
    clear(this.routeEl);
    const start = el('span', 'route-start');
    start.innerHTML = numHtml(this.leg.start);
    this.routeEl.append(start);
    for (let i = 0; i < this.leg.picks; i++) {
      this.routeEl.append(el('span', 'op', '+'));
      const idx = this.route[i];
      const slot = el('button', 'slot' + (idx === undefined ? ' empty' : ''));
      slot.type = 'button';
      if (idx !== undefined) {
        const c = this.leg.cards[idx];
        slot.innerHTML = numHtml(c, fmtTerm(c));
        slot.addEventListener('click', () => this.toggleCard(idx));
        slot.disabled = !this.enabled;
      } else slot.textContent = ' ';
      this.routeEl.append(slot);
    }
    const res = el('span', 'route-result');
    res.innerHTML = `= ${this.result === null ? '?' : numHtml(this.result)}`;
    this.routeEl.append(res);
  }

  private toggleCard(i: number): void {
    if (!this.enabled) return;
    const k = this.route.indexOf(i);
    if (k >= 0) this.route.splice(k, 1);
    else if (this.route.length < this.leg.picks) this.route.push(i);
    // all boxes full: the new card replaces the last one
    else this.route[this.route.length - 1] = i;
    audio.click();
    this.result = null;
    this.resetBoat();
    this.render();
  }

  private resetBoat(): void {
    this.clearTrail();
    this.boat.setAttribute('opacity', '1');
    this.placeBoat(this.leg.start);
  }

  key(e: KeyboardEvent): boolean {
    const d = /^(Digit|Numpad)([1-9])$/.exec(e.code);
    if (d) {
      const i = Number(d[2]) - 1;
      if (i < this.leg.cards.length) this.toggleCard(i);
      return true;
    }
    if (e.code === 'Backspace' || e.code === 'Delete') {
      if (this.route.length) this.toggleCard(this.route[this.route.length - 1]);
      return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.render();
  }

  private clearTrail(): void {
    while (this.trail.firstChild) this.trail.removeChild(this.trail.firstChild);
  }

  private svgEl(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text !== undefined) e.textContent = text;
    this.trail.append(e);
    return e;
  }

  /** Sails the route on the chart; resolves with the route result. */
  private async sail(seq: number[]): Promise<ReturnType<typeof runRoute>> {
    const r = runRoute(this.leg, seq);
    this.resetBoat();
    audio.whoosh();
    let pos = this.leg.start;
    for (let k = 0; k < r.positions.length; k++) {
      const next = r.positions[k];
      const delta = next - pos;
      const x1 = this.X(pos);
      const x2 = this.X(Math.max(this.leg.min - 1.2, Math.min(this.leg.max + 1.2, next)));
      const peak = LINE_Y - 62 - Math.min(30, Math.abs(delta) * 3);
      const color = delta > 0 ? '#2f7cf6' : '#e2492f';
      this.svgEl('path', {
        d: `M ${x1} ${LINE_Y - 4} Q ${(x1 + x2) / 2} ${peak} ${x2} ${LINE_Y - 4}`,
        fill: 'none',
        stroke: color,
        'stroke-width': 3.5,
        'stroke-dasharray': '7 5',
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
        },
        fmtSigned(delta),
      );
      const from = pos;
      await tween(0.45 + Math.abs(delta) * 0.07, (t) => {
        const v = from + (next - from) * t;
        this.placeBoat(v, -Math.sin(t * Math.PI) * 8, Math.sin(t * Math.PI * 4) * 4);
      });
      pos = next;
      if (k === r.positions.length - 1 && (r.offChart || r.reefHit !== null)) break;
      this.svgEl('circle', { cx: this.X(pos), cy: LINE_Y, r: 6, fill: '#fff', stroke: '#2b1d10', 'stroke-width': 2 });
      audio.splash();
      await wait(0.15);
    }
    if (r.reefHit !== null) {
      audio.wrong();
      await tween(0.6, (t) => this.placeBoat(r.reefHit!, 0, Math.sin(t * Math.PI * 8) * 14 * (1 - t)));
      this.placeBoat(r.reefHit, 0, 18);
    } else if (r.offChart) {
      await tween(0.5, (t) => this.boat.setAttribute('opacity', String(1 - t)));
    }
    return r;
  }

  async evaluate(): Promise<EvalResult> {
    const { leg } = this;
    if (this.route.length < leg.picks)
      return {
        kind: 'incomplete',
        msg: loc(`Lege genau ${leg.picks} Karten in die Kästchen.`, `Put exactly ${leg.picks} cards into the boxes.`),
      };
    this.lastTry = [...this.route];
    const r = await this.sail(this.route);
    this.result = r.final;
    this.render();
    if (r.ok) {
      audio.fanfare();
      return { kind: 'ok', msg: loc(`Land in Sicht! Das Floß ist bei ${fmt(leg.target)} angekommen.`, `Land ho! The raft has reached ${fmt(leg.target)}.`) };
    }
    let msg: Loc;
    if (r.reefHit !== null)
      msg = loc(`Krach! Bei ${fmt(r.reefHit)} liegt ein Riff.`, `Crash! There is a reef at ${fmt(r.reefHit)}.`);
    else if (r.offChart) msg = loc('Hoppla – das Floß ist von der Karte gesegelt!', 'Oops – the raft sailed off the chart!');
    else
      msg = loc(
        `Das Floß ist bei ${fmt(r.final)} gelandet – die Insel liegt aber bei ${fmt(leg.target)}.`,
        `The raft ended up at ${fmt(r.final)} – but the island is at ${fmt(leg.target)}.`,
      );
    return { kind: 'wrong', msg };
  }

  async solve(): Promise<HintContent> {
    const sol = sailSolutionText(this.leg);
    this.route = [...sol.seq];
    this.result = null;
    this.render();
    const r = await this.sail(this.route);
    this.result = r.final;
    this.render();
    return { text: sol.text };
  }
}
