import { loc, type Lang, type Loc } from './loc';

const SETTINGS_KEY = 'poly-zyklop-settings-v1';

export interface Settings {
  lang: Lang;
  muted: boolean;
  music: boolean;
}

function detectLang(): Lang {
  const nav = typeof navigator !== 'undefined' ? navigator.language : 'de';
  return nav.toLowerCase().startsWith('en') ? 'en' : 'de';
}

function loadSettings(): Settings {
  const fallback: Settings = { lang: detectLang(), muted: false, music: true };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

export const settings: Settings = loadSettings();
const listeners = new Set<() => void>();

export function saveSettings(): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* private mode – ignore */
  }
}

export function lang(): Lang {
  return settings.lang;
}

export function setLang(l: Lang): void {
  if (settings.lang === l) return;
  settings.lang = l;
  saveSettings();
  document.documentElement.lang = l;
  listeners.forEach((f) => f());
}

export function onLangChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Translate a bilingual text into the current language. */
export function tr(text: Loc | string): string {
  return typeof text === 'string' ? text : text[settings.lang];
}

/** Fixed UI vocabulary. */
export const UI = {
  title: loc('Poly, der Zyklop', 'Poly the Cyclops'),
  subtitle: loc('Abenteuer auf den Zahleninseln', 'Adventures on the Number Islands'),
  newGame: loc('Neues Spiel', 'New game'),
  continue: loc('Weiterspielen', 'Continue'),
  loading: loc('Die Inseln tauchen auf …', 'The islands are rising …'),
  confirmNew: loc('Wirklich neu anfangen? Der Spielstand wird gelöscht.', 'Really start over? Your progress will be deleted.'),
  chapters: loc('Kapitel wählen', 'Choose chapter'),
  playChapter: (n: number) => loc(`Kapitel ${n} spielen`, `Play chapter ${n}`),
  confirmChapter: (n: number) =>
    loc(
      `Kapitel ${n} neu beginnen? Dein bisheriger Spielstand wird dabei gelöscht.`,
      `Start chapter ${n} from scratch? Your current progress will be deleted.`,
    ),
  current: loc('aktuell', 'current'),
  done: loc('geschafft ✓', 'done ✓'),
  yes: loc('Ja', 'Yes'),
  no: loc('Nein', 'No'),
  ok: loc('OK', 'OK'),
  close: loc('Schließen', 'Close'),
  back: loc('Zurück', 'Back'),
  resume: loc('Weiter', 'Resume'),
  menu: loc('Menü', 'Menu'),
  sound: loc('Ton', 'Sound'),
  music: loc('Musik', 'Music'),
  on: loc('an', 'on'),
  off: loc('aus', 'off'),
  language: loc('Sprache', 'Language'),
  help: loc('Steuerung', 'Controls'),
  credits: loc('Mitwirkende', 'Credits'),
  askPi: loc('Pi fragen', 'Ask Pi'),
  check: loc('Prüfen', 'Check'),
  here: loc('Hier!', 'Here!'),
  leave: loc('Verlassen', 'Leave'),
  round: loc('Runde', 'Round'),
  gold: loc('Dublonen', 'Doubloons'),
  goal: loc('Ziel', 'Goal'),
  inventory: loc('Inventar', 'Inventory'),
  toBeContinued: loc('Fortsetzung folgt …', 'To be continued …'),
  backToTitle: loc('Zum Titelbild', 'Back to title'),
  helpText: loc(
    'Laufen: irgendwo hinklicken/tippen – oder W A S D / Pfeiltasten.\nBenutzen/Sprechen: auf Dinge und Figuren klicken – oder in der Nähe E, Leertaste oder Enter drücken.\nUmsehen: mit gedrückter Maustaste ziehen oder mit einem Finger wischen – oder die Tasten , und . (Komma, Punkt). Zoomen: Mausrad oder zwei Finger.\nDialoge: klicken, tippen oder Leertaste.\nPi (der Papagei) hilft dir jederzeit: Papageien-Knopf oder Taste H.\nMenü: Esc.',
    'Walk: click/tap anywhere – or W A S D / arrow keys.\nUse/talk: click on things and characters – or press E, Space or Enter when close.\nLook around: drag with the mouse button held or swipe with one finger – or the , and . keys (comma, full stop). Zoom: mouse wheel or two fingers.\nDialogues: click, tap or Space.\nPi (the parrot) helps you any time: parrot button or the H key.\nMenu: Esc.',
  ),
  creditsText: loc(
    'Idee & Mathe-Didaktik: für die 5. Jahrgangsstufe am bayerischen Gymnasium (LehrplanPLUS M5 1.1 / 1.2).\n3D-Modelle (Schiffe, Palmen, Truhe …): „Pirate Kit“ von Kenney (www.kenney.nl), Lizenz CC0.\nPoly, Pi, Opa Tortuga, Egon, Madame Oktavia, Käpt’n Minusbart, Ip, Penny Pelikan, Maestro Espadon, die Inseln, Wasser, Musik und Geräusche werden im Programmcode erzeugt.\nTechnik: three.js, TypeScript, Vite.',
    'Concept & maths didactics: for year 5 at Bavarian Gymnasium (LehrplanPLUS M5 1.1 / 1.2).\n3D models (ships, palms, chest …): “Pirate Kit” by Kenney (www.kenney.nl), CC0 licence.\nPoly, Pi, Grandpa Tortuga, Egon, Madame Oktavia, Captain Minusbeard, Ip, Penny Pelican, Maestro Espadon, the islands, water, music and sounds are generated in code.\nTech: three.js, TypeScript, Vite.',
  ),
};
