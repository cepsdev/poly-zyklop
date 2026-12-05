import { loc } from '../loc';
import type { Exchange } from '../math/duel';
import { MINUS, fmt } from '../math/integers';
import { button, el, numHtml, setText } from '../ui/dom';
import { NumEntry } from './numEntry';

/** Restarts a one-shot CSS animation class. */
function flash(e: HTMLElement, cls: string): void {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}

export type Verdict =
  | { kind: 'none'; msg: ReturnType<typeof loc> }
  | { kind: 'right' }
  /** `why`: what went wrong with a typed number, if a typical mistake is recognised. */
  | { kind: 'wrong'; why: ReturnType<typeof loc> | null };

/**
 * Poly's comeback to a duel attack: one of the cards (a tap answers at once) or the number for the blank
 * in the sentence, typed with the keypad. The attack itself is spoken in the foe's bubble.
 */
export class ComebackView {
  readonly el: HTMLElement;
  readonly num: NumEntry | null = null;
  private readonly cards: HTMLButtonElement[] = [];
  /** Cards already tried (wrong). */
  private readonly struck = new Set<number>();
  private picked = -1;
  private readonly blank: HTMLElement | null = null;
  private enabled = true;
  private mark: 'right' | 'wrong' | null = null;

  constructor(
    readonly ex: Exchange,
    private readonly onAnswer: () => void,
  ) {
    const c = ex.comeback;
    if (c.mode === 'cards') {
      this.el = el('div', 'cb-cards');
      c.options.forEach((o, i) => {
        const b = button(null, () => this.pick(i), 'btn cb-card');
        setText(b, o, true);
        this.cards.push(b);
        this.el.append(b);
      });
    } else {
      this.el = el('div', 'cb-blank');
      // the bouts are fought with the panel docked under the fencers: a low keypad
      this.num = new NumEntry(
        1,
        () => {
          this.mark = null;
          this.render();
        },
        2,
        true,
      );
      this.num.select(0);
      const line = el('div', 'cb-line');
      this.blank = el('span', 'cb-field');
      line.append(el('span', '', c.pre, true), this.blank, el('span', '', c.post, true));
      this.el.append(line, this.num.pad);
    }
    this.render();
  }

  private pick(i: number): void {
    if (!this.enabled || this.struck.has(i)) return;
    this.picked = i;
    this.mark = null;
    this.render();
    this.onAnswer();
  }

  /** Checks the answer and marks it. */
  judge(): Verdict {
    const c = this.ex.comeback;
    if (c.mode === 'cards') {
      if (this.picked < 0) return { kind: 'none', msg: loc('Wähle deine Antwort!', 'Choose your comeback!') };
      if (this.picked === c.right) {
        this.mark = 'right';
        this.render();
        flash(this.cards[this.picked], 'pop');
        return { kind: 'right' };
      }
      this.struck.add(this.picked);
      const b = this.cards[this.picked];
      this.picked = -1;
      this.mark = null;
      this.render();
      flash(b, 'shake');
      return { kind: 'wrong', why: null };
    }
    const v = this.num!.value(0);
    if (v === null) return { kind: 'none', msg: loc('Tippe die Zahl in die Lücke.', 'Type the number into the blank.') };
    this.mark = v === c.answer ? 'right' : 'wrong';
    if (this.mark === 'wrong') this.num!.select(0);
    this.render();
    flash(this.blank!, this.mark === 'right' ? 'pop' : 'shake');
    if (this.mark === 'right') return { kind: 'right' };
    return { kind: 'wrong', why: this.ex.mistake?.(v) ?? null };
  }

  /** Puts the right comeback in (the solution). */
  showRight(): void {
    const c = this.ex.comeback;
    if (c.mode === 'cards') this.picked = c.right;
    else {
      this.num!.set(0, c.answer);
      this.num!.sel = -1;
    }
    this.mark = 'right';
    this.render();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.num?.setEnabled(on);
    this.render();
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    if (this.num) {
      if (this.mark === 'right') return false;
      if (this.num.sel < 0) this.num.select(0);
      return this.num.key(e);
    }
    // 1, 2, 3 pick a card
    const d = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (d) {
      const i = Number(d[1]) - 1;
      if (i < this.cards.length) {
        this.pick(i);
        return true;
      }
    }
    return false;
  }

  private render(): void {
    const c = this.ex.comeback;
    if (c.mode === 'cards') {
      this.cards.forEach((b, i) => {
        const on = i === this.picked;
        b.classList.toggle('sel', on && this.mark === null);
        b.classList.toggle('right', on && this.mark === 'right');
        b.classList.toggle('wrong', this.struck.has(i));
        b.disabled = !this.enabled || this.struck.has(i) || this.mark === 'right';
      });
      return;
    }
    const num = this.num!;
    const v = num.value(0);
    const s = num.entry[0];
    this.blank!.innerHTML = v !== null ? numHtml(v, fmt(v)) : s === MINUS ? '<span class="num neg">−</span>' : '<span class="cb-q">?</span>';
    this.blank!.classList.toggle('sel', this.enabled && this.mark !== 'right' && num.sel === 0);
    this.blank!.classList.toggle('right', this.mark === 'right');
    this.blank!.classList.toggle('wrong', this.mark === 'wrong');
  }
}
