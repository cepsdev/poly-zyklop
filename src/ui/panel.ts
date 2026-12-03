import type { Loc } from '../loc';
import { UI } from '../i18n';
import { button, clear, el, setText, type Text } from './dom';

function dotsInto(box: HTMLElement, current: number, total: number): void {
  clear(box);
  for (let i = 0; i < total; i++) box.append(el('span', 'dot' + (i < current ? ' done' : i === current ? ' current' : '')));
}

/** Modal puzzle panel: title + round dots, task text, a free body, feedback line and buttons. */
export class Panel {
  readonly layer = el('div', 'panel-layer');
  readonly box = el('div', 'panel');
  readonly body = el('div', 'panel-body');
  readonly task = el('div', 'panel-task');
  readonly content = el('div', 'panel-content');
  readonly foot = el('div', 'panel-foot');
  readonly feedbackEl = el('div', 'feedback');
  private dots = el('div', 'dots');

  constructor(parent: HTMLElement, title: Loc, opts: { width?: number } = {}) {
    const head = el('div', 'panel-head');
    head.append(el('h2', '', title), this.dots);
    this.body.append(this.task, this.content);
    this.foot.append(this.feedbackEl);
    this.box.append(head, this.body, this.foot);
    if (opts.width) this.box.style.width = `min(${opts.width}px, 100%)`;
    this.layer.append(this.box);
    this.layer.addEventListener('click', (e) => e.stopPropagation());
    parent.append(this.layer);
  }

  setRound(current: number, total: number): void {
    dotsInto(this.dots, current, total);
  }

  setTask(text: Text): void {
    setText(this.task, text, true);
  }

  feedback(text: Text | null, kind: '' | 'ok' | 'bad' | 'info' = ''): void {
    this.feedbackEl.className = 'feedback ' + kind;
    if (text === null) this.feedbackEl.textContent = '';
    else setText(this.feedbackEl, text, true);
  }

  addButton(text: Text, onClick: () => void, cls = 'btn', icon?: string): HTMLButtonElement {
    const b = button(text, onClick, cls, icon);
    this.foot.append(b);
    return b;
  }

  /** Standard "Ask Pi" button. */
  addPiButton(portrait: string, onClick: () => void): HTMLButtonElement {
    const b = button(UI.askPi, onClick, 'btn ghost pi-btn', portrait ? `<img src="${portrait}" alt="">` : undefined);
    this.foot.append(b);
    return b;
  }

  setVisible(on: boolean): void {
    this.layer.classList.toggle('hidden', !on);
  }

  close(): void {
    this.layer.remove();
  }
}

/** Non-modal task card at the top of the screen (for puzzles played in the 3D world). */
export class TaskCard {
  readonly el = el('div', 'task-card');
  private dots = el('div', 'dots');
  private taskEl = el('div', 'task');
  private statusEl = el('div', 'status');

  constructor(parent: HTMLElement, title: Loc) {
    const row = el('div', 'row');
    row.append(el('h3', '', title), this.dots);
    this.el.append(row, this.taskEl, this.statusEl);
    this.el.addEventListener('click', (e) => e.stopPropagation());
    parent.append(this.el);
  }

  setRound(current: number, total: number): void {
    dotsInto(this.dots, current, total);
  }

  setTask(text: Text): void {
    setText(this.taskEl, text, true);
  }

  status(text: Text | null, kind: '' | 'ok' | 'bad' = ''): void {
    this.statusEl.className = 'status ' + kind;
    if (text === null) this.statusEl.textContent = '';
    else setText(this.statusEl, text, true);
  }

  close(): void {
    this.el.remove();
  }
}
