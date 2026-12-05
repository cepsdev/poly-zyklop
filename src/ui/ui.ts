import type { Input } from '../engine/input';
import { onLangChange } from '../i18n';
import { Dialog } from './dialog';
import { Hud } from './hud';
import { Fade, Modals, TitleScreen } from './screens';
import type { PortraitId } from './portraits';

/** All DOM user interface on top of the 3D canvas. */
export class UI {
  readonly hud: Hud;
  readonly dialog: Dialog;
  readonly modals: Modals;
  readonly fade: Fade;
  readonly title: TitleScreen;
  portraits: Record<PortraitId, string> = { poly: '', polyHat: '', pi: '', tortuga: '', egon: '', oktavia: '', minusbart: '', ip: '', penny: '', espadon: '' };

  constructor(
    readonly root: HTMLElement,
    readonly input: Input,
  ) {
    this.hud = new Hud(root);
    this.dialog = new Dialog(root, input);
    this.title = new TitleScreen(root);
    this.modals = new Modals(root, input);
    this.fade = new Fade(root);
    onLangChange(() => this.hud.refreshButtons());
  }

  setPortraits(p: Record<PortraitId, string>): void {
    this.portraits = p;
    this.dialog.portraits = p;
    this.hud.setPiPortrait(p.pi);
  }
}
