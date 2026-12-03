import { settings, setLang, tr, UI } from '../i18n';
import { loc, type Loc } from '../loc';
import { audio } from '../audio';
import { ITEMS, state, type ItemId } from '../state';
import { button, el, setText, type Text } from './dom';
import { ITEM_ICONS } from './icons';
import type { Input } from '../engine/input';

/** Stack of modal dialogs (menu, confirm, item found …). */
export class Modals {
  private stack: { layer: HTMLElement; close: () => void }[] = [];

  constructor(
    private parent: HTMLElement,
    private input: Input,
  ) {}

  get open(): boolean {
    return this.stack.length > 0;
  }

  /** Shows a modal; Escape closes the topmost one (calls onEscape). */
  show(content: HTMLElement, onEscape?: () => void, cls = ''): () => void {
    const layer = el('div', 'modal-layer');
    const box = el('div', 'modal ' + cls);
    box.append(content);
    layer.append(box);
    layer.addEventListener('click', (e) => e.stopPropagation());
    this.parent.append(layer);
    const removeKeys = this.input.pushKeys((e) => {
      if (e.code === 'Escape' && onEscape) {
        onEscape();
        return true;
      }
      return e.code !== 'Escape';
    });
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      removeKeys();
      layer.remove();
      this.stack = this.stack.filter((s) => s.layer !== layer);
    };
    this.stack.push({ layer, close });
    return close;
  }

  closeAll(): void {
    [...this.stack].reverse().forEach((s) => s.close());
  }

  info(title: Text, text: Text): Promise<void> {
    return new Promise((resolve) => {
      const c = el('div');
      c.append(el('h2', '', title), el('p', '', text));
      const ok = button(UI.ok, () => {
        close();
        resolve();
      }, 'btn primary');
      c.append(ok);
      const close = this.show(c, () => {
        close();
        resolve();
      });
      ok.focus();
    });
  }

  confirm(text: Text): Promise<boolean> {
    return new Promise((resolve) => {
      const c = el('div');
      c.append(el('p', '', text));
      const row = el('div', 'row');
      const done = (v: boolean) => {
        close();
        resolve(v);
      };
      row.append(button(UI.yes, () => done(true), 'btn primary'), button(UI.no, () => done(false), 'btn'));
      c.append(row);
      const close = this.show(c, () => done(false));
    });
  }

  itemFound(id: ItemId, headline: Loc = loc('Gefunden!', 'Found!')): Promise<void> {
    audio.pickup();
    return new Promise((resolve) => {
      const c = el('div', 'item-card');
      const icon = el('div', 'icon');
      icon.innerHTML = ITEM_ICONS[id];
      c.append(el('h2', '', headline), icon, el('h2', '', ITEMS[id].name), el('p', '', ITEMS[id].desc));
      (c.lastChild as HTMLElement).style.textAlign = 'center';
      c.append(button(UI.ok, () => done(), 'btn primary'));
      let off = () => {};
      const done = () => {
        off();
        close();
        resolve();
      };
      const close = this.show(c, done);
      off = this.input.pushKeys((e) => {
        if (['Space', 'Enter', 'KeyE'].includes(e.code)) {
          done();
          return true;
        }
        return false;
      });
    });
  }

  /** Pause menu. */
  menu(actions: { onResume: () => void; onTitle: () => void }): void {
    const c = el('div', 'stack');
    c.append(el('h2', '', UI.menu));
    const done = () => {
      close();
      actions.onResume();
    };
    const soundLabel = () => `${tr(UI.sound)}: ${tr(settings.muted ? UI.off : UI.on)}`;
    const musicLabel = () => `${tr(UI.music)}: ${tr(settings.music ? UI.on : UI.off)}`;
    const sound = button(soundLabel, () => {
      audio.setMuted(!settings.muted);
      setText(sound, soundLabel);
    }, 'btn ghost');
    const music = button(musicLabel, () => {
      audio.setMusic(!settings.music);
      setText(music, musicLabel);
    }, 'btn ghost');
    c.append(
      button(UI.resume, done, 'btn primary'),
      button(UI.help, () => void this.info(UI.help, UI.helpText), 'btn'),
      button(() => `${tr(UI.language)}: ${settings.lang === 'de' ? 'Deutsch' : 'English'}`, () => setLang(settings.lang === 'de' ? 'en' : 'de'), 'btn ghost'),
      sound,
      music,
      button(UI.credits, () => void this.info(UI.credits, UI.creditsText), 'btn'),
      button(UI.backToTitle, () => {
        close();
        actions.onTitle();
      }, 'btn'),
    );
    const close = this.show(c, done);
  }

  endCard(title: Loc, text: Loc): Promise<void> {
    return new Promise((resolve) => {
      const s = state.data.stats;
      const c = el('div', 'end-card');
      const ratio = s.tasks ? s.firstTry / s.tasks : 0;
      const stars = ratio > 0.75 ? 3 : ratio > 0.45 ? 2 : 1;
      c.append(el('h2', '', title), el('div', 'stars', '★'.repeat(stars) + '☆'.repeat(3 - stars)), el('p', '', text));
      const grid = el('div', 'stats');
      const row = (label: Loc, v: number | string) => grid.append(el('span', '', label), el('b', '', String(v)));
      row(loc('Gelöste Aufgaben', 'Tasks solved'), s.tasks);
      row(loc('Beim ersten Versuch richtig', 'Right at the first try'), s.firstTry);
      row(loc('Tipps von Pi', 'Hints from Pi'), s.hints);
      row(loc('Dublonen', 'Doubloons'), state.data.gold);
      c.append(grid, el('h2', '', UI.toBeContinued));
      const done = () => {
        close();
        resolve();
      };
      c.append(button(UI.backToTitle, done, 'btn primary'));
      const close = this.show(c, undefined);
    });
  }
}

export class Fade {
  readonly el = el('div', 'fade');

  constructor(parent: HTMLElement) {
    parent.append(this.el);
  }

  to(opacity: number, seconds = 0.6): Promise<void> {
    this.el.style.transition = `opacity ${seconds}s`;
    this.el.classList.toggle('on', opacity > 0);
    void this.el.offsetWidth;
    this.el.style.opacity = String(opacity);
    return new Promise((r) => window.setTimeout(r, seconds * 1000 + 30));
  }
}

export class Loading {
  readonly el = el('div', 'loading-screen');
  private bar = el('div');

  constructor(parent: HTMLElement) {
    const wrap = el('div', 'loading-bar');
    wrap.append(this.bar);
    this.el.append(el('div', '', UI.loading), wrap);
    parent.append(this.el);
  }

  progress(f: number): void {
    this.bar.style.width = `${Math.round(f * 100)}%`;
  }

  error(msg: string): void {
    this.el.append(el('div', 'loading-error', msg));
  }

  hide(): void {
    this.el.remove();
  }
}

export interface TitleActions {
  onContinue: (() => void) | null;
  onNew: () => void;
  onCredits: () => void;
  onHelp: () => void;
}

export class TitleScreen {
  readonly el = el('div', 'title-screen hidden');

  constructor(parent: HTMLElement) {
    parent.append(this.el);
  }

  show(a: TitleActions): void {
    this.el.replaceChildren();
    const col = el('div', 'menu-col');
    if (a.onContinue) col.append(button(UI.continue, a.onContinue, 'btn primary'));
    col.append(button(UI.newGame, a.onNew, a.onContinue ? 'btn' : 'btn primary'));
    const row = el('div', 'bottom-row');
    const langBtn = button(() => (settings.lang === 'de' ? 'English' : 'Deutsch'), () => setLang(settings.lang === 'de' ? 'en' : 'de'), 'btn ghost small');
    row.append(langBtn, button(UI.help, a.onHelp, 'btn ghost small'), button(UI.credits, a.onCredits, 'btn ghost small'));
    this.el.append(el('h1', '', UI.title), el('div', 'sub', UI.subtitle), el('div', 'part', UI.part1), col, row);
    this.el.classList.remove('hidden');
  }

  hide(): void {
    this.el.classList.add('hidden');
  }
}
