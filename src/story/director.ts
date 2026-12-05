import type { Game } from '../engine/game';
import type { UI } from '../ui/ui';
import { loc, type Loc } from '../loc';
import { state, type ItemId, type SaveData } from '../state';
import { activePuzzle } from '../puzzles/common';
import { CHAPTER_ORDER, type Chapter, type ChapterHost, type ChapterIsland } from './chapter';
import { NullStory } from './nullInsel';
import { RiffStory } from './riffInsel';
import { HafenStory } from './hafenStory';

export interface ChapterInfo {
  island: ChapterIsland;
  title: Loc;
  topic: Loc;
}

export const CHAPTERS: ChapterInfo[] = [
  {
    island: 'null',
    title: loc('Kapitel 1: Die Null-Insel', 'Chapter 1: Zero Island'),
    topic: loc(
      'Zahlenstrahl, ganze Zahlen ordnen, addieren und subtrahieren',
      'Number line, ordering integers, adding and subtracting',
    ),
  },
  {
    island: 'riff',
    title: loc('Kapitel 2: Die Riff-Insel', 'Chapter 2: Reef Island'),
    topic: loc(
      'Gegenzahl subtrahieren, Klammern, Rechenmauern, Rechenvorteile, Gegenbeispiele',
      'Subtracting the opposite, brackets, number walls, clever sums, counterexamples',
    ),
  },
  {
    island: 'hafen',
    title: loc('Kapitel 3: Der Piratenhafen', 'Chapter 3: Pirate Harbour'),
    topic: loc(
      'Guthaben und Schulden, Terme gliedern, Gleichungen durch Probieren und Umkehraufgaben',
      'Credit and debt, the structure of terms, equations by trying and by inverse tasks',
    ),
  },
];

/** The chapter of a save. */
export function chapterOf(d: SaveData | null): ChapterIsland {
  return d?.island === 'riff' || d?.island === 'hafen' ? d.island : 'null';
}

/**
 * Runs the chapters: owns the global HUD/dialog hooks, Pi's help button, the pause menu,
 * autosaving and the switch from one chapter (island) to the next.
 */
export class Director implements ChapterHost {
  readonly chapters: Record<ChapterIsland, Chapter>;
  active: Chapter;
  private saveT = 0;

  constructor(
    private game: Game,
    private ui: UI,
  ) {
    this.chapters = { null: new NullStory(game, ui, this), riff: new RiffStory(game, ui, this), hafen: new HafenStory(game, ui, this) };
    this.active = this.chapters.null;
    ui.dialog.onSpeak = (who, on) => {
      if (who === 'poly') game.poly.talking = on;
      else if (who === 'pi') game.pi.talking = on;
      else this.active.onSpeak(who, on);
    };
    ui.hud.onAskPi = () => this.askPi();
    ui.hud.onMenu = () => this.openMenu();
    ui.hud.onItem = (id) => this.onItem(id);
    state.onChange(() => this.active.refreshGoals());
    game.addUpdater((dt) => this.autosave(dt));
  }

  private select(island: ChapterIsland): Chapter {
    this.active = this.chapters[island];
    this.game.world.setIsland(island);
    // only the harbour chapter knows about the sabre (it puts it back on Poly's belt)
    this.game.poly.setSabre('none');
    return this.active;
  }

  /** Title screen with the given chapter's island in the background. */
  toTitle(island: ChapterIsland): void {
    this.select(island).toTitle();
  }

  /** Play the chapter the current save is in. */
  play(continued: boolean): Promise<void> {
    return this.select(chapterOf(state.data)).begin(continued);
  }

  async enter(island: ChapterIsland, continued: boolean): Promise<void> {
    if (state.data.island !== island) {
      state.data.island = island;
      state.data.pos = null;
      state.save();
    }
    await this.select(island).begin(continued);
  }

  preset(island: ChapterIsland, d: SaveData): void {
    for (const c of CHAPTER_ORDER.slice(0, CHAPTER_ORDER.indexOf(island))) this.chapters[c].complete(d);
    d.island = island;
  }

  /** Can the save play chapter `island` without losing progress? */
  reached(d: SaveData, island: ChapterIsland): boolean {
    const i = CHAPTER_ORDER.indexOf(island);
    return i <= 0 || this.chapters[CHAPTER_ORDER[i - 1]].isComplete(d);
  }

  isComplete(d: SaveData, island: ChapterIsland): boolean {
    return this.chapters[island].isComplete(d);
  }

  private idle(): boolean {
    const { game, ui } = this;
    return game.mode === 'explore' && !game.paused && !ui.dialog.open && !ui.modals.open;
  }

  askPi(): void {
    if (activePuzzle.askPi) {
      activePuzzle.askPi();
      return;
    }
    if (!this.idle()) return;
    void this.game.run(() => this.active.piHint());
  }

  private onItem(id: ItemId): void {
    if (!this.idle()) return;
    void this.game.run(() => this.active.onItem(id));
  }

  openMenu(): void {
    const { game, ui } = this;
    if (game.mode === 'title' || ui.modals.open) return;
    game.setPaused(true);
    ui.modals.menu({
      onResume: () => game.setPaused(false),
      onTitle: () => void this.exitToTitle(),
    });
  }

  private autosave(dt: number): void {
    if (this.game.mode !== 'explore' || !this.active.started) return;
    this.saveT += dt;
    if (this.saveT < 2) return;
    this.saveT = 0;
    const p = this.game.player.pos;
    const s = state.data.pos;
    if (s && Math.hypot(s[0] - p.x, s[1] - p.z) < 0.5) return;
    state.setPos(p.x, p.z);
    state.save();
  }

  async exitToTitle(): Promise<void> {
    const { game, ui } = this;
    if (game.mode === 'explore' && this.active.started) state.setPos(game.player.pos.x, game.player.pos.z);
    state.save();
    await ui.fade.to(1, 0.4);
    location.reload();
  }

  /**
   * Debug shortcut (?debug): `story.dbg('pierDone', 'tablet')` – the chapter is the one owning the flag;
   * a chapter's island id ('riff') starts that chapter from its beginning.
   */
  dbg(upTo: string, what?: string): Promise<void> {
    const ch = Object.values(this.chapters).find((c) => c.flags.includes(upTo) || c.island === upTo) ?? this.chapters.null;
    this.select(ch.island);
    return ch.dbg(upTo, what);
  }
}
