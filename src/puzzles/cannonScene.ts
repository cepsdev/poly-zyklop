/**
 * SVG side view of Egon's cannon practice: the Minus Zwei on the left, the targets on the right.
 * Same scale in both directions (U px per field): the muzzle is at x = 0 and height 0 (deck height), the water at −6.
 */
import { audio } from '../audio';
import { fmt, fmtSigned } from '../math/integers';
import { ROCK_TOP, WATER, distAt, heightAt, type CannonTask, type Flight, type Shot } from '../math/cannon';
import { ease, lerp, tween, wait } from '../engine/tween';
import { egonSvg, svgEl } from './diveScene';

const U = 20;
/** Pixel x of the muzzle (x = 0). */
const X0 = 118;
const TOP = 15.5;
const BOTTOM = -7.6;
const W = 650;
const H = (TOP - BOTTOM) * U;
const XMAX = (W - X0) / U;
const X = (x: number) => X0 + x * U;
const Y = (h: number) => (TOP - h) * U;
/** Seconds per tick of flight. */
const PER_TICK = 0.36;
const BALL_R = 6;

const POS = '#1d4fa3';
const NEG = '#b3261e';
const INK = '#2b1d10';
export const GOLD = '#ffc93c';
export const signCol = (v: number) => (v > 0 ? POS : v < 0 ? NEG : INK);

const f1 = (v: number) => v.toFixed(1);
const P = (x: number, h: number) => `${f1(X(x))} ${f1(Y(h))}`;

function at(e: Element, x: number, y: number, extra = ''): void {
  e.setAttribute('transform', `translate(${f1(x)} ${f1(y)})${extra}`);
}

const fade = (e: Element, o: number) => e.setAttribute('opacity', o.toFixed(2));

// gradient ids are global in the document, hence the prefix
const DEFS = `<defs>
<linearGradient id="cn-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#78c9ec"/><stop offset="1" stop-color="#e2f6fb"/></linearGradient>
<linearGradient id="cn-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3fb6c8" stop-opacity="0.92"/><stop offset="1" stop-color="#1a6f99" stop-opacity="0.97"/></linearGradient>
<linearGradient id="cn-hull" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a6634"/><stop offset="1" stop-color="#5e3b1c"/></linearGradient>
<linearGradient id="cn-iron" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6f7a80"/><stop offset="0.45" stop-color="#3a4247"/><stop offset="1" stop-color="#1d2226"/></linearGradient>
<linearGradient id="cn-rock" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7d8a8f"/><stop offset="1" stop-color="#4c585d"/></linearGradient>
<radialGradient id="cn-copper" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#eeaa72"/><stop offset="0.55" stop-color="#c27b45"/><stop offset="1" stop-color="#7d4520"/></radialGradient>
<radialGradient id="cn-fire" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff6c2"/><stop offset="0.45" stop-color="#ffb52e"/><stop offset="1" stop-color="#e2501d" stop-opacity="0"/></radialGradient>
</defs>`;

function cloud(x: number, y: number, s: number): string {
  return `<g transform="translate(${x} ${y}) scale(${s})" fill="#fff" opacity="0.85"><ellipse rx="26" ry="8"/><ellipse cx="-10" cy="-6" rx="12" ry="9"/><ellipse cx="9" cy="-9" rx="14" ry="11"/></g>`;
}

/** Sky, a far island, the grid (one line per field) and the dashed deck line at height 0. */
function backdrop(): string {
  let s = `<rect width="${W}" height="${Y(WATER)}" fill="url(#cn-sky)"/>` + cloud(250, 48, 1) + cloud(470, 30, 0.8) + cloud(600, 86, 0.6);
  s += `<path d="M 380 ${Y(WATER)} q 40 -26 80 -22 q 22 -14 44 -4 q 30 4 50 26 Z" fill="#5f9e86" opacity="0.45"/>`;
  let grid = '';
  for (let x = 1; x <= Math.floor(XMAX); x++) grid += `M ${X(x)} ${Y(TOP)} V ${Y(WATER)} `;
  for (let h = WATER + 1; h <= Math.floor(TOP); h++) grid += `M ${X(0)} ${Y(h)} H ${W} `;
  s += `<path d="${grid}" stroke="#0a2c55" stroke-opacity="0.09" stroke-width="1"/>`;
  let bold = '';
  for (let x = 5; x <= XMAX; x += 5) bold += `M ${X(x)} ${Y(TOP)} V ${Y(WATER)} `;
  for (const h of [-5, 5, 10, 15]) bold += `M ${X(0)} ${Y(h)} H ${W} `;
  s += `<path d="${bold}" stroke="#0a2c55" stroke-opacity="0.16" stroke-width="1.2"/>`;
  s += `<line x1="${X(0)}" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="${INK}" stroke-opacity="0.5" stroke-width="2" stroke-dasharray="7 5"/>`;
  return s;
}

/** The bow of the ship with its mast (the pennant shows her number: −2 for the Minus Zwei) and Egon next to the cannon. */
function shipSvg(no: number): string {
  const rail = -0.9;
  let s = `<rect x="${X(-3.05)}" y="${Y(14.6)}" width="7" height="${Y(rail) - Y(14.6)}" fill="#6b4422" stroke="#3e2714" stroke-width="1.5"/>`;
  s += `<path d="M ${X(-4.4)} ${Y(11.2)} H ${X(-1.4)}" stroke="#6b4422" stroke-width="5" stroke-linecap="round"/>`;
  s += `<path d="M ${X(-4.3)} ${Y(11)} q ${1.4 * U} ${0.9 * U} ${2.9 * U} 0" fill="#efe2c0" stroke="#b9a274" stroke-width="1.5"/>`;
  s += `<path d="M ${X(-2.75)} ${Y(14.4)} l 34 6 l -34 7 z" fill="#1b1b1f"/>`;
  s += `<text x="${X(-2.75) + 13}" y="${Y(14.4) + 10.5}" text-anchor="middle" font-size="10" font-weight="900" fill="${no < 0 ? '#ff9b8f' : '#9cc8ff'}">${fmtSigned(no)}</text>`;
  s += `<path d="M ${X(-3.05) + 3} ${Y(14.6)} L ${X(0.9)} ${Y(rail) - 2}" stroke="#5b4630" stroke-width="1.2" opacity="0.7"/>`;
  const hull = `M ${P(-4.2, rail)} L ${P(0.3, rail)} Q ${P(0.75, rail)} ${P(1.0, -0.45)} L ${P(1.05, -0.75)} C ${P(0.9, -3.4)} ${P(0.6, -5.6)} ${P(-0.4, BOTTOM)} L ${P(-4.2, BOTTOM)} Z`;
  s += `<path d="${hull}" fill="url(#cn-hull)" stroke="#3e2714" stroke-width="2" stroke-linejoin="round"/>`;
  for (const [h, x] of [[-2.3, 0.85], [-3.7, 0.7], [-5.1, 0.45]])
    s += `<path d="M ${P(-4.2, h)} H ${f1(X(x))}" stroke="#3e2714" stroke-opacity="0.45" stroke-width="1.5"/>`;
  s += `<rect x="${X(-4.2)}" y="${Y(rail) - 3}" width="${X(0.35) - X(-4.2)}" height="7" rx="2" fill="#b07a42" stroke="#3e2714" stroke-width="1.5"/>`;
  s += `<g transform="translate(${f1(X(-1.85))} ${f1(Y(rail) - 23)}) scale(0.85)">${egonSvg('').replace('dv-copper', 'cn-copper')}</g>`;
  return s;
}

/** The carriage the barrel turns on (the trunnion is at the muzzle point x = 0, height 0). */
function carriageSvg(): string {
  return (
    `<path d="M ${P(-0.78, -0.9)} L ${P(0.62, -0.9)} L ${P(0.4, -0.32)} L ${P(-0.55, -0.32)} Z" fill="#7a4f27" stroke="#3e2714" stroke-width="1.5" stroke-linejoin="round"/>` +
    `<rect x="${X(-0.22)}" y="${Y(0.18)}" width="${0.44 * U}" height="${0.55 * U}" rx="2" fill="#5e3b1c" stroke="#3e2714" stroke-width="1.2"/>`
  );
}

/** Barrel pointing along +x, pivot at 0,0 (px). */
const BARREL =
  `<circle cx="-29" r="3.2" fill="#2a3034"/>` +
  `<path d="M -23 -7.5 L 13 -5.6 L 13 5.6 L -23 7.5 A 7.5 7.5 0 0 1 -23 -7.5 Z" fill="url(#cn-iron)" stroke="#15191c" stroke-width="1.2"/>` +
  `<rect x="-11" y="-7.4" width="3" height="14.8" rx="1" fill="#2a3034"/>` +
  `<rect x="10" y="-7" width="6" height="14" rx="2" fill="url(#cn-iron)" stroke="#15191c" stroke-width="1.2"/>` +
  `<path d="M -20 -4 L 11 -3" stroke="#a7b2b8" stroke-opacity="0.55" stroke-width="1.6" stroke-linecap="round"/>`;

const rulerBox = () => `<rect x="2" y="2" width="40" height="${Y(WATER) + 8}" rx="6" fill="#f6ecd2" stroke="#8a6a35" stroke-width="2"/>`;

const yLabel = (h: number, fill = signCol(h)) =>
  `<text x="32" y="${Y(h) + 4.5}" text-anchor="end" font-size="13" font-weight="${h === 0 ? 900 : 800}" fill="${fill}">${fmt(h)}</text>`;

function rulerLabels(): string {
  let s = '';
  for (let h = WATER; h <= Math.floor(TOP); h++) {
    s += `<line x1="35" x2="42" y1="${Y(h)}" y2="${Y(h)}" stroke="${INK}" stroke-width="${h === 0 ? 2.5 : 1.5}"/>`;
    s += yLabel(h);
  }
  return s;
}

const xLabel = (x: number, fill = '#f4fdff') =>
  `<text x="${X(x)}" y="${Y(WATER) + 23}" text-anchor="middle" font-size="12.5" font-weight="${x % 5 ? 700 : 900}" fill="${fill}">${x}</text>`;

/** The sea over everything below the water line (hull, posts, rocks). */
function seaBand(): string {
  const s = `<rect y="${Y(WATER)}" width="${W}" height="${H - Y(WATER)}" fill="url(#cn-sea)"/>`;
  let wave = `M 0 ${Y(WATER)}`;
  for (let x = 0; x < W; x += 20) wave += ' q 5 -4 10 0 t 10 0';
  return s + `<path d="${wave}" stroke="#e9fbff" stroke-width="2.5" fill="none" opacity="0.9"/>`;
}

/** The x scale on the water. */
function xLabels(): string {
  let s = '';
  for (let x = 0; x <= Math.floor(XMAX); x++) s += `<line x1="${X(x)}" x2="${X(x)}" y1="${Y(WATER) + 4}" y2="${Y(WATER) + 8}" stroke="#e9fbff" stroke-width="1.5"/>` + xLabel(x);
  return s;
}

/** Shooting target, local origin = centre; r in fields. */
function discSvg(r: number): string {
  const R = r * U;
  return (
    `<circle r="${R + 1.5}" fill="#5e3b1c"/>` +
    [1, 0.75, 0.5, 0.25].map((k, i) => `<circle r="${(R * k).toFixed(1)}" fill="${i % 2 ? '#fff6e0' : '#d8352a'}"/>`).join('') +
    `<circle r="${R + 1.5}" fill="none" stroke="#3e2714" stroke-width="2"/>`
  );
}

/** Minusbart's target out at sea: skull and crossbones on black in a red ring; local origin = centre, r in fields. */
function skullDiscSvg(r: number): string {
  const R = r * U;
  const k = f1(R / 10);
  const bone = (x1: number, y1: number, x2: number, y2: number) =>
    `<path d="M ${x1} ${y1} L ${x2} ${y2}" stroke="#f3ead2" stroke-width="1.6" stroke-linecap="round"/>` +
    [x1, x2].map((x, i) => `<circle cx="${x}" cy="${i ? y2 : y1}" r="1.1" fill="#f3ead2"/>`).join('');
  return (
    `<circle r="${R + 1.5}" fill="#2a2420"/>` +
    `<circle r="${R}" fill="#1b1b1f"/>` +
    `<circle r="${f1(R * 0.82)}" fill="none" stroke="#d8352a" stroke-width="${f1(R * 0.12)}"/>` +
    `<g transform="scale(${k})">` +
    bone(-5, 1.2, 5, 5.6) +
    bone(5, 1.2, -5, 5.6) +
    `<circle cy="-2.4" r="3.6" fill="#f3ead2"/><rect x="-2.1" y="-0.2" width="4.2" height="2.8" rx="0.6" fill="#f3ead2"/>` +
    `<circle cx="-1.35" cy="-2.4" r="1.1" fill="#1b1b1f"/><circle cx="1.35" cy="-2.4" r="1.1" fill="#1b1b1f"/>` +
    `</g>` +
    `<circle r="${R + 1.5}" fill="none" stroke="#3e2714" stroke-width="2"/>`
  );
}

/** Wooden post from the water up to `top`. */
function postSvg(x: number, top: number): string {
  return `<rect x="${f1(X(x) - 3.5)}" y="${f1(Y(top))}" width="7" height="${f1(Y(WATER - 1) - Y(top))}" fill="#7a4f27" stroke="#3e2714" stroke-width="1.5"/>`;
}

/** One of Minusbeard's powder kegs, drifting in the water; local origin = centre. */
function kegSvg(r: number): string {
  const w = r * U * 1.45;
  const h = r * U * 2;
  return (
    `<path d="M ${-w / 2} ${-h / 2} Q ${-w / 2 - 5} 0 ${-w / 2} ${h / 2} H ${w / 2} Q ${w / 2 + 5} 0 ${w / 2} ${-h / 2} Z" fill="#8a5a2c" stroke="#3e2714" stroke-width="1.8"/>` +
    [-0.3, 0.3].map((k) => `<path d="M ${-w / 2 - 3} ${f1(k * h)} H ${w / 2 + 3}" stroke="#2a2e33" stroke-width="3"/>`).join('') +
    `<circle cy="-1" r="6.5" fill="#f3ead2"/><circle cx="-2.3" cy="-2" r="1.6" fill="#1b1b1f"/><circle cx="2.3" cy="-2" r="1.6" fill="#1b1b1f"/>` +
    `<path d="M -3 3.5 h 6" stroke="#1b1b1f" stroke-width="1.4"/>`
  );
}

/** A sea stack in the way: the ball cannot pass below `top` at x. */
function stackSvg(x: number, top: number): string {
  const l = X(x) - 0.5 * U;
  const r = X(x) + 0.5 * U;
  const t = Y(top);
  const b = Y(WATER - 1);
  return (
    `<path d="M ${f1(l - 6)} ${b} L ${f1(l - 2)} ${f1(t + 30)} L ${f1(l)} ${f1(t + 6)} Q ${f1(X(x))} ${f1(t - 4)} ${f1(r)} ${f1(t + 5)} L ${f1(r + 3)} ${f1(t + 34)} L ${f1(r + 7)} ${b} Z" fill="url(#cn-rock)" stroke="#2c393e" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M ${f1(l + 4)} ${f1(t + 16)} l 5 9 M ${f1(r - 5)} ${f1(t + 44)} l -4 10" stroke="#2c393e" stroke-width="1.5" opacity="0.6"/>`
  );
}

/** The rock in the reef gate: a wall from x to the right edge, up to ROCK_TOP (above the picture); the cracked weak spot at height h. */
function gateRockSvg(x: number, h: number): string {
  const l = X(x);
  const b = Y(WATER - 1);
  const t = Y(ROCK_TOP);
  let edge = `M ${W} ${b} L ${f1(l + 4)} ${b}`;
  for (let k = WATER; k < ROCK_TOP; k += 1.5) edge += ` L ${f1(l + (Math.round(k * 7) % 3) - 1)} ${f1(Y(k + 0.75))}`;
  edge += ` L ${f1(l + 6)} ${f1(t + 6)} Q ${f1(l + 30)} ${f1(t - 10)} ${f1(l + 70)} ${f1(t - 4)} T ${W} ${f1(t - 16)} Z`;
  let s = `<path d="${edge}" fill="url(#cn-rock)" stroke="#2c393e" stroke-width="2.5" stroke-linejoin="round"/>`;
  s += `<path d="M ${f1(l + 40)} ${f1(Y(12))} l 18 26 l -6 30 M ${f1(l + 90)} ${f1(Y(2))} l -12 34 M ${f1(l + 60)} ${f1(Y(-3))} l 22 10" stroke="#2c393e" stroke-width="2" fill="none" opacity="0.45"/>`;
  const cx = l;
  const cy = Y(h);
  s += `<circle cx="${cx}" cy="${cy}" r="${U}" fill="#3a2f28" opacity="0.35"/>`;
  s += `<path d="M ${cx} ${cy} l 9 -13 l 6 -4 M ${cx} ${cy} l 14 5 l 6 10 M ${cx} ${cy} l 2 16 M ${cx} ${cy} l -1 -17 M ${cx} ${cy} l 18 -3" stroke="#1d1a17" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
  s += `<circle cx="${cx}" cy="${cy}" r="${U + 4}" fill="none" stroke="${GOLD}" stroke-width="2.5" stroke-dasharray="6 5"/>`;
  return s;
}

export type DotMark = 'wrong' | 'right' | null;

/** The flight picture: aims the barrel, shows the targets, the typed heights and the flying ball. */
export class CannonView {
  readonly svg: SVGSVGElement;
  private readonly guides: SVGGElement;
  private readonly targets: SVGGElement;
  private readonly traces: SVGGElement;
  private readonly typed: SVGGElement;
  private readonly ball: SVGGElement;
  private readonly barrel: SVGGElement;
  private readonly kick: SVGGElement;
  private readonly ticks: SVGGElement;
  private readonly hlX: SVGGElement;
  private readonly hlY: SVGGElement;
  private readonly fx: SVGGElement;
  private readonly over: SVGGElement;
  private readonly overText: SVGTextElement;
  /** The target that breaks on a hit. */
  private goal: SVGGElement | null = null;
  private task: CannonTask | null = null;
  private shot: Shot = { rise: 1, powder: 1 };
  /** Barrel angle shown (degrees) and a counter that stops older aim animations. */
  private angle = 0;
  private aimId = 0;

  /** ship: the number on the pennant (−2 before the Minus Zwei is renamed); skull: Minusbart's targets out at sea. */
  constructor(
    ship = 2,
    private readonly skull = false,
  ) {
    this.svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'cannon-svg', 'font-family': 'Nunito, sans-serif' });
    this.svg.innerHTML = DEFS + backdrop();
    this.guides = svgEl('g', { fill: 'none', stroke: '#c98400', 'stroke-width': 2, 'stroke-dasharray': '6 5' }, this.svg);
    this.targets = svgEl('g', {}, this.svg);
    this.traces = svgEl('g', {}, this.svg);
    this.typed = svgEl('g', {}, this.svg);
    this.ball = svgEl('g', { opacity: 0 }, this.svg, `<circle r="${BALL_R}" fill="#23282c" stroke="#0e1113" stroke-width="1.2"/><circle cx="-2" cy="-2" r="1.8" fill="#8d979c"/>`);
    svgEl('g', {}, this.svg, shipSvg(ship) + carriageSvg());
    this.barrel = svgEl('g', {}, this.svg);
    this.kick = svgEl('g', {}, this.barrel, BARREL);
    svgEl('circle', { cx: X(0), cy: Y(0), r: 3.6, fill: '#c99a3c', stroke: '#5a3d12', 'stroke-width': 1.5 }, this.svg);
    svgEl('g', {}, this.svg, seaBand());
    this.ticks = svgEl('g', {}, this.svg);
    svgEl('g', {}, this.svg, xLabels());
    this.hlX = svgEl('g', {}, this.svg);
    svgEl('g', {}, this.svg, rulerBox() + rulerLabels());
    this.hlY = svgEl('g', {}, this.svg);
    this.fx = svgEl('g', {}, this.svg);
    this.over = svgEl('g', { opacity: 0 }, this.svg);
    svgEl('path', { d: 'M 0 3 l -8 12 h 16 z', fill: GOLD, stroke: '#8a5308', 'stroke-width': 1.5 }, this.over);
    this.overText = svgEl('text', { y: 30, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 900, fill: POS, stroke: '#fff', 'stroke-width': 3.5, 'paint-order': 'stroke' }, this.over);
  }

  /** Turns the barrel towards the first step of the flight (powder forward, rise + 1 up) and marks the ticks on the x scale. */
  setShot(s: Shot, animate = true): void {
    this.shot = s;
    const to = (Math.atan2(s.rise + 1, s.powder) * 180) / Math.PI;
    const from = this.angle;
    const id = ++this.aimId;
    if (animate)
      void tween(
        0.25,
        (k) => {
          if (id === this.aimId) this.aim(lerp(from, to, k));
        },
        ease.out,
      );
    else this.aim(to);
    this.ticks.innerHTML = '';
    for (let t = 1; distAt(s, t) <= XMAX; t++)
      svgEl('path', { d: `M ${X(distAt(s, t))} ${Y(WATER) + 3} l -5 -8 h 10 z`, fill: GOLD, stroke: '#8a5308', 'stroke-width': 1 }, this.ticks);
  }

  private aim(deg: number): void {
    this.angle = deg;
    at(this.barrel, X(0), Y(0), ` rotate(${(-deg).toFixed(1)})`);
  }

  /** Targets, obstacles and the gold guides to the scales. */
  setTask(task: CannonTask): void {
    this.task = task;
    for (const g of [this.guides, this.targets, this.traces, this.typed, this.hlX, this.hlY, this.fx]) g.innerHTML = '';
    fade(this.ball, 0);
    this.goal = null;
    if (task.kind === 'table') {
      this.setShot(task.shot, false);
      return;
    }
    const { target: t } = task;
    for (const o of task.obstacles) if (o.x !== t.x) svgEl('g', {}, this.targets, stackSvg(o.x, o.top));
    if (task.kind === 'rock') this.goal = svgEl('g', {}, this.targets, gateRockSvg(t.x, t.h));
    else {
      if (task.kind !== 'below') svgEl('g', {}, this.targets, postSvg(t.x, t.h - t.r));
      this.goal = svgEl('g', {}, this.targets, task.kind === 'below' ? kegSvg(t.r) : this.skull ? skullDiscSvg(t.r) : discSvg(t.r));
      at(this.goal, X(t.x), Y(t.h));
    }
    const rr = t.r * U + 3;
    svgEl('path', { d: `M ${X(0.9)} ${Y(t.h)} H ${f1(X(t.x) - rr)}` + (task.kind === 'rock' ? '' : ` M ${X(t.x)} ${f1(Y(t.h) + rr)} V ${Y(WATER)}`) }, this.guides);
    svgEl('rect', { x: 4, y: Y(t.h) - 9.5, width: 36, height: 19, rx: 5, fill: GOLD, stroke: '#8a5308', 'stroke-width': 1.2 }, this.hlY);
    this.hlY.insertAdjacentHTML('beforeend', yLabel(t.h));
    svgEl('rect', { x: X(t.x) - 12, y: Y(WATER) + 9, width: 24, height: 19, rx: 5, fill: GOLD, stroke: '#8a5308', 'stroke-width': 1.2 }, this.hlX);
    this.hlX.insertAdjacentHTML('beforeend', xLabel(t.x, INK));
  }

  /** Heights typed into the flight table as hollow dots, joined from the muzzle on (null: not filled in). */
  setTyped(hs: readonly (number | null)[], marks: readonly DotMark[] = [], sel = -1): void {
    this.typed.innerHTML = '';
    const s = this.shot;
    const pt = (t: number, h: number) => `${f1(X(distAt(s, t)))} ${f1(Y(Math.max(BOTTOM, Math.min(TOP, h))))}`;
    let d = '';
    let prev: number | null = 0;
    hs.forEach((h, i) => {
      if (h !== null && prev !== null) d += `M ${pt(i, prev)} L ${pt(i + 1, h)} `;
      prev = h;
    });
    if (d) svgEl('path', { d, stroke: '#6b4a1e', 'stroke-width': 1.8, 'stroke-dasharray': '4 4', fill: 'none', opacity: 0.8 }, this.typed);
    hs.forEach((h, i) => {
      const cx = X(distAt(s, i + 1));
      if (i === sel) svgEl('line', { x1: cx, x2: cx, y1: Y(TOP), y2: Y(WATER), stroke: GOLD, 'stroke-width': 3, opacity: 0.55 }, this.typed);
      if (h === null) return;
      const [x, y] = pt(i + 1, h).split(' ').map(Number);
      const m = marks[i];
      const stroke = m === 'wrong' ? NEG : m === 'right' ? '#1e8f4e' : signCol(h);
      svgEl('circle', { cx: x, cy: y, r: 6, fill: m === 'right' ? '#c8f0d4' : '#fff', stroke, 'stroke-width': 3 }, this.typed);
      if (m === 'wrong') svgEl('path', { d: `M ${x - 4} ${y - 4} l 8 8 m 0 -8 l -8 8`, stroke: NEG, 'stroke-width': 2.2 }, this.typed);
    });
  }

  clearTyped(): void {
    this.typed.innerHTML = '';
  }

  /** Earlier shots stay as faint traces (only the last one). */
  fadeShots(): void {
    const old = Array.from(this.traces.children);
    old.slice(0, -1).forEach((e) => e.remove());
    old.slice(-1).forEach((e) => fade(e, 0.28));
  }

  /**
   * Fires the current shot: bang and smoke, the ball flies tick by tick (a dot with the height at every whole tick,
   * onTick is called there), then it hits, crashes or splashes.
   */
  async fire(f: Flight, onTick?: (t: number) => void): Promise<void> {
    const s = this.shot;
    const task = this.task;
    this.fadeShots();
    const shotG = svgEl('g', {}, this.traces);
    const trace = svgEl('polyline', { fill: 'none', stroke: '#23282c', 'stroke-width': 2.2, 'stroke-linejoin': 'round', opacity: 0.8 }, shotG);
    const dots = svgEl('g', {}, shotG);
    audio.boom();
    void this.recoil();
    let tEnd = f.tEnd;
    if (task && task.kind !== 'table') {
      if (f.result === 'hit') {
        tEnd = this.closest(task.target.x, task.target.h, f.tEnd);
        // a hit right at a tick: end exactly there so its dot and table cell appear
        if (Math.abs(tEnd - Math.round(tEnd)) < 0.03) tEnd = Math.round(tEnd);
      }
      else if (f.result === 'blocked') {
        const o = task.obstacles[f.obstacle];
        const half = o.x !== task.target.x ? 0.5 : task.kind === 'rock' ? 0 : 0.18;
        tEnd = Math.max(0.05, (o.x - half - BALL_R / U) / s.powder);
      }
    }
    const pts: string[] = [];
    let sampled = 0;
    let next = 1;
    fade(this.ball, 1);
    await tween(
      Math.max(0.3, tEnd * PER_TICK),
      (k) => {
        const t = k * tEnd;
        for (; sampled < t; sampled += 0.08) pts.push(this.px(sampled));
        trace.setAttribute('points', [...pts, this.px(t)].join(' '));
        const x = distAt(s, t);
        const h = heightAt(s.rise, t);
        at(this.ball, X(x), Y(Math.max(h, BOTTOM)));
        this.overTop(x, h);
        for (; next <= t + 1e-6; next++) {
          this.tickDot(dots, next);
          onTick?.(next);
        }
      },
      ease.linear,
    );
    fade(this.over, 0);
    await this.impact(f, tEnd);
  }

  /** "x,y" in pixels of the current shot at time t. */
  private px(t: number): string {
    return `${f1(X(distAt(this.shot, t)))},${f1(Y(heightAt(this.shot.rise, t)))}`;
  }

  /** The ball flies on into the target until it is closest to its centre. */
  private closest(x: number, h: number, t0: number): number {
    const s = this.shot;
    const d = (t: number) => (distAt(s, t) - x) ** 2 + (heightAt(s.rise, t) - h) ** 2;
    let t = t0;
    while (d(t + 0.01) < d(t)) t += 0.01;
    return t;
  }

  private tickDot(g: SVGGElement, t: number): void {
    const s = this.shot;
    const x = X(distAt(s, t));
    const h = heightAt(s.rise, t);
    if (h > TOP || x > W) return;
    const y = Y(h);
    svgEl('circle', { cx: x, cy: y, r: 4.5, fill: signCol(h), stroke: '#fff', 'stroke-width': 1.6 }, g);
    const slope = s.rise + 1 - 2 * t;
    const [dx, dy, anchor] = slope > 0 ? [-8, -5, 'end'] : slope < 0 ? [8, -5, 'start'] : [0, -10, 'middle'];
    const label = svgEl('text', {
      x: x + dx,
      y: y + dy,
      'text-anchor': anchor,
      'font-size': 14,
      'font-weight': 900,
      fill: signCol(h),
      stroke: '#fff',
      'stroke-width': 3.5,
      'stroke-linejoin': 'round',
      'paint-order': 'stroke',
    }, g);
    label.textContent = fmt(h);
  }

  /** Above the picture the ball is shown as an arrow at the top edge with its height. */
  private overTop(x: number, h: number): void {
    const out = h > TOP - 0.2 && X(x) < W;
    fade(this.over, out ? 1 : 0);
    if (!out) return;
    at(this.over, X(x), 0);
    // whole numbers only: this is the integer chapter
    this.overText.textContent = String(Math.round(h));
  }

  private async recoil(): Promise<void> {
    const tip = this.muzzle();
    this.puff(tip.x, tip.y, 7, '#e9e4da', 26, 0.9);
    this.flash(tip.x, tip.y, 13);
    await tween(0.08, (k) => at(this.kick, -7 * k, 0), ease.out);
    await tween(0.35, (k) => at(this.kick, -7 * (1 - k), 0), ease.inOut);
  }

  private muzzle(): { x: number; y: number } {
    const a = (this.angle * Math.PI) / 180;
    return { x: X(0) + 16 * Math.cos(a), y: Y(0) - 16 * Math.sin(a) };
  }

  private async impact(f: Flight, tEnd: number): Promise<void> {
    const s = this.shot;
    const task = this.task;
    let x = distAt(s, tEnd);
    const h = heightAt(s.rise, tEnd);
    if (f.result === 'hit' && task && task.kind !== 'table') {
      fade(this.ball, 0);
      await this.breakGoal(task.kind, x, h);
      return;
    }
    if (f.result === 'blocked') {
      audio.hammer();
      this.puff(X(x) + BALL_R, Y(h), 6, '#9aa3a6', 18, 0.7);
      const x0 = x;
      x -= 0.35;
      await tween(Math.max(0.25, Math.sqrt(h - WATER) * 0.16), (k) => at(this.ball, X(lerp(x0, x, k)), Y(lerp(h, WATER, k * k))), ease.linear);
    }
    fade(this.ball, 0);
    audio.splash();
    this.splash(X(x));
    await wait(0.55);
  }

  private async breakGoal(kind: Exclude<CannonTask['kind'], 'table'>, x: number, h: number): Promise<void> {
    const goal = this.goal;
    if (kind === 'land' || kind === 'obstacle') {
      audio.krack();
      this.burst(X(x), Y(h), 14, ['#d8352a', '#fff6e0', '#7a4f27'], 170, true);
      if (goal) {
        const gx = X(x);
        const gy = Y(h);
        await tween(0.7, (k) => {
          at(goal, gx + 30 * k, gy + (WATER - h + 1) * U * k * k, ` rotate(${(140 * k).toFixed(0)}) scale(${(1 - 0.3 * k).toFixed(2)})`);
          fade(goal, 1 - k * k);
        }, ease.linear);
        this.splash(gx + 30);
      }
    } else {
      audio.blast();
      const big = kind === 'rock';
      this.flash(X(x), Y(h), big ? 70 : 46);
      this.burst(X(x), Y(h), big ? 26 : 16, big ? ['#6d797e', '#4c585d', '#9aa3a6'] : ['#8a5a2c', '#2a2e33', '#ffb52e'], big ? 220 : 180, true);
      this.puff(X(x), Y(h), big ? 14 : 9, '#8e8a84', big ? 60 : 40, 1.6);
      if (goal)
        await tween(big ? 1.1 : 0.4, (k) => {
          fade(goal, 1 - k);
          if (big) at(goal, 0, 40 * k * k);
        }, ease.in);
    }
    await wait(0.5);
  }
  /** Smoke or dust: soft circles that grow, drift up and fade. */
  private puff(x: number, y: number, n: number, color: string, spread: number, life: number): void {
    for (let i = 0; i < n; i++) {
      const c = svgEl('circle', { r: 3, fill: color, opacity: 0 }, this.fx);
      const a = Math.random() * Math.PI * 2;
      const d = spread * (0.3 + Math.random() * 0.7);
      const grow = 5 + Math.random() * spread * 0.45;
      void tween(
        life * (0.7 + Math.random() * 0.5),
        (k) => {
          at(c, x + Math.cos(a) * d * k, y + Math.sin(a) * d * k - 16 * k);
          c.setAttribute('r', f1(3 + grow * k));
          fade(c, 0.85 * (1 - k));
        },
        ease.out,
      ).then(() => c.remove());
    }
  }

  private flash(x: number, y: number, r: number): void {
    const c = svgEl('circle', { cx: x, cy: y, r: 1, fill: 'url(#cn-fire)' }, this.fx);
    void tween(
      0.45,
      (k) => {
        c.setAttribute('r', f1(r * (0.4 + 0.6 * k)));
        fade(c, 1 - k * k);
      },
      ease.out,
    ).then(() => c.remove());
  }

  /** Splinters, staves or rock chips flying off and falling into the sea. */
  private burst(x: number, y: number, n: number, colors: readonly string[], speed: number, spin: boolean): void {
    for (let i = 0; i < n; i++) {
      const w = 3 + Math.random() * 6;
      const h = 2 + Math.random() * 4;
      const e = svgEl('rect', { x: f1(-w / 2), y: f1(-h / 2), width: f1(w), height: f1(h), fill: colors[i % colors.length], stroke: '#1d1a17', 'stroke-width': 0.6 }, this.fx);
      const a = Math.PI * (1.05 + Math.random() * 0.9);
      const v = speed * (0.4 + Math.random() * 0.6);
      const rot = (Math.random() - 0.5) * 900;
      const life = 0.9 + Math.random() * 0.4;
      void tween(
        life,
        (k) => {
          const t = k * life;
          const py = y + Math.sin(a) * v * t + 350 * t * t;
          at(e, x + Math.cos(a) * v * t, Math.min(py, Y(WATER) + 6), spin ? ` rotate(${(rot * t).toFixed(0)})` : '');
          fade(e, py > Y(WATER) ? 0 : 1 - k * k);
        },
        ease.linear,
      ).then(() => e.remove());
    }
  }

  private splash(x: number): void {
    const y = Y(WATER);
    const ring = svgEl('ellipse', { cx: x, cy: y, rx: 4, ry: 2, fill: 'none', stroke: '#fff', 'stroke-width': 2.5 }, this.fx);
    void tween(
      0.7,
      (k) => {
        ring.setAttribute('rx', f1(4 + 22 * k));
        ring.setAttribute('ry', f1(2 + 5 * k));
        fade(ring, 1 - k);
      },
      ease.out,
    ).then(() => ring.remove());
    for (let i = 0; i < 12; i++) {
      const c = svgEl('circle', { r: f1(1.5 + Math.random() * 2.5), fill: '#e9fbff' }, this.fx);
      const vx = (Math.random() - 0.5) * 120;
      const vy = -(110 + Math.random() * 150);
      const life = 0.55 + Math.random() * 0.3;
      void tween(
        life,
        (k) => {
          const t = k * life;
          at(c, x + vx * t, y + vy * t + 400 * t * t);
          fade(c, 1 - k);
        },
        ease.linear,
      ).then(() => c.remove());
    }
  }
}
