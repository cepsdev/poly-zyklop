import { onLangChange, tr } from '../i18n';
import type { Loc } from '../loc';
import { audio, type Voice } from '../audio';
import type { Input } from '../engine/input';
import { button, clear, el, escapeHtml, nbspMath, setText } from './dom';
import { IS_TOUCH } from '../engine/game';

export type Speaker = 'poly' | 'pi' | 'tortuga' | 'egon' | 'oktavia' | 'minusbart' | 'ip' | 'penny' | 'espadon' | 'narrator' | 'note';

const SPEAKERS: Record<Speaker, { name: Loc | null; color: string; voice: Voice | null }> = {
  poly: { name: { de: 'Poly', en: 'Poly' }, color: '#3f8a4f', voice: 'poly' },
  pi: { name: { de: 'Pi', en: 'Pi' }, color: '#c0392b', voice: 'pi' },
  tortuga: { name: { de: 'Opa Tortuga', en: 'Grandpa Tortuga' }, color: '#5f7f33', voice: 'tortuga' },
  egon: { name: { de: 'Egon', en: 'Egon' }, color: '#b8582c', voice: 'egon' },
  oktavia: { name: { de: 'Madame Oktavia', en: 'Madame Oktavia' }, color: '#7d3c98', voice: 'oktavia' },
  minusbart: { name: { de: 'Käpt’n Minusbart', en: 'Captain Minusbeard' }, color: '#a3262a', voice: 'minusbart' },
  ip: { name: { de: 'Ip', en: 'Ip' }, color: '#2f6fd6', voice: 'ip' },
  penny: { name: { de: 'Penny Pelikan', en: 'Penny Pelican' }, color: '#1d7f7a', voice: 'penny' },
  espadon: { name: { de: 'Maestro Espadon', en: 'Maestro Espadon' }, color: '#22385e', voice: 'espadon' },
  narrator: { name: null, color: '#333', voice: 'narrator' },
  note: { name: null, color: '#333', voice: null },
};

interface Seg {
  text: string[];
  bold: boolean;
}

function parse(s: string): Seg[] {
  const segs: Seg[] = [];
  let cur: string[] = [];
  let bold = false;
  for (const ch of s) {
    if (ch === '*') {
      if (cur.length) segs.push({ text: cur, bold });
      cur = [];
      bold = !bold;
    } else cur.push(ch);
  }
  if (cur.length) segs.push({ text: cur, bold });
  return segs;
}

/** HTML with the first n characters visible (layout stays stable while typing). */
function partial(segs: Seg[], n: number): string {
  let left = n;
  let html = '';
  for (const s of segs) {
    const k = Math.max(0, Math.min(left, s.text.length));
    left -= s.text.length;
    const wrap = (chars: string[], hidden: boolean) => {
      if (!chars.length) return '';
      let h = escapeHtml(chars.join(''));
      if (s.bold) h = `<b>${h}</b>`;
      return hidden ? `<span class="tw-hidden">${h}</span>` : h;
    };
    html += wrap(s.text.slice(0, k), false) + wrap(s.text.slice(k), true);
  }
  return html;
}

export interface SayOpts {
  choices?: Loc[];
  /** Signature line for notes. */
  sig?: string;
}

export class Dialog {
  readonly layer = el('div', 'dialog-layer hidden');
  private box = el('div', 'dialog');
  private portrait = el('div', 'portrait');
  private portraitImg = el('img');
  private nameEl = el('div', 'name');
  private textEl = el('div', 'text');
  private more = el('div', 'more', '▼');
  private choicesEl = el('div', 'choices');
  private note = el('div', 'note');
  private closeTimer = 0;
  private finish: (() => void) | null = null;
  portraits: Record<string, string> = {};
  polyHat = false;
  onSpeak: (speaker: Speaker, talking: boolean) => void = () => {};
  /** Characters per second. */
  speed = 52;

  constructor(
    parent: HTMLElement,
    private input: Input,
  ) {
    this.portrait.append(this.portraitImg);
    this.box.append(this.portrait, this.nameEl, this.textEl, this.choicesEl, this.more);
    this.layer.append(this.box, this.note);
    parent.append(this.layer);
  }

  get open(): boolean {
    return !this.layer.classList.contains('hidden');
  }

  close(): void {
    clearTimeout(this.closeTimer);
    this.layer.classList.add('hidden');
  }

  /** Ends the current line at once, as if clicked away (someone gets interrupted mid-sentence). */
  interrupt(): void {
    this.finish?.();
  }

  say(speaker: Speaker, text: Loc, opts: SayOpts = {}): Promise<number> {
    clearTimeout(this.closeTimer);
    const def = SPEAKERS[speaker];
    const isNote = speaker === 'note';
    this.layer.classList.remove('hidden');
    this.box.classList.toggle('hidden', isNote);
    this.note.classList.toggle('hidden', !isNote);
    const choices = opts.choices ?? [];

    let segs: Seg[] = [];
    let total = 0;
    let shown = 0;
    let typing = true;
    let lastBlip = -9;
    let raf = 0;
    let last = performance.now();
    const target = isNote ? this.note : this.textEl;

    const layout = () => {
      segs = parse(nbspMath(tr(text)));
      total = segs.reduce((s, g) => s + g.text.length, 0);
    };
    layout();

    if (isNote) {
      clear(this.note);
      this.note.append(el('div', 'note-text'));
    } else {
      this.box.classList.toggle('narrator', speaker === 'narrator');
      const pic = speaker === 'poly' && this.polyHat ? this.portraits.polyHat : this.portraits[speaker];
      const hasPortrait = !!pic && speaker !== 'narrator';
      this.box.classList.toggle('no-portrait', !hasPortrait);
      this.portrait.classList.toggle('hidden', !hasPortrait);
      if (hasPortrait) this.portraitImg.src = pic;
      this.nameEl.classList.toggle('hidden', !def.name);
      if (def.name) setText(this.nameEl, def.name);
      this.box.style.setProperty('--speaker', def.color);
      clear(this.choicesEl);
    }
    this.more.classList.add('hidden');

    const draw = () => {
      if (isNote) {
        const t = this.note.firstElementChild as HTMLElement;
        t.innerHTML = partial(segs, Math.floor(shown));
      } else target.innerHTML = partial(segs, Math.floor(shown));
    };

    return new Promise<number>((resolve) => {
      const finishTyping = () => {
        typing = false;
        shown = total;
        cancelAnimationFrame(raf);
        draw();
        if (def.voice) this.onSpeak(speaker, false);
        if (choices.length) showChoices();
        else if (isNote) {
          if (opts.sig) this.note.append(el('div', 'sig', opts.sig));
          this.note.append(el('div', 'more', { de: '▼ weiter', en: '▼ continue' }));
        } else this.more.classList.remove('hidden');
      };

      const tick = (now: number) => {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        shown += dt * (speaker === 'narrator' ? this.speed * 0.85 : this.speed);
        if (def.voice && shown - lastBlip >= 3.2) {
          lastBlip = shown;
          const ch = segs.flatMap((s) => s.text)[Math.floor(shown)] ?? ' ';
          if (ch.trim()) audio.voice(def.voice);
        }
        if (shown >= total) finishTyping();
        else {
          draw();
          raf = requestAnimationFrame(tick);
        }
      };

      const showChoices = () => {
        clear(this.choicesEl);
        choices.forEach((c, i) => {
          const b = button(null, () => done(i), 'btn ghost');
          b.innerHTML = IS_TOUCH ? '' : `<kbd>${i + 1}</kbd> `;
          b.append(el('span', '', c));
          this.choicesEl.append(b);
        });
      };

      const advance = () => {
        if (typing) finishTyping();
        else if (!choices.length) done(0);
      };

      const onLayer = (e: MouseEvent) => {
        if ((e.target as HTMLElement).closest('button')) return;
        advance();
      };
      this.layer.addEventListener('click', onLayer);

      const removeKeys = this.input.pushKeys((e) => {
        if (['Space', 'Enter', 'NumpadEnter', 'KeyE'].includes(e.code)) {
          advance();
          return true;
        }
        const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
        if (m && !typing && choices.length) {
          const i = Number(m[1]) - 1;
          if (i < choices.length) {
            audio.click();
            done(i);
          }
          return true;
        }
        return false;
      });

      const offLang = onLangChange(() => {
        const frac = total ? shown / total : 1;
        layout();
        shown = typing ? Math.floor(frac * total) : total;
        draw();
      });

      const done = (i: number) => {
        if (this.finish === finish) this.finish = null;
        cancelAnimationFrame(raf);
        this.layer.removeEventListener('click', onLayer);
        removeKeys();
        offLang();
        if (def.voice) this.onSpeak(speaker, false);
        this.closeTimer = window.setTimeout(() => this.close(), 90);
        resolve(i);
      };
      const finish = () => done(0);
      this.finish = finish;

      if (def.voice) this.onSpeak(speaker, true);
      if (isNote) {
        shown = total;
        finishTyping();
      } else {
        draw();
        raf = requestAnimationFrame(tick);
      }
    });
  }
}
