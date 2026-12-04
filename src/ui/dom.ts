import { onLangChange, tr } from '../i18n';
import type { Loc } from '../loc';
import { audio } from '../audio';

export type Text = Loc | string | (() => string);

const bound = new WeakMap<HTMLElement, { text: Text; html: boolean }>();

/**
 * Keeps formulas such as "2 − 5 = −3" from breaking across lines: non-breaking spaces around operators, and
 * word joiners in absolute values like "|−5|" and after a sign before a bracket like "−(−4)" (browsers may otherwise
 * break right after the "|" or the sign).
 * Long chains "a = b = c" may still break after an "=" (never before the result).
 */
export const nbspMath = (s: string): string =>
  s
    .replace(/ ([=+\u2212<>]) /g, '\u00a0$1\u00a0')
    .replace(/\|(\u2212?\d+)\|/g, '|\u2060$1\u2060|\u2060')
    .replace(/([+\u2212])\(/g, '$1\u2060(')
    .replace(/[^ \n\t]+/g, (f) => {
      const parts = f.split('\u00a0=\u00a0');
      return parts.length < 3 ? f : `${parts.slice(0, -1).join('\u00a0= ')}\u00a0=\u00a0${parts[parts.length - 1]}`;
    });

const render = (t: Text): string => nbspMath(typeof t === 'function' ? t() : tr(t));

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escapeHtml = (s: string): string => s.replace(/[&<>"]/g, (c) => ESC[c]);

/** Minimal markup: *bold*, newlines. Numbers with a leading minus get a colour class via `numHtml`. */
export function markup(s: string): string {
  return escapeHtml(s).replace(/\*([^*]+)\*/g, '<b>$1</b>');
}

/** Sets (and keeps translated) the text of an element. */
export function setText(e: HTMLElement, t: Text, html = false): void {
  if (typeof t === 'string') {
    bound.delete(e);
    delete e.dataset.l;
    if (html) e.innerHTML = markup(nbspMath(t));
    else e.textContent = nbspMath(t);
    return;
  }
  bound.set(e, { text: t, html });
  e.dataset.l = '';
  if (html) e.innerHTML = markup(render(t));
  else e.textContent = render(t);
}

onLangChange(() => {
  document.querySelectorAll<HTMLElement>('[data-l]').forEach((e) => {
    const b = bound.get(e);
    if (!b) return;
    if (b.html) e.innerHTML = markup(render(b.text));
    else e.textContent = render(b.text);
  });
});

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: Text, html = false): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) setText(e, text, html);
  return e;
}

export function button(text: Text | null, onClick: () => void, cls = 'btn', icon?: string): HTMLButtonElement {
  const b = el('button', cls);
  b.type = 'button';
  if (icon) b.innerHTML = icon;
  if (text !== null) {
    if (icon) {
      const span = el('span', '', text);
      b.append(span);
    } else setText(b, text);
  }
  b.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (b.disabled) return;
    audio.click();
    onClick();
  });
  return b;
}

/** HTML for an integer with sign colouring (used in puzzle UIs). */
export function numHtml(n: number, text?: string): string {
  const cls = n < 0 ? 'num neg' : n > 0 ? 'num pos' : 'num';
  return `<span class="${cls}">${escapeHtml(text ?? (n < 0 ? '\u2212' + Math.abs(n) : String(n)))}</span>`;
}

export function clear(e: HTMLElement): void {
  while (e.firstChild) e.removeChild(e.firstChild);
}

/** Colours the numbers of a term like "−3 + 5" (negative red, positive blue). */
export function termHtml(t: string): string {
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
