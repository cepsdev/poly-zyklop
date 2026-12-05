import { joinLoc, loc, type Loc } from '../loc';
import type { Rng } from '../math/rng';
import { fmt } from '../math/integers';
import { DUEL_KINDS, PLANK_MAX, PLANK_MIN, duelKind, genExchange, type Exchange } from '../math/duel';
import { ITEM_ICONS } from '../ui/icons';
import { el, setText } from '../ui/dom';
import type { HintContent, PuzzleCtx, PuzzleResult } from './common';
import { ComebackView } from './comeback';
import { Mentors } from './mentors';
import { runPanelPuzzle, type EvalResult, type PanelTask, type TaskApi } from './panelPuzzle';

/** The 3D duel on the plank while the panel is docked at the bottom of the screen. */
export interface DuelScene {
  /** Minusbeard calls out his attack. */
  attack(): void;
  /** A right comeback: Poly parries and drives Minusbeard back – the blades now meet over board `at`. */
  push(at: number): Promise<void>;
  /** A wrong one: Minusbeard's blow gets through and Poly gives way to `at` (at the quay he stays where he is). */
  giveWay(at: number): Promise<void>;
  /** Poly's back is at the quay: Pi flutters in between the blades. */
  timeOut(): Promise<void>;
  /** The docked panel (the camera looks over it), or null. */
  dock(panel: HTMLElement | null): void;
}

export interface DuelOpts {
  rng: Rng;
  scene?: DuelScene;
  /** After the won duel, with the panel hidden: Minusbeard goes overboard. */
  after?: () => Promise<void>;
}

interface DuelState {
  /** Where the blades meet: Poly stands on board at − 1, Minusbeard on at + 1. */
  at: number;
  /** Index of the next exchange's kind in DUEL_KINDS. */
  k: number;
  /** Solutions shown for this kind; after the second one Minusbeard tries the next kind. */
  shown: number;
}

interface Faces {
  poly: string;
  foe: string;
}

/**
 * The final duel against Captain Minusbeard on the numbered plank: his attacks (boasts with a maths mistake) mix
 * chapters 1–3; the right comeback (a card or a number for the blank) drives him back one board, a wrong one makes
 * Poly give way. Four boards more forward than back, and Minusbeard runs out of plank. No game over: at the quay
 * Pi calls a time-out, and the duel goes on until it is won.
 */
export function runDuelPuzzle(ctx: PuzzleCtx, opts: DuelOpts): Promise<PuzzleResult> {
  const { rng, after } = opts;
  const scene = opts.scene ?? null;
  const m = new Mentors(ctx, 'minusbart');
  const duel: DuelState = { at: 0, k: 0, shown: 0 };
  const faces: Faces = { poly: ctx.ui.portraits.polyHat, foe: ctx.ui.portraits.minusbart };
  return runPanelPuzzle(ctx, {
    title: loc('Duell auf der Planke', 'Duel on the Plank'),
    width: 1000,
    className: 'fence-panel duel-panel',
    rounds: [{ make: (variant) => new DuelRound(m, rng, duel, scene, faces, !variant), after, untilSolved: true }],
  });
}

/** Cells of the track: the quay, the boards PLANK_MIN … PLANK_MAX and the sea beyond the plank's end. */
const CELLS = PLANK_MAX - PLANK_MIN + 3;

/** Left edge of board n's cell in the track (the quay is n = PLANK_MIN − 1, the sea PLANK_MAX + 1), centred. */
const cellLeft = (n: number): string => `${((n - PLANK_MIN + 1.5) / CELLS) * 100}%`;

/** The plank as a number line in the panel: both fencers and the crossed blades between them. */
class PlankTrack {
  readonly el = el('div', 'dp-track');
  private readonly cells: HTMLElement[] = [];
  private readonly poly: HTMLElement;
  private readonly blades = el('span', 'dp-mark dp-blades');
  private readonly foe: HTMLElement;

  constructor(faces: Faces) {
    const row = el('div', 'dp-cells');
    for (let n = PLANK_MIN - 1; n <= PLANK_MAX + 1; n++) {
      const c = el('span', 'dp-cell');
      if (n < PLANK_MIN) {
        c.classList.add('quay');
        setText(c, loc('Kai', 'Quay'));
      } else if (n > PLANK_MAX) {
        c.classList.add('sea');
        c.textContent = '≈';
      } else {
        c.classList.add(n < 0 ? 'neg' : n > 0 ? 'pos' : 'zero');
        c.textContent = fmt(n);
      }
      this.cells.push(c);
      row.append(c);
    }
    const face = (src: string, cls: string) => {
      const f = el('img', `dp-mark dp-face ${cls}`);
      f.src = src;
      f.alt = '';
      return f;
    };
    this.poly = face(faces.poly, 'dp-poly');
    this.foe = face(faces.foe, 'dp-foe');
    this.blades.innerHTML = ITEM_ICONS.sabre + ITEM_ICONS.sabre;
    this.el.append(row, this.poly, this.blades, this.foe);
  }

  set(at: number): void {
    this.poly.style.left = cellLeft(at - 1);
    this.blades.style.left = cellLeft(at);
    this.foe.style.left = cellLeft(at + 1);
    this.foe.classList.toggle('wet', at + 1 > PLANK_MAX);
    this.cells.forEach((c, i) => c.classList.toggle('fight', i + PLANK_MIN - 1 === at));
  }
}

/**
 * One stretch of the duel (a new variant after a shown solution goes on where the fencers stand): Minusbeard attacks
 * in his bubble, Poly answers with a comeback card or a number. The panel docks at the bottom of the screen, so the
 * plank stays in view; the track in the panel shows the boards as a number line.
 */
class DuelRound implements PanelTask {
  readonly task = loc(
    'Pariere mit der richtigen Antwort und treib Minusbart über die 4 hinaus ins Wasser!',
    'Parry with the right comeback and drive Minusbeard past the 4 into the water!',
  );
  readonly checkLabel = loc('Parieren!', 'Parry!');
  readonly hints: (() => HintContent)[] = [() => ({ text: this.ex.hint }), () => ({ text: this.ex.tip })];
  readonly hintSlot = el('div', 'fc-hint');
  private ex!: Exchange;
  private view: ComebackView | null = null;
  private readonly slot = el('div', 'fc-comeback');
  private readonly track: PlankTrack;
  private api: TaskApi | null = null;
  private layer: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private enabled = true;

  constructor(
    private readonly m: Mentors,
    private readonly rng: Rng,
    private readonly duel: DuelState,
    private readonly scene: DuelScene | null,
    faces: Faces,
    first: boolean,
  ) {
    if (first) Object.assign(duel, { at: 0, k: 0, shown: 0 });
    this.track = new PlankTrack(faces);
  }

  /** Comeback cards answer on a tap; a number for the blank needs the Parry button. */
  get hideCheck(): boolean {
    return this.ex.comeback.mode === 'cards';
  }

  mount(content: HTMLElement, api: TaskApi): void {
    this.api = api;
    this.layer = content.closest('.panel-layer');
    this.layer?.classList.add('docked');
    this.body = content.closest('.panel-body');
    this.m.hide();
    this.track.set(this.duel.at);
    const box = el('div', 'fc-bout');
    box.append(this.track.el, ...this.m.els, this.slot, this.hintSlot);
    content.append(box);
    this.next();
    this.scene?.dock(content.closest('.panel'));
  }

  /** Minusbeard's next attack. */
  private next(): void {
    this.ex = genExchange(this.rng, duelKind(DUEL_KINDS, this.duel.k));
    this.view = new ComebackView(this.ex, () => {
      if (this.api?.accepting) this.api.submit();
    });
    this.view.setEnabled(this.enabled);
    this.slot.replaceChildren(this.view.el);
    this.m.show('minusbart', this.ex.attack);
    this.scene?.attack();
    if (this.body) this.body.scrollTop = 0;
  }

  async evaluate(): Promise<EvalResult> {
    const v = this.view!.judge();
    if (v.kind === 'none') return { kind: 'incomplete', msg: v.msg };
    const d = this.duel;
    if (v.kind === 'wrong') {
      const from = d.at;
      d.at = Math.max(PLANK_MIN, d.at - 1);
      await this.scene?.giveWay(d.at);
      this.track.set(d.at);
      let head: Loc;
      if (d.at === from)
        head = loc('Touché! Doch hinter dir ist schon der Kai – weiter weichst du nicht zurück.', 'Touché! But the quay is right behind you – you won’t give way any further.');
      else if (d.at === PLANK_MIN) {
        await this.scene?.timeOut();
        head = loc(
          'Touché! Auszeit – Pi flattert dazwischen: „Hinter dir ist der Kai, Poly! Tief durchatmen – und dann zeig’s ihm!“',
          'Touché! Time out – Pi flutters in between: “The quay is right behind you, Poly! Take a deep breath – then show him!”',
        );
      } else head = loc(`Touché! Du musst zurückweichen – auf Brett ${fmt(d.at - 1)}.`, `Touché! You have to give way – back onto board ${fmt(d.at - 1)}.`);
      return { kind: 'wrong', msg: v.why ? joinLoc([head, v.why]) : head };
    }
    d.at++;
    d.k++;
    d.shown = 0;
    await this.scene?.push(d.at);
    this.track.set(d.at);
    if (d.at >= PLANK_MAX) {
      this.m.hide();
      return { kind: 'ok', msg: loc('Pariert! Minusbart steht am Ende der Planke – hinter ihm ist nur noch Wasser …', 'Parried! Minusbeard is at the end of the plank – behind him there’s nothing but water …') };
    }
    this.next();
    const msg =
      d.at + 1 === PLANK_MAX
        ? loc(`Pariert! Minusbart steht schon auf Brett ${PLANK_MAX}, dem letzten – noch eine Parade!`, `Parried! Minusbeard is already on board ${PLANK_MAX}, the last one – one more parry!`)
        : loc(`Pariert! Minusbart weicht zurück – auf Brett ${fmt(d.at + 1)}.`, `Parried! Minusbeard falls back – onto board ${fmt(d.at + 1)}.`);
    return { kind: 'progress', step: true, msg };
  }

  solve(): HintContent {
    this.view!.showRight();
    // after a second shown solution of the same kind, Minusbeard tries something else
    if (++this.duel.shown >= 2) {
      this.duel.k++;
      this.duel.shown = 0;
    }
    return { text: this.ex.explain };
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.view?.setEnabled(on);
  }

  key(e: KeyboardEvent): boolean {
    return this.view?.key(e) ?? false;
  }

  dispose(): void {
    this.layer?.classList.remove('docked');
    this.scene?.dock(null);
  }
}
