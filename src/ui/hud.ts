import { settings, setLang, tr, UI } from '../i18n';
import type { Loc } from '../loc';
import { audio } from '../audio';
import { ITEMS, state, type ItemId } from '../state';
import { button, clear, el, setText, type Text } from './dom';
import { ICONS, ITEM_ICONS } from './icons';
import { IS_TOUCH } from '../engine/game';

export interface Goal {
  text: Loc;
  done: boolean;
}

export class Hud {
  readonly root = el('div', 'hud hidden');
  private plate = el('div', 'island-plate');
  private goalsBox = el('div', 'goals hidden');
  private goldNum = el('span', '', '0');
  private gold = el('div', 'gold-counter');
  private inv = el('div', 'inventory');
  private soundBtn: HTMLButtonElement;
  private langBtn: HTMLButtonElement;
  readonly piBtn: HTMLButtonElement;
  private promptEl = el('div', 'prompt clickable hidden');
  private tooltip = el('div', 'tooltip hidden');
  private toasts = el('div', 'toasts');
  private lastGold = 0;
  private itemsShown: ItemId[] = [];
  private goals: Goal[] | null = null;
  onAskPi: () => void = () => {};
  onMenu: () => void = () => {};
  onItem: (id: ItemId) => void = () => {};
  onPrompt: () => void = () => {};

  constructor(parent: HTMLElement) {
    const tl = el('div', 'hud-tl');
    tl.append(this.plate, this.goalsBox);
    const tr_ = el('div', 'hud-tr');
    this.gold.innerHTML = ICONS.coin;
    this.gold.append(this.goldNum);
    this.gold.title = tr(UI.gold);
    this.piBtn = button(null, () => this.onAskPi(), 'btn icon-btn pi-hud', '');
    this.piBtn.title = tr(UI.askPi) + ' (H)';
    this.langBtn = button(null, () => setLang(settings.lang === 'de' ? 'en' : 'de'), 'btn icon-btn lang-btn');
    this.soundBtn = button(null, () => {
      audio.setMuted(!audio.muted);
      this.refreshButtons();
    }, 'btn icon-btn');
    const menuBtn = button(null, () => this.onMenu(), 'btn icon-btn', ICONS.menu);
    menuBtn.title = tr(UI.menu) + ' (Esc)';
    tr_.append(this.gold, this.piBtn, this.langBtn, this.soundBtn, menuBtn);
    this.root.append(tl, tr_, this.inv);
    this.promptEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onPrompt();
    });
    parent.append(this.root, this.promptEl, this.tooltip, this.toasts);
    this.refreshButtons();
    state.onChange(() => this.refresh());
  }

  setPiPortrait(src: string): void {
    this.piBtn.innerHTML = `<img src="${src}" alt="Pi">`;
  }

  setVisible(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
    if (!on) {
      this.prompt(null);
      this.hover(null, 0, 0);
    }
  }

  setIsland(name: Loc): void {
    setText(this.plate, name);
  }

  setGoals(goals: Goal[] | null): void {
    this.goals = goals;
    clear(this.goalsBox);
    this.goalsBox.classList.toggle('hidden', !goals || !goals.length);
    if (!goals) return;
    this.goalsBox.append(el('h4', '', UI.goal));
    for (const g of goals) {
      const row = el('div', 'goal' + (g.done ? ' done' : ''));
      const box = el('span', 'box');
      box.innerHTML = g.done ? ICONS.boxDone : ICONS.boxEmpty;
      row.append(box, el('span', '', g.text));
      this.goalsBox.append(row);
    }
  }

  refreshButtons(): void {
    this.soundBtn.innerHTML = audio.muted ? ICONS.soundOff : ICONS.soundOn;
    this.soundBtn.title = tr(UI.sound);
    this.langBtn.innerHTML = settings.lang === 'de' ? '<b>DE</b>&nbsp;/&nbsp;en' : 'de&nbsp;/&nbsp;<b>EN</b>';
    this.langBtn.title = tr(UI.language);
  }

  refresh(): void {
    const g = state.data.gold;
    this.goldNum.textContent = String(g);
    if (g > this.lastGold) {
      this.gold.classList.remove('bump');
      void this.gold.offsetWidth;
      this.gold.classList.add('bump');
    }
    this.lastGold = g;
    const items = state.data.items;
    if (items.join() !== this.itemsShown.join()) {
      const fresh = items.filter((i) => !this.itemsShown.includes(i));
      clear(this.inv);
      for (const id of items) {
        const b = el('div', 'inv-item clickable' + (fresh.includes(id) ? ' new' : ''));
        b.innerHTML = ITEM_ICONS[id];
        b.title = tr(ITEMS[id].name);
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          audio.click();
          this.onItem(id);
        });
        this.inv.append(b);
      }
      this.itemsShown = [...items];
    }
    this.refreshButtons();
    if (this.goals) this.setGoals(this.goals);
  }

  prompt(label: string | null): void {
    if (!label) {
      this.promptEl.classList.add('hidden');
      return;
    }
    this.promptEl.innerHTML = IS_TOUCH ? '' : '<kbd>E</kbd> ';
    this.promptEl.append(document.createTextNode(label));
    this.promptEl.classList.remove('hidden');
  }

  hover(label: string | null, x: number, y: number): void {
    if (!label) {
      this.tooltip.classList.add('hidden');
      return;
    }
    this.tooltip.textContent = label;
    this.tooltip.style.left = `${x}px`;
    this.tooltip.style.top = `${y}px`;
    this.tooltip.classList.remove('hidden');
  }

  toast(text: Text, cls = ''): void {
    // keep clear of a puzzle's task card at the top of the screen
    const card = document.querySelector('.task-card:not(.hidden)');
    this.toasts.style.top = card ? `${Math.round(card.getBoundingClientRect().bottom + 12)}px` : '';
    const t = el('div', 'toast ' + cls, text);
    this.toasts.append(t);
    window.setTimeout(() => t.classList.add('out'), 2600);
    window.setTimeout(() => t.remove(), 3100);
  }
}
