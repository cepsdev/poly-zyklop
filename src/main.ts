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
import { Story } from './story/nullInsel';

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
  const story = new Story(game, ui);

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
      story.openMenu();
      return true;
    }
    if (e.code === 'KeyH' && !ui.dialog.open) {
      story.askPi();
      return true;
    }
    return false;
  });

  // first user gesture unlocks audio (browser autoplay policy)
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });

  const showTitle = () => {
    story.toTitle();
    ui.title.show({
      onContinue: state.hasSave()
        ? () => {
            ui.title.hide();
            if (!state.load()) state.newGame();
            void story.begin(true);
          }
        : null,
      onNew: async () => {
        if (state.hasSave() && !(await ui.modals.confirm(T.confirmNew))) return;
        ui.title.hide();
        const seedParam = new URLSearchParams(location.search).get('seed');
        state.newGame(seedParam ? Number(seedParam) : undefined);
        void story.begin(false);
      },
      onHelp: () => void ui.modals.info(T.help, T.helpText),
      onCredits: () => void ui.modals.info(T.credits, T.creditsText),
    });
  };
  showTitle();
  loading.hide();

  const params = new URLSearchParams(location.search);
  if (params.has('debug')) {
    Object.assign(window, { game, ui, story, state });
    // e.g. ?debug&maxdt=0.2 lets slow (software-rendered) test browsers run in real time
    const maxDt = Number(params.get('maxdt'));
    if (maxDt > 0) game.maxDt = maxDt;
  }
}

void boot();
