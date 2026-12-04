import { audio } from '../audio';
import { MINUS } from '../math/integers';
import { button, el } from '../ui/dom';

/** "−12" → −12; "" and a lone "−" are not numbers yet. */
export const parseEntry = (s: string): number | null => (/^−?\d+$/.test(s) ? (s.startsWith(MINUS) ? -Number(s.slice(1)) : Number(s)) : null);
export const fmtEntry = (v: number): string => (v < 0 ? MINUS + -v : String(v));

/**
 * Typing integers into a row of fields (bricks, table cells) with the on-screen keypad or the keyboard.
 * The first digit after selecting a field replaces its content; ± toggles the sign.
 */
export class NumEntry {
  readonly entry: string[];
  /** Selected field (−1: none). */
  sel = -1;
  /** 3 × 4 keypad: digits, ± and backspace. */
  readonly pad = el('div', 'keypad');
  private readonly keys: HTMLButtonElement[] = [];
  private enabled = true;
  /** The next digit replaces the content (a field was just selected). */
  private fresh = true;
  /** ± was pressed on a fresh field: the next digit keeps the sign. */
  private keepSign = false;

  constructor(
    n: number,
    private readonly onEdit: (k: number) => void,
    private readonly maxDigits = 2,
  ) {
    this.entry = Array.from({ length: n }, () => '');
    const keys: [string, () => void, string][] = [
      ...[7, 8, 9, 4, 5, 6, 1, 2, 3].map((d): [string, () => void, string] => [String(d), () => this.digit(d), '']),
      ['±', () => this.sign(), ' sign'],
      ['0', () => this.digit(0), ''],
      ['⌫', () => this.back(), ' back'],
    ];
    for (const [label, fn, cls] of keys) {
      const b = button(label, fn, 'btn key' + cls);
      this.keys.push(b);
      this.pad.append(b);
    }
  }

  value(k: number): number | null {
    return parseEntry(this.entry[k]);
  }

  /** Puts a number into a field (a demo or the solution). */
  set(k: number, v: number): void {
    this.entry[k] = fmtEntry(v);
  }

  select(k: number): void {
    this.sel = k;
    this.fresh = true;
    this.keepSign = false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.keys.forEach((b) => (b.disabled = !on));
  }

  digit(d: number): void {
    const k = this.sel;
    if (!this.enabled || k < 0) return;
    const s = this.entry[k];
    if (this.fresh) this.entry[k] = (this.keepSign && s.startsWith(MINUS) ? MINUS : '') + d;
    else if (s.replace(MINUS, '').length < this.maxDigits) this.entry[k] = (s + d).replace(/^(−?)0(\d)/, '$1$2');
    else return;
    this.fresh = false;
    this.keepSign = false;
    this.onEdit(k);
  }

  /** ± toggles the sign. The minus key on a freshly selected field starts a new negative number instead. */
  sign(typed = false): void {
    const k = this.sel;
    if (!this.enabled || k < 0) return;
    const s = this.entry[k];
    if (typed && this.fresh) this.entry[k] = MINUS;
    else this.entry[k] = s.startsWith(MINUS) ? s.slice(1) : MINUS + s;
    if (this.fresh) this.keepSign = true;
    this.onEdit(k);
  }

  back(): void {
    const k = this.sel;
    if (!this.enabled || k < 0) return;
    this.entry[k] = this.entry[k].slice(0, -1);
    this.fresh = false;
    this.keepSign = false;
    this.onEdit(k);
  }

  /** Digits, minus and backspace from the keyboard; true if the key was used. */
  key(e: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    const d = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
    if (d && !e.shiftKey) {
      audio.click();
      this.digit(Number(d[1]));
      return true;
    }
    switch (e.code) {
      case 'Minus':
      case 'NumpadSubtract':
      case 'Slash':
        audio.click();
        this.sign(true);
        return true;
      case 'Backspace':
      case 'Delete':
        audio.click();
        this.back();
        return true;
    }
    if (e.key === '-') {
      audio.click();
      this.sign(true);
      return true;
    }
    return false;
  }
}
