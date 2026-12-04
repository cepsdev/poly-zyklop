/**
 * The voyage to Pirate Harbour (Riff-Insel): three legs of sail 2.0 – play cards from the hand (+)
 * or take away Minusbart's cards from the chart (−) – with two cannon rounds at sea in between.
 */
import { loc, type Loc } from '../loc';
import { audio } from '../audio';
import type { Rng } from '../math/rng';
import { MINUS, fmt, fmtSigned, fmtTerm } from '../math/integers';
import {
  SAIL2_LEGS,
  genSail2Leg,
  moveDelta,
  moveTerm,
  moveValue,
  runRoute2,
  sail2Hint,
  sail2SolutionText,
  sameMove,
  solveLeg2,
  type Route2Result,
  type Sail2Leg,
  type SailMove,
} from '../math/sailing2';
import type { AimTask } from '../math/cannon';
import { clear, el, numHtml } from '../ui/dom';
import type { HintContent, PuzzleCtx, PuzzleResult } from './common';
import { Mentors } from './mentors';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask } from './panelPuzzle';
import { cannonRound, type AimStyle, type CannonScene } from './cannonPuzzle';
import { SHIP_SVG, SeaChart, sailCard } from './seaChart';

type From = SailMove['from'];

class Sail2Task implements PanelTask {
  readonly task: Loc;
  readonly checkLabel = loc('Lossegeln!', 'Set sail!');
  readonly hints: (() => HintContent)[] = [() => this.hint(0), () => this.hint(1)];
  private readonly chart: SeaChart;
  private readonly routeEl = el('div', 'route');
  private readonly cardEls: Record<From, HTMLButtonElement[]> = { hand: [], laid: [] };
  private moves: SailMove[] = [];
  private lastTry: SailMove[] | null = null;
  private enabled = true;
  private result: number | null = null;
  /** Pi's demo is on the chart (first leg) until the player makes a move. */
  private demoOn = false;

  /** demo: Pi takes one of Minusbart's cards away first; last: the leg ends in Pirate Harbour. */
  constructor(
    private mentors: Mentors,
    private leg: Sail2Leg,
    private demo: boolean,
    private last: boolean,
  ) {
    this.chart = new SeaChart(leg, SHIP_SVG, last);
    const reefs = leg.reefs.map(fmt);
    this.task = loc(
      `Segle von *${fmt(leg.start)}* ${last ? 'zum Piratenhafen' : 'zur Insel'} bei *${fmt(leg.target)}*. Mach genau *${leg.picks} Züge*: eine Karte aus deiner Hand *ausspielen* (+) oder eine von Minusbarts Karten *wegnehmen* (${MINUS}). Halte nie auf einem Riff an (${reefs.join(' und ')})!`,
      `Sail from *${fmt(leg.start)}* ${last ? 'to Pirate Harbour' : 'to the island'} at *${fmt(leg.target)}*. Make exactly *${leg.picks} moves*: *play* a card from your hand (+) or *take away* one of Minusbeard’s cards (${MINUS}). Never stop on a reef (${reefs.join(' and ')})!`,
    );
  }

  mount(content: HTMLElement): void {
    const { leg } = this;
    this.mentors.hide();
    const group = (from: From, head: Loc, values: number[], first: number) => {
      const g = el('div', `card-group ${from}`);
      const cards = el('div', 'cards');
      values.forEach((v, idx) => {
        const b = sailCard(v, first + idx, () => this.toggle({ from, idx }), from === 'laid' ? 'laid' : '');
        this.cardEls[from].push(b);
        cards.append(b);
      });
      g.append(el('div', 'card-group-head', head), cards);
      return g;
    };
    const groups = el('div', 'card-groups');
    groups.append(
      group('hand', loc('Deine Karten – ausspielen: +', 'Your cards – play: +'), leg.hand, 1),
      group('laid', loc(`Minusbarts Karten – wegnehmen: ${MINUS}`, `Minusbeard’s cards – take away: ${MINUS}`), leg.laid, leg.hand.length + 1),
    );
    content.append(this.chart.el, this.routeEl, groups, this.mentors.npc.el, this.mentors.pi.el);
    this.render();
  }

  private render(): void {
    for (const from of ['hand', 'laid'] as const)
      this.cardEls[from].forEach((b, idx) => {
        const k = this.moves.findIndex((m) => m.from === from && m.idx === idx);
        b.classList.toggle('used', k >= 0);
        (b.querySelector('.order') as HTMLElement).textContent = k >= 0 ? `${k + 1}.` : '';
        b.disabled = !this.enabled;
      });
    clear(this.routeEl);
    const start = el('span', 'route-start');
    start.innerHTML = numHtml(this.leg.start);
    this.routeEl.append(start);
    for (let i = 0; i < this.leg.picks; i++) {
      const m = this.moves[i];
      this.routeEl.append(el('span', m ? 'op' : 'op empty', m ? (m.from === 'hand' ? '+' : MINUS) : '±'));
      const slot = el('button', m ? `slot ${m.from}` : 'slot empty');
      slot.type = 'button';
      if (m) {
        const v = moveValue(this.leg, m);
        slot.innerHTML = numHtml(v, fmtTerm(v));
        slot.addEventListener('click', () => this.toggle(m));
        slot.disabled = !this.enabled;
      } else slot.textContent = ' ';
      this.routeEl.append(slot);
    }
    const res = el('span', 'route-result');
    res.innerHTML = `= ${this.result === null ? '?' : numHtml(this.result)}`;
    this.routeEl.append(res);
  }

  private toggle(m: SailMove): void {
    if (!this.enabled) return;
    this.endDemo();
    const k = this.moves.findIndex((x) => sameMove(x, m));
    if (k >= 0) this.moves.splice(k, 1);
    else if (this.moves.length < this.leg.picks) this.moves.push(m);
    // all boxes full: the new card replaces the last one
    else this.moves[this.moves.length - 1] = m;
    audio.click();
    this.result = null;
    this.chart.reset();
    this.render();
  }

  private endDemo(): void {
    if (!this.demoOn) return;
    this.demoOn = false;
    this.cardEls.laid.forEach((b) => b.classList.remove('demo'));
    this.chart.reset();
  }

  key(e: KeyboardEvent): boolean {
    const d = /^(Digit|Numpad)([1-9])$/.exec(e.code);
    if (d) {
      const i = Number(d[2]) - 1;
      const nh = this.leg.hand.length;
      if (i < nh) this.toggle({ from: 'hand', idx: i });
      else if (i - nh < this.leg.laid.length) this.toggle({ from: 'laid', idx: i - nh });
      return true;
    }
    if (e.code === 'Backspace' || e.code === 'Delete') {
      const m = this.moves[this.moves.length - 1];
      if (m) this.toggle(m);
      return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.render();
  }

  /** The card Pi takes away in the demo: a current that is no part of a solution and does not end on the island, a reef or off the chart. */
  private demoCard(): number {
    const { leg } = this;
    const sols = solveLeg2(leg);
    const inSol = (i: number, ss: SailMove[][]) => ss.some((s) => s.some((m) => m.from === 'laid' && m.idx === i));
    const fine = (i: number) => {
      const p = leg.start - leg.laid[i];
      return leg.laid[i] < 0 && !leg.reefs.includes(p) && p >= leg.min && p <= leg.max;
    };
    const idx = leg.laid.map((_, i) => i);
    const away = (i: number) => fine(i) && leg.start - leg.laid[i] !== leg.target;
    return idx.find((i) => away(i) && !inSol(i, sols)) ?? idx.find((i) => away(i) && !inSol(i, sols.slice(0, 1))) ?? idx.find(away) ?? idx.find(fine) ?? 0;
  }

  async intro(): Promise<void> {
    const m = this.mentors;
    const { leg } = this;
    if (this.demo) {
      await m.say(
        'egon',
        loc(
          'Verflixt! Minusbart hat seine Karten auf unsere Seekarte gelegt – lauter Strömungen. Ihr Sog steckt schon in unserem Startpunkt drin.',
          'Blast! Minusbeard has laid his cards on our sea chart – currents, all of them. Their pull is already in our starting point.',
        ),
      );
      const i = this.demoCard();
      const v = leg.laid[i];
      this.demoOn = true;
      this.cardEls.laid[i].classList.add('demo');
      this.chart.ghost(leg.start, leg.start - v, `${MINUS}(${fmt(v)})`);
      const term = moveTerm(leg, leg.start, { from: 'laid', idx: i });
      await m.say(
        'pi',
        loc(
          `Kein Problem! Was drinsteckt, kann man *wegnehmen*. Nehmen wir mal die Strömung ${fmt(v)} weg: ${term}. Eine negative Zahl abziehen bringt uns nach *Plus*!`,
          `No problem! What is in there can be *taken away*. Let’s take away the current ${fmt(v)}: ${term}. Subtracting a negative number takes us towards *plus*!`,
        ),
      );
      m.show(
        'pi',
        loc(
          `Jetzt du: genau ${leg.picks} Züge bis zur Insel bei ${fmt(leg.target)}. Ob du meine Karte dafür brauchst? Das findest du selbst raus!`,
          `Your turn: exactly ${leg.picks} moves to the island at ${fmt(leg.target)}. Do you need my card for that? Find out for yourself!`,
        ),
      );
      return;
    }
    await m.say(
      'egon',
      this.last
        ? loc('Da hinten – der Piratenhafen! Letzte Etappe, Landratte. Und Minusbart hat schon wieder Karten ausgelegt.', 'Over there – Pirate Harbour! Last leg, landlubber. And Minusbeard has laid out cards again.')
        : loc('Zurück an die Seekarte! Minusbart lässt nicht locker – da liegen schon wieder seine Karten.', 'Back to the chart! Minusbeard doesn’t give up – his cards are lying there again.'),
    );
    const wind = leg.laid.find((v) => v > 0);
    m.show(
      'pi',
      wind
        ? loc(
            `Vorsicht, diesmal liegt auch *Wind* dabei! Nimmst du ihn weg, fehlt sein Schub – das bremst: ${MINUS}(+${wind}) = ${fmt(-wind)}.`,
            `Careful, this time there is *wind* too! If you take it away, its push is gone – that slows us down: ${MINUS}(+${wind}) = ${fmt(-wind)}.`,
          )
        : loc(
            `Du weißt ja: Wegnehmen heißt *subtrahieren*. Und ${MINUS}(${fmt(-4)}) bringt uns um 4 nach Plus!`,
            `You know it: taking away means *subtracting*. And ${MINUS}(${fmt(-4)}) takes us 4 towards plus!`,
          ),
    );
  }

  private hint(i: number): HintContent {
    this.mentors.hide();
    return { text: sail2Hint(this.leg, this.lastTry)[i] };
  }

  /** Sails the moves on the chart: played cards by their value, removed ones as −(value). */
  private async sail(moves: readonly SailMove[]): Promise<Route2Result> {
    const r = runRoute2(this.leg, moves);
    const labels = moves.map((m) => {
      const v = fmtSigned(moveValue(this.leg, m));
      return m.from === 'hand' ? v : `${MINUS}(${v})`;
    });
    await this.chart.sail(r.positions, labels, r);
    return r;
  }

  async evaluate(): Promise<EvalResult> {
    this.mentors.hide();
    this.endDemo();
    const { leg } = this;
    if (this.moves.length < leg.picks)
      return {
        kind: 'incomplete',
        msg: loc(`Mach genau ${leg.picks} Züge: Karten ausspielen oder wegnehmen.`, `Make exactly ${leg.picks} moves: play cards or take them away.`),
      };
    this.lastTry = [...this.moves];
    const r = await this.sail(this.moves);
    this.result = r.final;
    this.render();
    if (r.ok) {
      audio.fanfare();
      return {
        kind: 'ok',
        msg: this.last
          ? loc(`Land in Sicht – der Piratenhafen bei ${fmt(leg.target)}!`, `Land ho – Pirate Harbour at ${fmt(leg.target)}!`)
          : loc(`Geschafft! Die Plus Zwei ist bei ${fmt(leg.target)} angekommen.`, `Made it! The Plus Two has reached ${fmt(leg.target)}.`),
        explain: { text: this.explain(this.moves) },
      };
    }
    let msg: Loc;
    if (r.reefHit !== null) msg = loc(`Krach! Bei ${fmt(r.reefHit)} liegt ein Riff.`, `Crash! There is a reef at ${fmt(r.reefHit)}.`);
    else if (r.offChart) msg = loc('Hoppla – die Plus Zwei ist von der Karte gesegelt!', 'Oops – the Plus Two sailed off the chart!');
    else
      msg = loc(
        `Die Plus Zwei ist bei ${fmt(r.final)} angekommen – ${this.last ? 'der Hafen' : 'die Insel'} liegt aber bei ${fmt(leg.target)}.`,
        `The Plus Two stopped at ${fmt(r.final)} – but ${this.last ? 'the harbour' : 'the island'} is at ${fmt(leg.target)}.`,
      );
    return { kind: 'wrong', msg };
  }

  /** The player's moves as calculations, and the rule behind taking cards away. */
  private explain(seq: readonly SailMove[]): Loc {
    const { leg } = this;
    let pos = leg.start;
    const terms = seq.map((m) => {
      const s = moveTerm(leg, pos, m);
      pos += moveDelta(leg, m);
      return s;
    });
    const removed = seq.filter((m) => m.from === 'laid').map((m) => moveValue(leg, m));
    const cur = removed.find((v) => v < 0);
    const wind = removed.find((v) => v > 0);
    let de = `Deine Rechnung: ${terms.join('; ')}.`;
    let en = `Your calculation: ${terms.join('; ')}.`;
    if (cur !== undefined) {
      de += ` Eine Strömung wegnehmen heißt eine negative Zahl *subtrahieren* – und das ist dasselbe, wie ihre Gegenzahl zu *addieren*: ${MINUS}(${fmt(cur)}) = +${-cur}.`;
      en += ` Taking away a current means *subtracting* a negative number – and that is the same as *adding* its opposite: ${MINUS}(${fmt(cur)}) = +${-cur}.`;
    }
    if (wind !== undefined) {
      de += ` Wind wegnehmen schiebt nach Minus: ${MINUS}(+${wind}) = ${fmt(-wind)}.`;
      en += ` Taking away wind pushes towards minus: ${MINUS}(+${wind}) = ${fmt(-wind)}.`;
    }
    return loc(de, en);
  }

  async solve(): Promise<HintContent> {
    this.mentors.hide();
    this.endDemo();
    const sol = sail2SolutionText(this.leg);
    this.moves = [...sol.seq];
    this.result = null;
    this.render();
    const r = await this.sail(this.moves);
    this.result = r.final;
    this.render();
    return { text: sol.text };
  }
}

/** Egon's cannon at sea, abeam to port: Minusbart's powder keg drifting towards the ship, his skull target behind a rock. */
const SEA_STYLE: AimStyle = {
  skull: true,
  task: ({ kind, target: { x, h } }) => {
    if (kind === 'below')
      return loc(
        `Minusbarts Pulverfass treibt bei x = ${x} auf uns zu – auf Höhe ${fmt(h)}, also *unter* Deckhöhe. Versenk es!`,
        `Minusbeard’s powder keg is drifting towards us at x = ${x} – at height ${fmt(h)}, that is *below* deck height. Sink it!`,
      );
    if (kind === 'obstacle')
      return loc(
        `Triff Minusbarts Totenkopf-Scheibe bei x = ${x} auf Höhe ${fmt(h)}. Aber Vorsicht: Davor ragt ein Fels aus dem Wasser!`,
        `Hit Minusbeard’s skull target at x = ${x}, height ${fmt(h)}. But careful: a rock sticks out of the water in front of it!`,
      );
    return undefined;
  },
  intro: async (m: Mentors, t: AimTask) => {
    if (t.kind === 'below') {
      await m.say(
        'egon',
        loc('Pulverfass an Backbord! Minusbart lässt es auf uns zutreiben.', 'Powder keg to port! Minusbeard is letting it drift towards us.'),
      );
      m.show('egon', loc('Es liegt *unter* Deckhöhe – versenk es, bevor es uns erwischt! Rumms!', 'It lies *below* deck height – sink it before it gets us! Kaboom!'));
    } else if (t.kind === 'obstacle') {
      await m.say(
        'egon',
        loc(
          'Da drüben, hinter dem Felsen: eine Totenkopf-Scheibe! Damit markiert Minusbart sein Revier – der alte Angeber.',
          'Over there, behind the rock: a skull target! That’s how Minusbeard marks his territory – the old show-off.',
        ),
      );
      await m.say('pi', loc('Und wenn wir einfach dran vorbeisegeln?', 'And what if we just sail past it?'));
      m.show('egon', loc('Kommt nicht in Frage, Federvieh! Schieß über den Felsen – runter mit dem Ding!', 'Out of the question, featherbrain! Shoot over the rock – down with that thing!'));
    }
  },
};

export type VoyageRound = 'sail' | 'below' | 'obstacle';

/** Three legs under sail, with Minusbart's keg and his skull target in between. */
export const VOYAGE_ROUNDS: readonly VoyageRound[] = ['sail', 'below', 'sail', 'obstacle', 'sail'];

/** The sail leg a round is (0, 1, 2), or −1 for a cannon round. */
export function voyageLeg(round: number): number {
  return VOYAGE_ROUNDS[round] === 'sail' ? VOYAGE_ROUNDS.slice(0, round).filter((k) => k === 'sail').length : -1;
}

export interface VoyageOpts {
  rng: Rng;
  startRound?: number;
  onProgress?: (nextRound: number) => void;
  /** Pi's demo before the first leg (default: on). */
  demo?: boolean;
  /** The cannon shots in 3D. */
  scene?: CannonScene;
  /** Scenes before/after a round (panel hidden); after a cannon round the 3D scene fires first. */
  before?: (round: number) => Promise<void>;
  after?: (round: number) => Promise<void>;
}

export function runVoyagePuzzle(ctx: PuzzleCtx, opts: VoyageOpts): Promise<PuzzleResult> {
  const mentors = new Mentors(ctx);
  const { rng, scene, before, after, demo = true } = opts;
  const rounds = VOYAGE_ROUNDS.map((kind, r): PanelRound => {
    const b = before && (() => before(r));
    const a = after && (() => after(r));
    if (kind !== 'sail') return cannonRound({ rng, kind, mentors, scene, style: SEA_STYLE, before: b, after: a });
    const leg = voyageLeg(r);
    return {
      make: () => new Sail2Task(mentors, genSail2Leg(rng, leg), demo && leg === 0, leg === SAIL2_LEGS - 1),
      before: b,
      after: a,
    };
  });
  return runPanelPuzzle(ctx, {
    title: loc('Kurs auf den Piratenhafen', 'Course for Pirate Harbour'),
    width: 1000,
    className: 'sail-panel dive-panel',
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
  }).then((res) => {
    scene?.clear();
    return res;
  });
}
