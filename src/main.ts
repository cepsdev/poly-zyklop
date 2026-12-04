import '@fontsource/pirata-one/latin-400.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-400-italic.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import './styles.css';

import { preload } from './engine/assets';
import { Game } from './engine/game';
import { WORLD_MODELS } from './world/world';
import { UI } from './ui/ui';
import { Loading } from './ui/screens';
import { renderPortraits } from './ui/portraits';
import { settings, UI as T } from './i18n';
import { state } from './state';
import { audio } from './audio';
import { CHAPTERS, Director, chapterOf } from './story/director';
import type { ChapterIsland } from './story/chapter';

async function boot(): Promise<void> {
  document.documentElement.lang = settings.lang;
  const root = document.getElementById('ui')!;
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const loading = new Loading(root);

  try {
    await Promise.all([
      preload(WORLD_MODELS, (done, total) => loading.progress(done / total)),
      document.fonts.load('30px "Pirata One"'),
      document.fonts.load('800 20px Nunito'),
      document.fonts.load('400 20px Nunito'),
    ]);
  } catch (e) {
    console.error(e);
    loading.error('Fehler beim Laden. Bitte die Seite über einen Webserver öffnen (npm run dev / npm run preview).\nLoading failed. Please open the page through a web server.');
    return;
  }

  const game = new Game(canvas);
  const ui = new UI(root, game.input);
  ui.setPortraits(renderPortraits(game.renderer));
  const director = new Director(game, ui);

  game.hooks = {
    hover: (label, x, y) => ui.hud.hover(label, x, y),
    prompt: (label) => ui.hud.prompt(label),
  };
  ui.hud.onPrompt = () => {
    const h = game.nearbyHotspot();
    if (h && game.mode === 'explore') void game.useHotspot(h);
  };

  // global keys (bottom of the handler stack)
  game.input.pushKeys((e) => {
    if (game.mode === 'title' || ui.modals.open) return false;
    if (e.code === 'Escape') {
      director.openMenu();
      return true;
    }
    if (e.code === 'KeyH' && !ui.dialog.open) {
      director.askPi();
      return true;
    }
    return false;
  });

  // first user gesture unlocks audio (browser autoplay policy)
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });

  const params = new URLSearchParams(location.search);
  const seedParam = params.get('seed');
  const seed = seedParam ? Number(seedParam) : undefined;
  // ?kapitel=2 – a direct link into a chapter (e.g. for a lesson on that topic)
  const linked = CHAPTERS[Number(params.get('kapitel')) - 1]?.island ?? null;
  const chapterNo = (island: ChapterIsland) => CHAPTERS.findIndex((c) => c.island === island) + 1;

  const continueGame = () => {
    ui.title.hide();
    if (!state.load()) state.newGame(seed);
    void director.play(true);
  };

  const newGame = async () => {
    if (state.hasSave() && !(await ui.modals.confirm(T.confirmNew))) return;
    ui.title.hide();
    state.newGame(seed);
    void director.play(false);
  };

  /** Keeps the save if it already got that far, otherwise starts a fresh game at that chapter. */
  const playChapter = async (island: ChapterIsland) => {
    const save = state.peek();
    if (save && director.reached(save, island)) {
      ui.title.hide();
      if (!state.load()) state.newGame(seed);
      void director.enter(island, true);
      return;
    }
    if (save && !(await ui.modals.confirm(T.confirmChapter(chapterNo(island))))) return;
    ui.title.hide();
    state.newGame(seed, (d) => director.preset(island, d));
    void director.play(false);
  };

  const chooseChapter = async () => {
    const save = state.peek();
    const current = save ? chapterOf(save) : null;
    const i = await ui.modals.chapters(
      CHAPTERS.map((c) => ({
        title: c.title,
        topic: c.topic,
        current: c.island === current,
        done: !!save && director.isComplete(save, c.island),
      })),
    );
    if (i !== null) await playChapter(CHAPTERS[i].island);
  };

  const showTitle = () => {
    const save = state.peek();
    const island = linked ?? chapterOf(save);
    director.toTitle(island);
    const menu = linked
      ? [{ text: T.playChapter(chapterNo(linked)), onClick: () => void playChapter(linked), primary: true }]
      : [
          ...(save ? [{ text: T.continue, onClick: continueGame, primary: true }] : []),
          { text: T.newGame, onClick: () => void newGame(), primary: !save },
        ];
    menu.push({ text: T.chapters, onClick: () => void chooseChapter(), primary: false });
    ui.title.show({
      chapter: CHAPTERS.find((c) => c.island === island) ?? CHAPTERS[0],
      menu,
      onHelp: () => void ui.modals.info(T.help, T.helpText),
      onCredits: () => void ui.modals.info(T.credits, T.creditsText),
    });
  };
  showTitle();
  loading.hide();

  if (params.has('debug')) {
    Object.assign(window, { game, ui, story: director, state });
    // e.g. ?debug&maxdt=0.2 lets slow (software-rendered) test browsers run in real time
    const maxDt = Number(params.get('maxdt'));
    if (maxDt > 0) game.maxDt = maxDt;
  }
}

void boot();
