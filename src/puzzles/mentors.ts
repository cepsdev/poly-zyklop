import { el, type Text } from '../ui/dom';
import { PiHint, type PuzzleCtx } from './common';

/** The island's mentor who talks next to Pi. */
export type Npc = 'egon' | 'oktavia' | 'minusbart' | 'ip' | 'penny' | 'espadon';
export type Who = Npc | 'pi';

const NAMES: Record<Npc, string> = { egon: 'Egon', oktavia: 'Madame Oktavia', minusbart: 'Minusbart', ip: 'Ip', penny: 'Penny', espadon: 'Maestro Espadon' };

/** The mentor (Egon, Madame Oktavia) and Pi talk during demos; the panel's own Pi bubble gives the hints. */
export class Mentors {
  readonly npc: PiHint;
  readonly pi: PiHint;
  /** Further characters who chime in (Minusbart at Penny's dartboard). */
  private readonly others = new Map<Npc, PiHint>();

  constructor(
    private ctx: PuzzleCtx,
    npc: Npc = 'egon',
    ...others: Npc[]
  ) {
    this.npc = new PiHint(ctx.ui.portraits[npc], npc, NAMES[npc]);
    this.pi = new PiHint(ctx.ui.portraits.pi);
    for (const o of others) this.others.set(o, new PiHint(ctx.ui.portraits[o], o, NAMES[o]));
  }

  /** All speech bubbles, in the order they go into a layout. */
  get els(): HTMLElement[] {
    return [this.npc.el, ...[...this.others.values()].map((h) => h.el), this.pi.el];
  }

  /** The speaker's bubble; the others fall silent. */
  private speak(who: Who): PiHint {
    const b = who === 'pi' ? this.pi : (this.others.get(who) ?? this.npc);
    for (const h of [this.npc, this.pi, ...this.others.values()]) if (h !== b) h.hide();
    return b;
  }

  /** A line with a "Continue" button. */
  say(who: Who, text: Text): Promise<void> {
    return this.speak(who).say(this.ctx, text);
  }

  /** A line that stays while the player works. */
  show(who: Who, text: Text): void {
    this.speak(who).show(text);
  }

  hide(): void {
    for (const h of [this.npc, this.pi, ...this.others.values()]) h.hide();
  }
}

/** Picture on the left; on the right the cards, the mentors and the slot for Pi's hints (returned). */
export function diveLayout(content: HTMLElement, main: Element, mentors: Mentors, ...cards: HTMLElement[]): HTMLElement {
  mentors.hide();
  const wrap = el('div', 'dive');
  const side = el('div', 'dive-side');
  const slot = el('div', 'dive-hint');
  side.append(...cards, ...mentors.els, slot);
  wrap.append(main, side);
  content.append(wrap);
  return slot;
}

/** Shrinks a one-line equation card until it fits; if even that is not enough it wraps after an operator. */
export function fitLine(e: HTMLElement, min = 18): void {
  e.style.fontSize = '';
  e.style.whiteSpace = '';
  if (!e.isConnected) return;
  let fs = parseFloat(getComputedStyle(e).fontSize);
  while (e.scrollWidth > e.clientWidth && fs > min) {
    fs -= 2;
    e.style.fontSize = `${fs}px`;
  }
  if (e.scrollWidth > e.clientWidth) e.style.whiteSpace = 'normal';
}
