import { loc, type Loc } from '../loc';
import { state } from '../state';
import { audio, type Voice } from '../audio';
import { tr } from '../i18n';
import type { Game } from '../engine/game';
import type { UI } from '../ui/ui';
import { button, clear, el, setText, type Text } from '../ui/dom';
import { fmt, fmtSigned } from '../math/integers';

export interface PuzzleCtx {
  game: Game;
  ui: UI;
}

/** How a puzzle ended: all rounds solved, or the player left early (round = first unsolved round). */
export interface PuzzleResult {
  done: boolean;
  round: number;
}

/** The running puzzle receives "Ask Pi" (HUD button / H key) and can be aborted. */
export const activePuzzle: { askPi: (() => void) | null } = { askPi: null };

export type WrongResult<H> = { kind: 'hint'; text: H } | { kind: 'solution' };

/** A hint with an optional illustration (number line SVG). */
export interface HintContent {
  text: Text;
  svg?: string;
}

/**
 * Bookkeeping for one task – the hint ladder:
 * 1st wrong try → idea, 2nd → concrete hint, 3rd → worked solution.
 * Gold: 3 = first try without help, 2 = solved before the solution was shown, 1 = after the solution.
 */
export class TaskTracker<H = Loc> {
  /** Wrong tries in the current step. */
  wrongs = 0;
  hintsAsked = 0;
  /** Number of hints already revealed. */
  level = 0;
  solutionShown = false;
  /** Wrong tries in earlier steps of the task: they still count for gold, but no longer climb the ladder. */
  private earlier = 0;

  constructor(private hints: H[]) {}

  /** The task moves on to a step with its own hints (e.g. from working out to throwing): the ladder starts again. */
  nextStep(): void {
    this.earlier += this.wrongs;
    this.wrongs = 0;
    this.level = 0;
  }

  wrong(): WrongResult<H> {
    this.wrongs++;
    if (this.wrongs >= 3) return { kind: 'solution' };
    this.level = Math.max(this.level, Math.min(this.wrongs, this.hints.length));
    return { kind: 'hint', text: this.hints[this.level - 1] };
  }

  /** "Ask Pi": the next hint, or null when all hints are out (then the solution can be offered). */
  ask(): H | null {
    if (this.level >= this.hints.length) return null;
    this.level++;
    this.hintsAsked++;
    return this.hints[this.level - 1];
  }

  get lastHint(): H | null {
    return this.level ? this.hints[this.level - 1] : null;
  }

  /** Books gold and statistics; returns the gold earned. */
  solved(): number {
    const attempts = this.earlier + this.wrongs + 1;
    const gold = this.solutionShown ? 1 : attempts === 1 && this.hintsAsked === 0 ? 3 : 2;
    state.recordTask({ attempts, hints: this.hintsAsked, solutionShown: this.solutionShown });
    state.addGold(gold);
    return gold;
  }
}

export function goldToast(ui: UI, gold: number): void {
  audio.coin();
  ui.hud.toast(loc(`+${gold} Dublonen`, `+${gold} doubloons`), 'gold');
}

export const PRAISE: Loc[] = [
  loc('Richtig!', 'Correct!'),
  loc('Klasse!', 'Great!'),
  loc('Arrr, genau so!', 'Arrr, exactly!'),
  loc('Super gemacht!', 'Well done!'),
  loc('Volltreffer!', 'Spot on!'),
];

export const NEW_VARIANT = loc(
  'Jetzt du: eine neue Aufgabe derselben Art!',
  'Your turn: a new task of the same kind!',
);

export const OFFER_SOLUTION = loc(
  'Mehr Tipps habe ich nicht. Soll ich dir die Lösung zeigen?',
  'I have no more hints. Shall I show you the solution?',
);

export const SHOW_SOLUTION = loc('Lösung zeigen', 'Show solution');
export const CONTINUE = loc('Weiter', 'Continue');

/** On small screens the panel body scrolls: bring an element into view (its top wins if it is too tall). */
export function revealInPanel(e: HTMLElement): void {
  const box = e.closest<HTMLElement>('.panel-body');
  if (!box || e.classList.contains('hidden') || box.scrollHeight <= box.clientHeight) return;
  const b = box.getBoundingClientRect();
  const r = e.getBoundingClientRect();
  // the panel may still be scaling in (panel-in): measure in its unscaled pixels
  const k = b.height / box.offsetHeight || 1;
  const top = (r.top - b.top) / k;
  const bottom = (r.bottom - b.top) / k;
  const pad = 10;
  let d = Math.max(0, bottom + pad - box.clientHeight);
  if (top - d - pad < 0) d = top - pad;
  if (Math.abs(d) > 1) box.scrollBy({ top: d, behavior: 'smooth' });
}

/** Speech bubble from Pi (or another mentor) inside puzzle panels and the task card. */
export class PiHint {
  readonly el = el('div', 'pi-hint hidden');
  private img = el('img');
  private text = el('div', 'txt');
  private extra = el('div', 'extra');
  private acts = el('div', 'acts');

  constructor(
    portrait: string,
    private speaker: Voice = 'pi',
    name = 'Pi',
  ) {
    this.img.src = portrait;
    this.img.alt = name;
    if (speaker !== 'pi') this.el.classList.add(speaker);
    const body = el('div', 'bubble');
    body.append(this.text, this.extra, this.acts);
    this.el.append(this.img, body);
  }

  /** Shows a line with a "Continue" button; resolves when the player continues (click, Space, Enter or E). */
  say(ctx: PuzzleCtx, text: Text, svg?: string): Promise<void> {
    this.show(text, { svg });
    const b = button(CONTINUE, () => {}, 'btn small primary');
    this.acts.append(b);
    return waitContinue(ctx, b).then(() => b.remove());
  }

  show(text: Text, opts: { action?: { label: Loc; onClick: () => void }; svg?: string; voice?: boolean } = {}): void {
    const { action, svg, voice = true } = opts;
    setText(this.text, text, true);
    this.extra.innerHTML = svg ?? '';
    clear(this.acts);
    if (action) this.acts.append(button(action.label, action.onClick, 'btn small'));
    this.el.classList.remove('hidden');
    this.el.classList.remove('pop');
    void this.el.offsetWidth;
    this.el.classList.add('pop');
    if (voice) audio.voice(this.speaker);
    // after say() has added its button
    requestAnimationFrame(() => revealInPanel(this.el));
  }

  showContent(h: HintContent): void {
    this.show(h.text, { svg: h.svg });
  }

  hide(): void {
    this.el.classList.add('hidden');
  }
}

export interface NumberLineMark {
  v: number;
  color?: string;
  label?: string;
}

/** Small SVG number line for hints and worked solutions. */
export function numberLineSvg(
  min: number,
  max: number,
  marks: NumberLineMark[],
  arcs: { from: number; to: number }[] = [],
): string {
  const unit = 36;
  const pad = 28;
  const w = (max - min) * unit + pad * 2;
  const h = arcs.length ? 132 : 92;
  const lineY = h - 40;
  const X = (v: number) => pad + (v - min) * unit;
  let s = `<svg class="number-line" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" font-family="Nunito, sans-serif">`;
  s += `<line x1="${pad - 14}" y1="${lineY}" x2="${w - pad + 16}" y2="${lineY}" stroke="#2b1d10" stroke-width="3"/>`;
  s += `<path d="M ${w - pad + 22} ${lineY} l -12 -7 l 0 14 z" fill="#2b1d10"/>`;
  const dense = max - min > 14;
  const marked = new Set(marks.map((m) => m.v));
  for (const a of arcs) marked.add(a.from).add(a.to);
  const fs = dense ? 24 : 17;
  for (let v = min; v <= max; v++) {
    const x = X(v);
    const big = v % 5 === 0;
    s += `<line x1="${x}" y1="${lineY - (big ? 10 : 6)}" x2="${x}" y2="${lineY + (big ? 10 : 6)}" stroke="#2b1d10" stroke-width="${big ? 3 : 2}"/>`;
    if (dense && !big && !marked.has(v)) continue;
    const color = v < 0 ? '#b3261e' : v > 0 ? '#1d4fa3' : '#2b1d10';
    s += `<text x="${x}" y="${lineY + 32}" text-anchor="middle" font-size="${fs + (big || marked.has(v) ? 2 : 0)}" font-weight="${big || marked.has(v) ? 900 : 700}" fill="${color}">${fmt(v)}</text>`;
  }
  for (const a of arcs) {
    if (a.from === a.to) continue;
    const x1 = X(a.from);
    const x2 = X(a.to);
    const peak = lineY - 26 - Math.min(60, Math.abs(a.to - a.from) * 6);
    const color = a.to > a.from ? '#2f7cf6' : '#e2492f';
    const dir = Math.sign(x2 - x1);
    s += `<path d="M ${x1} ${lineY - 8} Q ${(x1 + x2) / 2} ${peak} ${x2} ${lineY - 8}" fill="none" stroke="${color}" stroke-width="3.5"/>`;
    s += `<path d="M ${x2} ${lineY - 8} l ${-dir * 11} -9 l ${dir * 2} 12 z" fill="${color}"/>`;
    s += `<text x="${(x1 + x2) / 2}" y="${(lineY - 8 + peak) / 2 - 2}" text-anchor="middle" font-size="18" font-weight="900" fill="${color}" stroke="#fff8e6" stroke-width="4" paint-order="stroke">${fmtSigned(a.to - a.from)}</text>`;
  }
  for (const m of marks) {
    const x = X(m.v);
    const color = m.color ?? '#e0a020';
    s += `<circle cx="${x}" cy="${lineY}" r="9" fill="${color}" stroke="#2b1d10" stroke-width="2"/>`;
    if (m.label) s += `<text x="${x}" y="${lineY - 16}" text-anchor="middle" font-size="16" font-weight="900" fill="#2b1d10">${m.label}</text>`;
  }
  return s + '</svg>';
}

/** Small "x" button for leaving a puzzle early. */
export function leaveButton(onClick: () => void): HTMLButtonElement {
  const b = button(null, onClick, 'btn icon-btn small leave-btn');
  b.innerHTML = '✕';
  b.title = tr(loc('Verlassen', 'Leave'));
  b.setAttribute('aria-label', b.title);
  return b;
}

/** Resolves on the next click of the given button or a Space/Enter/E key press. */
export function waitContinue(ctx: PuzzleCtx, btn: HTMLButtonElement): Promise<void> {
  return new Promise((resolve) => {
    btn.classList.remove('hidden');
    btn.disabled = false;
    let off = () => {};
    const done = () => {
      off();
      btn.removeEventListener('click', done);
      btn.classList.add('hidden');
      resolve();
    };
    btn.addEventListener('click', done);
    off = ctx.game.input.pushKeys((e) => {
      if (['Space', 'Enter', 'NumpadEnter', 'KeyE'].includes(e.code)) {
        audio.click();
        done();
        return true;
      }
      return false;
    });
    btn.focus({ preventScroll: true });
  });
}
