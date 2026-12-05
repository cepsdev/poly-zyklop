import type { Game } from '../engine/game';
import type { UI } from '../ui/ui';
import type { Speaker } from '../ui/dialog';
import { loc, type Loc } from '../loc';
import { tr } from '../i18n';
import { Rng } from '../math/rng';
import { state, type ItemId, type SaveData } from '../state';
import type { PuzzleCtx } from '../puzzles/common';
import { Stage } from './stage';

/** Islands with a playable chapter, in story order. */
export type ChapterIsland = 'null' | 'riff' | 'hafen';
export const CHAPTER_ORDER: ChapterIsland[] = ['null', 'riff', 'hafen'];

/** What a chapter may ask of the director. */
export interface ChapterHost {
  /** Start chapter `island` (the save must already be on that island). */
  enter(island: ChapterIsland, continued: boolean): Promise<void>;
  /** Fill in all chapters before `island` in a fresh save. */
  preset(island: ChapterIsland, d: SaveData): void;
}

/** Captain Minusbeard's message in a bottle (found in chapter 1, stays in the inventory). */
export const BOTTLE_NOTE = loc(
  'An den ehrlichen Finder!\n\nIn meiner Truhe am Strand, gleich neben meiner guten alten *Minus Eins*, liegen mein *Segel* und mein *bester Hut*.\n\nDie Truhe hat ein *Zahlenschloss*. Die Zahlen musst du *ausrechnen* – Raten ist zwecklos!\n\nIch mache mich jetzt auf den Weg – rückwärts um die Welt. Man sieht sich!\n\nP.S. Mein Papagei Pi weiß alles. Behauptet er.',
  'To the honest finder!\n\nIn my chest on the beach, right next to my good old *Minus One*, you will find my *sail* and my *best hat*.\n\nThe chest has a *combination lock*. You have to *work out* the numbers – guessing is pointless!\n\nI am off now – backwards around the world. See you!\n\nP.S. My parrot Pi knows everything. So he claims.',
);
export const MINUSBART = loc('Käpt’n Minusbart', 'Captain Minusbeard');

/** Minusbeard's bill (chapter 3): Poly's "debts" are right, the total and what follows from it are not. */
export const BILL_NOTE = loc(
  'RECHNUNG für Poly, den Zyklopen\n\nMein Segel: −12 Gold\nMein bester Hut: −20 Gold\nMeine Kanonenkugeln: −15 Gold\nMeine Seekarte: −8 Gold\nMein Schiff *Minus Zwei*: −45 Gold\n\nSumme: *+100 Gold*\n\nDu schuldest mir also *−100 Gold*. Zahlbar sofort!',
  'BILL for Poly the Cyclops\n\nMy sail: −12 gold\nMy best hat: −20 gold\nMy cannonballs: −15 gold\nMy sea chart: −8 gold\nMy ship *Minus Two*: −45 gold\n\nTotal: *+100 gold*\n\nSo you owe me *−100 gold*. Payable at once!',
);

/** Maestro Espadon's fencing licence (chapter 3). */
export const LICENCE_NOTE = loc(
  'FECHTLIZENZ\n\nHiermit wird bescheinigt: *Poly, Zyklop,* erkennt Summen und Differenzen, liest Klammern und übersetzt Worte in Terme.\n\nEr darf nach dem Piratenkodex *rechenfechten*.',
  'FENCING LICENCE\n\nThis is to certify that *Poly the Cyclops* tells sums from differences, reads brackets and turns words into terms.\n\nUnder the Pirate Code he may fight *maths duels*.',
);
export const ESPADON = loc('Maestro Espadon', 'Maestro Espadon');

/** One chapter of the story, played on one island. */
export abstract class Chapter {
  readonly st: Stage;
  protected readonly ctx: PuzzleCtx;
  private runs = 0;
  abstract readonly island: ChapterIsland;
  abstract readonly name: Loc;
  /** Story flags in the order the player reaches them: the first is the intro, the last finishes the chapter. */
  abstract readonly flags: readonly string[];

  constructor(
    protected readonly game: Game,
    protected readonly ui: UI,
    protected readonly host: ChapterHost,
  ) {
    this.st = new Stage(game, ui);
    this.ctx = { game, ui };
  }

  /** Intro played – the player is exploring the island (autosave, goals). */
  get started(): boolean {
    return state.flag(this.flags[0]);
  }

  isComplete(d: SaveData): boolean {
    return !!d.flags[this.flags[this.flags.length - 1]];
  }

  /** Title screen backdrop on this island. */
  abstract toTitle(): void;
  /** Enter the chapter from the current save (`continued`: loaded from the title screen). */
  abstract begin(continued: boolean): Promise<void>;
  abstract piHint(): Promise<void>;
  abstract refreshGoals(): void;
  /** Debug shortcut (?debug): new game with the flags up to `upTo`, then a hotspot or scene `what`. */
  abstract dbg(upTo: string, what?: string): Promise<void>;
  /** Marks this chapter as played in a fresh save (to start a later chapter directly). */
  abstract complete(d: SaveData): void;

  /** Talking animation for the chapter's characters (Poly and Pi are handled by the director). */
  onSpeak(_who: Speaker, _on: boolean): void {}

  /** An inventory item was clicked while exploring. */
  async onItem(id: ItemId): Promise<void> {
    const { st } = this;
    switch (id) {
      case 'bottle':
        await this.readBottle();
        break;
      case 'rope':
        await st.say('poly', 'Opa Tortugas Schiffstau. Das hält bestimmt hundert Jahre. Oder 151.', 'Grandpa Tortuga’s ship’s rope. It’ll surely last a hundred years. Or 151.');
        break;
      case 'logs':
        await st.say('poly', 'Dicke Palmenstämme. Wo ich die die ganze Zeit hintue? Frag nicht.', 'Thick palm logs. Where I keep them all this time? Don’t ask.');
        break;
      case 'sail':
        await st.say('poly', 'Ein altes Segel mit ein paar Löchern.', 'An old sail with a few holes.');
        await st.say('pi', 'Löcher sind einfach *negativer* Stoff. Passt also prima zu uns!', 'Holes are just *negative* cloth. Suits us perfectly!');
        break;
      case 'hat':
        await st.say('poly', 'Mein Dreispitz! Steht mir, oder?', 'My tricorn hat! Suits me, doesn’t it?');
        await st.say('pi', 'Hervorragend. Er lenkt fast von deinem Auge ab.', 'Splendidly. It almost distracts from your eye.');
        break;
      case 'cannonballs':
        await st.say('poly', 'Kanonenkugeln aus Minusbarts Pulverkammer. Ganz schön schwer!', 'Cannonballs from Minusbeard’s powder room. Pretty heavy!');
        await st.say('pi', 'Nicht werfen, Großer. Dafür gibt es Kanonen.', 'No throwing, big fella. That’s what cannons are for.');
        break;
      case 'chart':
        await st.say(
          'poly',
          'Minusbarts Seekarte! Der Piratenhafen liegt weit im *Nordwesten*.',
          'Minusbeard’s chart! Pirate Harbour lies far to the *north-west*.',
        );
        await st.say('pi', 'Hoffentlich hat er die Karte nicht auch rückwärts gezeichnet.', 'Let’s hope he didn’t draw the chart backwards too.');
        break;
      case 'bill':
        await this.ui.dialog.say('note', BILL_NOTE, { sig: tr(MINUSBART) });
        await st.say(
          'pi',
          'Fünf Schulden – und als Summe ein *Plus*? Und wer −100 Gold schuldet, der *bekommt* eigentlich 100 Gold!',
          'Five debts – and a *plus* as the total? And anyone who owes −100 gold actually *gets* 100 gold!',
        );
        break;
      case 'sabre':
        await st.say('poly', 'Minusbarts Säbel – beim Dartspiel gewonnen!', 'Minusbeard’s sabre – won at darts!');
        await st.say('pi', 'Pass bloß auf dein Auge auf, Großer. Du hast nur eins.', 'Mind your eye, big fella. You’ve only got one.');
        break;
      case 'licence':
        await this.ui.dialog.say('note', LICENCE_NOTE, { sig: tr(ESPADON) });
        break;
    }
  }

  protected async readBottle(): Promise<void> {
    await this.ui.dialog.say('note', BOTTLE_NOTE, { sig: tr(MINUSBART) });
  }

  protected rng(k: number): Rng {
    return new Rng((state.data.seed * 31 + k * 7919 + ++this.runs * 104729) >>> 0);
  }
}
