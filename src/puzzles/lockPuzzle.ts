import { loc, type Loc } from '../loc';
import { audio } from '../audio';
import { onLangChange, tr } from '../i18n';
import type { Rng } from '../math/rng';
import { WHEEL_MAX, WHEEL_MIN, genLock, wrapWheel, type LockWheel } from '../math/lock';
import { button, el, nbspMath, numHtml } from '../ui/dom';
import type { HintContent, PuzzleCtx, PuzzleResult } from './common';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask } from './panelPuzzle';

export interface LockOpts {
  rng: Rng;
  startRound?: number;
  onProgress?: (nextRound: number) => void;
}

/** Captain Minusbeard's chest: two locks with three number wheels each. */
export function runLockPuzzle(ctx: PuzzleCtx, opts: LockOpts): Promise<PuzzleResult> {
  const rounds: PanelRound[] = [0, 1].map((stage) => ({ make: () => new LockTask(genLock(opts.rng, stage), stage) }));
  return runPanelPuzzle(ctx, {
    title: loc('Käpt’n Minusbarts Truhe', 'Captain Minusbeard’s Chest'),
    width: 760,
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
  });
}

class LockTask implements PanelTask {
  readonly task: Loc;
  readonly checkLabel = loc('Öffnen', 'Open');
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.wheelHints()];
  private values: number[];
  private wheelEls: HTMLElement[] = [];
  private drums: HTMLElement[] = [];
  private terms: HTMLElement[] = [];
  private offLang = () => {};
  private arrowBtns: HTMLButtonElement[] = [];
  private marks: ('wrong' | 'right' | null)[];
  private focus = 0;
  private kbd = false;
  private negPending = false;
  private enabled = true;

  constructor(
    private wheels: LockWheel[],
    stage: number,
  ) {
    this.values = wheels.map(() => 0);
    this.marks = wheels.map(() => null);
    this.task =
      stage === 0
        ? loc(
            'Das äußere Schloss hat drei Zahlenräder. Stell an jedem Rad das *Ergebnis* ein – dann „Öffnen“!',
            'The outer lock has three number wheels. Set each wheel to the *result* – then “Open”!',
          )
        : loc(
            'Dahinter wartet das innere Schloss. Wieder gilt: an jedem Rad das *Ergebnis* einstellen.',
            'Behind it waits the inner lock. Again: set each wheel to the *result*.',
          );
  }

  mount(content: HTMLElement): void {
    const lock = el('div', 'lock');
    this.wheels.forEach((_, i) => {
      const wheel = el('div', 'wheel');
      const term = el('div', 'term');
      this.terms.push(term);
      const drum = el('div', 'drum');
      const arrows = el('div', 'arrows');
      const up = button('▲', () => this.change(i, 1), 'btn small');
      const down = button('▼', () => this.change(i, -1), 'btn small');
      up.setAttribute('aria-label', '+1');
      down.setAttribute('aria-label', '−1');
      arrows.append(up, down);
      this.arrowBtns.push(up, down);
      wheel.append(el('div', 'no', String(i + 1)), term, drum, arrows);
      wheel.addEventListener('pointerdown', () => {
        this.focus = i;
        this.kbd = false;
        this.render();
      });
      drum.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (this.enabled) this.change(i, e.deltaY < 0 ? 1 : -1);
      }, { passive: false });
      this.wheelEls.push(wheel);
      this.drums.push(drum);
      lock.append(wheel);
    });
    content.append(lock);
    this.renderTerms();
    this.offLang = onLangChange(() => this.renderTerms());
    this.render();
  }

  private renderTerms(): void {
    this.wheels.forEach((w, i) => {
      const t = tr(w.label);
      this.terms[i].innerHTML = `<span>${colorTerm(nbspMath(`${t.charAt(0).toUpperCase()}${t.slice(1)} = ?`))}</span>`;
    });
  }

  dispose(): void {
    this.offLang();
  }

  private render(): void {
    this.wheels.forEach((_, i) => {
      const v = this.values[i];
      this.drums[i].innerHTML =
        `<span class="next">${numHtml(wrapWheel(v + 1))}</span>` +
        `<span class="cur">${this.negPending && i === this.focus && v === 0 ? '<span class="num neg">−</span>' : numHtml(v)}</span>` +
        `<span class="prev">${numHtml(wrapWheel(v - 1))}</span>`;
      const w = this.wheelEls[i];
      w.className = 'wheel' + (this.marks[i] ? ' ' + this.marks[i] : '') + (this.kbd && i === this.focus ? ' focus' : '');
    });
  }

  private change(i: number, d: number): void {
    if (!this.enabled) return;
    this.focus = i;
    this.negPending = false;
    this.values[i] = wrapWheel(this.values[i] + d);
    this.marks[i] = null;
    audio.creak();
    this.render();
  }

  private setValue(i: number, v: number): void {
    this.values[i] = Math.max(WHEEL_MIN, Math.min(WHEEL_MAX, v));
    this.marks[i] = null;
    audio.click();
    this.render();
  }

  key(e: KeyboardEvent): boolean {
    const n = this.wheels.length;
    const show = () => {
      this.kbd = true;
      this.render();
    };
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        this.negPending = false;
        if (this.kbd) this.focus = (this.focus + n - 1) % n;
        show();
        return true;
      case 'ArrowRight':
      case 'KeyD':
      case 'Tab':
        this.negPending = false;
        if (this.kbd) this.focus = (this.focus + 1) % n;
        show();
        return true;
      case 'ArrowUp':
      case 'KeyW':
        this.kbd = true;
        this.change(this.focus, 1);
        return true;
      case 'ArrowDown':
      case 'KeyS':
        this.kbd = true;
        this.change(this.focus, -1);
        return true;
      case 'Minus':
      case 'NumpadSubtract':
      case 'Slash': {
        this.kbd = true;
        const v = this.values[this.focus];
        if (v !== 0) this.setValue(this.focus, -v);
        else {
          this.negPending = !this.negPending;
          this.render();
        }
        return true;
      }
    }
    if (e.key === '-') {
      this.kbd = true;
      const v = this.values[this.focus];
      if (v !== 0) this.setValue(this.focus, -v);
      return true;
    }
    const d = /^(Digit|Numpad)([0-9])$/.exec(e.code);
    if (d) {
      this.kbd = true;
      const digit = Number(d[2]);
      const neg = this.negPending || this.values[this.focus] < 0;
      this.negPending = false;
      this.setValue(this.focus, neg ? -digit : digit);
      return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.arrowBtns.forEach((b) => (b.disabled = !on));
  }

  private wrongIdx(): number[] {
    return this.wheels.map((w, i) => (this.values[i] === w.answer ? -1 : i)).filter((i) => i >= 0);
  }

  evaluate(): EvalResult {
    this.negPending = false;
    const wrong = this.wrongIdx();
    if (!wrong.length) {
      this.marks = this.marks.map(() => 'right');
      this.render();
      audio.creak();
      return { kind: 'ok', msg: loc('*Klick!* Das Schloss springt auf.', '*Click!* The lock springs open.') };
    }
    this.render();
    return { kind: 'wrong', msg: loc('*Klonk.* Das Schloss klemmt noch.', '*Clunk.* The lock is still stuck.') };
  }

  private idea(): HintContent {
    return {
      text: loc(
        'Denk an Opa Tortugas Steg: *Plus* heißt nach rechts gehen, *Minus* heißt nach links gehen – auch über die Null hinaus. Die Gegenzahl liegt genauso weit von der Null weg, nur auf der anderen Seite.',
        'Think of Grandpa Tortuga’s pier: *plus* means walking right, *minus* means walking left – even past zero. The opposite number is just as far from zero, only on the other side.',
      ),
    };
  }

  private wheelHints(): HintContent {
    const wrong = this.wrongIdx();
    if (!wrong.length) return { text: loc('Alle Räder stimmen – probier das Schloss!', 'All wheels are right – try the lock!') };
    this.marks = this.wheels.map((_, i) => (wrong.includes(i) ? 'wrong' : null));
    this.render();
    const nums = ['①', '②', '③'];
    const lines = wrong.map((i) => ({ de: `${nums[i]} ${this.wheels[i].hint.de}`, en: `${nums[i]} ${this.wheels[i].hint.en}` }));
    return {
      text: loc(
        `Die rot markierten Räder stimmen noch nicht.\n${lines.map((l) => l.de).join('\n')}`,
        `The wheels marked red are not right yet.\n${lines.map((l) => l.en).join('\n')}`,
      ),
    };
  }

  solve(): HintContent {
    this.values = this.wheels.map((w) => w.answer);
    this.marks = this.marks.map(() => 'right');
    this.negPending = false;
    this.render();
    const nums = ['①', '②', '③'];
    return {
      text: loc(
        '\n' + this.wheels.map((w, i) => `${nums[i]} ${w.explain.de}`).join('\n'),
        '\n' + this.wheels.map((w, i) => `${nums[i]} ${w.explain.en}`).join('\n'),
      ),
    };
  }
}

/** Colours the numbers of a term like "−3 + 5" (negative red, positive blue). */
function colorTerm(t: string): string {
  return t
    .split(/(\(?−?\d+\)?|\|−?\d+\|)/)
    .map((part) => {
      const m = /^(\(?|\|?)(−?)(\d+)(\)?|\|?)$/.exec(part);
      if (!m) return part.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const n = (m[2] ? -1 : 1) * Number(m[3]);
      return `${m[1]}${numHtml(n)}${m[4]}`;
    })
    .join('');
}
