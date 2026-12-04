import { loc, type Loc } from '../loc';
import { audio } from '../audio';
import type { Rng } from '../math/rng';
import { fmt, fmtSigned, fmtTerm } from '../math/integers';
import { genSailLeg, runRoute, sailHint, sailSolutionText, type SailLeg } from '../math/sailing';
import { clear, el, numHtml } from '../ui/dom';
import type { HintContent, PuzzleCtx, PuzzleResult } from './common';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask } from './panelPuzzle';
import { RAFT_SVG, SeaChart, sailCard } from './seaChart';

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
  private readonly chart: SeaChart;
  private enabled = true;
  private result: number | null = null;

  constructor(private leg: SailLeg) {
    this.chart = new SeaChart(leg, RAFT_SVG);
    const reefs = leg.reefs.map(fmt).join(' und ');
    const reefsEn = leg.reefs.map(fmt).join(' and ');
    this.task = loc(
      `Segle von *${fmt(leg.start)}* zur Insel bei *${fmt(leg.target)}*. Lege genau *${leg.picks} Karten* in der Reihenfolge, in der du sie spielen willst.\nWind schiebt nach Plus, Strömung nach Minus. Halte nie auf einem Riff an (${reefs})!`,
      `Sail from *${fmt(leg.start)}* to the island at *${fmt(leg.target)}*. Lay exactly *${leg.picks} cards* in the order you want to play them.\nWind pushes towards plus, current towards minus. Never stop on a reef (${reefsEn})!`,
    );
  }

  mount(content: HTMLElement): void {
    const cards = el('div', 'cards');
    this.leg.cards.forEach((c, i) => {
      const b = sailCard(c, i + 1, () => this.toggleCard(i));
      this.cardEls.push(b);
      cards.append(b);
    });
    content.append(this.chart.el, this.routeEl, cards);
    this.render();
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
    this.chart.reset();
    this.render();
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

  /** Sails the route on the chart; resolves with the route result. */
  private async sail(seq: number[]): Promise<ReturnType<typeof runRoute>> {
    const r = runRoute(this.leg, seq);
    let pos = this.leg.start;
    const labels = r.positions.map((p) => {
      const d = p - pos;
      pos = p;
      return fmtSigned(d);
    });
    await this.chart.sail(r.positions, labels, r);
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
