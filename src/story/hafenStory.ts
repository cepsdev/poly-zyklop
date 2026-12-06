import * as THREE from 'three';
import { IS_TOUCH, type Game } from '../engine/game';
import type { HotspotDef } from '../engine/hotspots';
import type { Shot } from '../engine/camera';
import { ease, tween, wait } from '../engine/tween';
import type { UI } from '../ui/ui';
import type { Goal } from '../ui/hud';
import { el } from '../ui/dom';
import { loc, type Lang, type Loc } from '../loc';
import { tr } from '../i18n';
import { state, type ItemId, type SaveData } from '../state';
import { audio } from '../audio';
import { HAFEN_C, hafenLocal } from '../world/terrain';
import {
  APPROACH,
  HAFEN_SPOTS,
  MINUSBART_YAW,
  MOORING,
  PAVE_Y,
  PENNY_STEP,
  DART_Y,
  PERCH_VIEWS,
  PLANK,
  plankX,
} from '../world/hafenLayout';
import { KODEX, KODEX_TITLE } from '../world/hafenTown';
import { Fx } from '../world/fx';
import { runLedgerPuzzle } from '../puzzles/ledgerPuzzle';
import { runDartsPuzzle } from '../puzzles/dartsPuzzle';
import { BOUT_ROUND, runFencePuzzle } from '../puzzles/fencePuzzle';
import { runRiddlesPuzzle } from '../puzzles/riddlesPuzzle';
import { runDuelPuzzle } from '../puzzles/duelPuzzle';
import type { Speaker } from '../ui/dialog';
import { cheatOut, type P, type ShotOpts } from './stage';
import { BILL_NOTE, Chapter, ESPADON, MINUSBART, type ChapterHost } from './chapter';
import { PubDarts } from './pubDarts';
import { FenceBout } from './fenceBout';
import { HatChase } from './hatChase';
import { PlankDuel } from './plankDuel';
import { ShipVoyage } from './shipVoyage';

const ISLAND = loc('Piratenhafen', 'Pirate Harbour');
const PLUS_ZWEI = loc('Plus Zwei', 'Plus Two');
const PENNY = loc('Penny Pelikan', 'Penny Pelican');
const LETS_GO = loc('Los geht’s!', 'Let’s go!');
const LATER = loc('Später', 'Later');
const PRACTISE = loc('Noch mal üben', 'Practise again');
const TIP = loc('Einen Tipp, bitte', 'A tip, please');
const BYE = loc('Tschüss!', 'Bye!');

const L = hafenLocal;
/** A point at harbour-local (x, z), y metres up. */
const L3 = (x: number, y: number, z: number): THREE.Vector3 => {
  const p = L(x, z);
  return new THREE.Vector3(p.x, y, p.z);
};
/** Where Minusbart waits on the quay for the Plus Zwei to come in, looking out over the basin. */
const MB_WAIT = L(5.2, -4.6);
const MB_WAIT_YAW = 2.8;
/** Poly, Minusbart and Penny by the Pirate Code, with the bollard and Penny's chain behind them. */
const TRIO = { poly: L(-1.2, -4.6), minusbart: L(-5.9, -4.4), penny: L(-3.1, -6.0) };
const TRIO_SHOT: ShotOpts = { yaw: 0, dist: 5, height: 1, lookY: 1.2, width: 6.8 };
/** Across Penny's counter, from the terrace (low enough to look in under the awning). */
const PENNY_SHOT: ShotOpts = { yaw: -0.45, dist: 4.2, height: 0.9, lookY: 1.4, width: 4.8 };
/** Colours of the fireworks over the harbour basin. */
const ROCKETS = [
  ['#ffd34d', '#fff3b0'],
  ['#ff5d5d', '#ffd0d0'],
  ['#6fd0ff', '#e8f8ff'],
  ['#9cff7a', '#ffffff'],
  ['#d68cff', '#ffe0ff'],
];
/** A fixed camera: harbour-local position, then look point. */
type Cam = [number, number, number, number, number, number];
/** Everyone in front of the Pirate Code for the harbour party, facing the camera. */
const PARTY = { poly: L(-1.6, -4.4), penny: L(-3.4, -5.3), minusbart: L(-5.3, -4.2) };
/** The party: low on the quay, looking up past the three at the sky over the basin. */
const PARTY_SHOT: Cam = [-3.4, 2.3, 5.5, -3.4, 4.8, -14.5];
/** The party on upright screens: further back (still on the quay), more sky above the three. */
const PARTY_SHOT_TALL: Cam = [-3.4, 2.2, 9.5, -3.4, 5.2, -14.5];
/** Where the rockets burst: over the basin north-west of the Plus Zwei's masts, in view of the party shot (local x and z ranges, heights). */
const BURSTS = { x: [-13, 1], z: [-18, -28], y: [10, 15] };

const RNG = { ledger: 1, darts: 2, fence: 3, riddles: 4, duel: 5 } as const;

/** Story flags in the order the player reaches them. */
const FLAGS = ['hafenIntro', 'ledgerDone', 'dartsDone', 'fenceDone', 'licence', 'hatStolen', 'hatBack', 'duelWon', 'hafenDone'];

/** Two-shot of Poly and Minusbart by the pub. */
const MB_SHOT = { dist: 4.6, height: 1.4, lookY: 1.3, width: 5 };

/** Ip's perches, one riddle on each. */
const PERCHES = PERCH_VIEWS.length;
/** The perch where Ip can only be seen through the telescope: the fort's flagpole. */
const FORT_PERCH = 1;

/** What the quest markers and Pi's hints point to next. */
type Target = 'penny' | 'darts' | 'espadon' | 'minusbart' | 'ip' | 'scope' | 'duel' | null;

type Line = [Speaker, string, string];

/** When Poly finds Ip on a perch (the fort's flagpole: through the telescope). */
const TAUNTS: Line[][] = [
  [
    ['poly', 'Ip! Gib mir sofort meinen Hut zurück!', 'Ip! Give me back my hat right now!'],
    ['ip', 'Kraah! Bequem dein Hut ist. Ein schönes Nest er gibt!', 'Squawk! Comfy your hat is. A fine nest it makes!'],
  ],
  [
    ['poly', 'Da ist er! Ip sitzt mit meinem Hut oben auf dem Fahnenmast!', 'There he is! Ip is sitting on top of the flagpole with my hat!'],
    ['ip', 'Sehen du mich kannst? Hören du mich auch kannst!', 'See me you can? Hear me you can, too!'],
    ['poly', 'Bis hierher! Der hat eine Stimme wie ein Nebelhorn.', 'All the way over here! He’s got a voice like a foghorn.'],
  ],
  [['ip', 'Durstig du bist? Erst rechnen, dann trinken!', 'Thirsty you are? First calculate, then drink!']],
  [
    ['ip', 'Schöne Aussicht von hier oben. Dein Schiff mir gefällt!', 'A fine view from up here. Your ship, I like!'],
    ['poly', 'Das ist *mein* Schiff! Komm sofort da runter!', 'That’s *my* ship! Come down from there at once!'],
  ],
  [['ip', 'Artikel vier: Wer von der Planke fällt, verloren hat! Gut aufpassen du musst.', 'Article four: who falls off the plank, lost has! Careful you must be.']],
];

/** Ip when Poly comes back to a perch after giving up on its riddle. */
const RETAUNT: Line = ['ip', 'Zurück du bist? Noch einmal wir es versuchen!', 'Back you are? Once more we try!'];

/** Ip after a solved riddle, before he flies on to the next perch. */
const FLY_OFF: [string, string][] = [
  ['Gelöst du es hast? Glück das war! Kraah!', 'Solved it you have? Luck that was! Squawk!'],
  ['Hmpf. Richtig das ist. Doch fangen du mich nicht kannst!', 'Hmph. Right that is. But catch me you cannot!'],
  ['Schlau du bist … Schlauer ich bin!', 'Clever you are … Cleverer I am!'],
  ['Noch nicht gewonnen du hast! Kraah!', 'Won yet you have not! Squawk!'],
];

/** Where Ip went (after he flew to perch j). */
const LANDED: Line[][] = [
  [],
  [
    ['pi', 'Er fliegt zum alten Fort hinüber! Da oben kommen wir nie hin …', 'He’s flying over to the old fort! We’ll never get up there …'],
    ['poly', 'Aber am Westufer steht ein Fernrohr. Damit kann ich ihn wenigstens sehen!', 'But there’s a telescope on the west shore. With that I can at least see him!'],
  ],
  [['pi', 'Jetzt sitzt er auf dem Brunnen am Platz!', 'Now he’s sitting on the well in the square!']],
  [['pi', 'Oben im Mast der Plus Zwei! So eine Frechheit – da oben war früher *mein* Ausguck!', 'Up the mast of the Plus Two! The cheek of it – that used to be *my* lookout!']],
  [['pi', 'Jetzt hockt er am Ende der Planke. Hoffentlich fällt er nicht ins Wasser – mit deinem Hut!', 'Now he’s perched at the end of the plank. Let’s hope he doesn’t fall in – with your hat!']],
];

/** Pi's hints: where Ip sits with the hat. */
const WHERE_IP: [string, string][] = [
  ['Ip sitzt mit deinem Hut auf dem Kneipenschild. Sprich ihn an!', 'Ip is sitting on the pub sign with your hat. Talk to him!'],
  ['Ip hockt auf dem Fahnenmast des Forts. Schau durchs Fernrohr am Westufer!', 'Ip is perched on the fort’s flagpole. Look through the telescope on the west shore!'],
  ['Ip sitzt auf dem Brunnen am Platz.', 'Ip is sitting on the well in the square.'],
  ['Ip sitzt oben im Mast der Plus Zwei.', 'Ip is sitting up the mast of the Plus Two.'],
  ['Ip wartet am Ende der Planke.', 'Ip is waiting at the end of the plank.'],
];

/** Chapter 3 in Pirate Harbour: Penny's ledger, darts, Espadon's fencing school, Ip's riddles and the duel on the plank. */
export class HafenStory extends Chapter {
  readonly island = 'hafen';
  readonly name = ISLAND;
  readonly flags = FLAGS;
  private _pubDarts: PubDarts | null = null;
  private _fenceBout: FenceBout | null = null;
  private _plankDuel: PlankDuel | null = null;
  private fx: Fx | null = null;
  private readonly chase: HatChase;
  private readonly spyglass = el('div', 'spyglass hidden');
  private hotspotsReady = false;
  /** Espadon has introduced himself (once per session). */
  private metEspadon = false;
  /** Egon has complained about his wages (once per session). */
  private egonWages = false;
  /** Perches where Ip has already taunted Poly (coming back, he is briefer). */
  private readonly taunted = new Set<number>();

  constructor(game: Game, ui: UI, host: ChapterHost) {
    super(game, ui, host);
    this.chase = new HatChase(game, ui);
    ui.root.append(this.spyglass);
  }

  /** Poly's throws on the real dartboard, built on first use. */
  private get pubDarts(): PubDarts {
    return (this._pubDarts ??= new PubDarts(this.game));
  }

  /** The practice bout on Espadon's pontoon. */
  private get fenceBout(): FenceBout {
    return (this._fenceBout ??= new FenceBout(this.game));
  }

  /** The duel on the plank. */
  private get plankDuel(): PlankDuel {
    return (this._plankDuel ??= new PlankDuel(this.game));
  }

  override onSpeak(who: Speaker, on: boolean): void {
    const h = this.game.world.hafen;
    if (who === 'minusbart') h.minusbart.talking = on;
    else if (who === 'penny') h.penny.talking = on;
    else if (who === 'espadon') h.espadon.talking = on;
    else if (who === 'ip') h.ip.talking = on;
    else if (who === 'egon') this.game.world.riff.egon.talking = on;
  }

  /** Puts the harbour into the state the save describes. */
  private restoreWorld(): void {
    const { game, ui } = this;
    const w = game.world;
    w.riff.setShipName(PLUS_ZWEI);
    w.hafen.setMoored(true);
    w.hafen.setChained(!state.flag('duelWon'));
    w.riff.egon.hideAt(0);
    const hat = state.hasItem('hat');
    game.poly.setHat(hat);
    ui.dialog.polyHat = hat;
    const sabre = state.hasItem('sabre');
    w.hafen.pub.sabre.visible = !sabre;
    game.poly.setSabre(sabre ? 'belt' : 'none');
    this.minusbartHome();
    this.pennyHome();
    if (this.chasing) this.chase.placeAt(Math.min(state.progress('riddles'), PERCHES - 1));
    else this.chase.home();
  }

  /** Minusbart by the pub's corner, leaning on his barrel. */
  private minusbartHome(): void {
    const mb = this.game.world.hafen.minusbart;
    const s = HAFEN_SPOTS.minusbart;
    mb.root.position.set(s.x, PAVE_Y, s.z);
    mb.faceYaw = null;
    mb.root.rotation.y = MINUSBART_YAW;
    mb.lookTarget = null;
    mb.pose = 'rest';
  }

  /** Penny on her step behind the counter, facing the terrace. */
  private pennyHome(): void {
    const pe = this.game.world.hafen.penny;
    const s = HAFEN_SPOTS.penny;
    pe.root.position.set(s.x, PAVE_Y + PENNY_STEP, s.z);
    pe.root.rotation.y = 0;
    pe.faceYaw = null;
    pe.lookTarget = null;
  }

  toTitle(): void {
    const { game } = this;
    this.ui.hud.setVisible(false);
    this.restoreWorld();
    this.chase.home();
    game.poly.setHat(true);
    game.titleOrbit = { focus: new THREE.Vector3(HAFEN_C.x + 2, 0, HAFEN_C.z - 12), radius: 48, height: 22 };
    game.startTitle();
    const s = HAFEN_SPOTS.landing;
    game.player.teleport(s.x, s.z, Math.PI);
    game.pi.perchOn(game.poly.shoulder);
  }

  async begin(continued: boolean): Promise<void> {
    const { game, ui, st } = this;
    await ui.fade.to(1, 0.35);
    this.setupHotspots();
    this.restoreWorld();
    this.addIpHotspot();
    ui.hud.setIsland(ISLAND);
    if (!state.flag('hafenIntro')) {
      await game.run(() => this.intro());
      game.startExplore();
      return;
    }
    const nav = game.world.nav;
    const saved = state.data.pos;
    let p: P | null = saved ? { x: saved[0], z: saved[1] } : null;
    if (p && !nav.isWalkable(p.x, p.z)) p = nav.nearestWalkable(p.x, p.z, 6);
    const s = HAFEN_SPOTS.landing;
    p ??= nav.nearestWalkable(s.x, s.z, 6) ?? s;
    game.player.teleport(p.x, p.z, Math.PI);
    game.pi.perchOn(game.poly.shoulder);
    ui.hud.setVisible(true);
    this.refreshGoals();
    game.startExplore();
    st.follow(true);
    await ui.fade.to(0, 0.6);
    if (continued)
      await game.run(async () => {
        await st.say('pi', 'Willkommen zurück, Käpt’n!', 'Welcome back, Captain!');
        await this.piHint();
      });
  }

  /**
   * Debug shortcut (?debug): new game with all story flags up to `upTo` set, then optionally a puzzle from one of its
   * rounds on ("ledger2": Penny's book from its third round, "darts3": the darts final, "fence4": the practice bout,
   * "riddles3": Ip's riddle on the masthead, with the chase on), a hotspot ("penny", "kodex", …) or a scene
   * ("challenge", "duel", "ending"). Without a known flag, the chapter starts with its intro.
   */
  async dbg(upTo: string, what?: string): Promise<void> {
    const { game } = this;
    const m = /^(ledger|darts|fence|riddles)(\d)$/.exec(what ?? '');
    const need = m?.[1] === 'riddles' ? 'hatStolen' : what === 'duel' ? 'hatBack' : what === 'ending' ? 'duelWon' : null;
    const n = Math.max(FLAGS.indexOf(upTo), need ? FLAGS.indexOf(need) : -1);
    const reached = (f: string) => FLAGS.indexOf(f) <= n;
    this.ui.title.hide();
    state.newGame(4242, (d) => {
      this.host.preset('hafen', d);
      for (let i = 0; i <= n; i++) d.flags[FLAGS[i]] = true;
      const give = (it: ItemId, on: boolean) => {
        d.items = d.items.filter((x) => x !== it);
        if (on) d.items.push(it);
      };
      give('bill', reached('hafenIntro'));
      give('sabre', reached('dartsDone'));
      give('licence', reached('licence'));
      give('hat', !reached('hatStolen') || reached('hatBack'));
      if (m) d.progress[m[1]] = Number(m[2]);
    });
    if (n < 0) {
      void this.begin(false);
      return;
    }
    await this.begin(false);
    const toward = (v: P, p: P) => game.player.teleport(v.x, v.z, Math.atan2(p.x - v.x, p.z - v.z));
    if (m?.[1] === 'riddles') {
      const i = Math.min(state.progress('riddles'), PERCHES - 1);
      if (i === FORT_PERCH) toward(HAFEN_SPOTS.lookout, HAFEN_SPOTS.telescope);
      else toward(PERCH_VIEWS[i], this.chase.perchPoint(i));
      void game.run(() => (i === FORT_PERCH ? this.lookoutScope() : this.ipRiddle()));
    } else if (m?.[1] === 'ledger') {
      toward(HAFEN_SPOTS.counter, HAFEN_SPOTS.penny);
      void game.run(() => this.withPenny(() => this.runLedger(false)));
    } else if (m) {
      const k = m[1] as 'darts' | 'fence';
      void game.run({ darts: () => this.runDarts(false), fence: () => this.runFence(false) }[k]);
    } else if (what === 'challenge' || what === 'duel') {
      toward(HAFEN_SPOTS.minusbartFront, HAFEN_SPOTS.minusbart);
      void game.run(() => (what === 'duel' ? this.duel(state.flag('duelWon')) : this.challenge()));
    } else if (what === 'ending') void game.run(() => this.ending());
    else if (what) {
      const h = game.hotspots.get(what);
      if (!h) return;
      const a = h.approach ?? game.hotspots.center(h);
      toward(a, game.hotspots.center(h));
      this.st.follow(true);
      void game.useHotspot(h);
    }
  }

  /** Pulls the camera back on portrait screens so a shot keeps its subjects. */
  private framed(pos: THREE.Vector3, look: THREE.Vector3): Shot {
    if (this.game.cam.aspect < 1) pos.sub(look).multiplyScalar(1.35).add(look);
    return { pos, look };
  }

  /** Fixed camera (harbour-local); upright screens get `tall` if given, else the same shot pulled back. */
  private fixed(c: Cam, tall?: Cam): Shot {
    if (tall && this.game.cam.aspect < 1) return { pos: L3(tall[0], tall[1], tall[2]), look: L3(tall[3], tall[4], tall[5]) };
    return this.framed(L3(c[0], c[1], c[2]), L3(c[3], c[4], c[5]));
  }

  /** Poly, Minusbart and Penny in front of the Pirate Code, everyone cheating out towards the camera. */
  private stageTrio(): void {
    const { game, st } = this;
    const h = game.world.hafen;
    const { poly: p, minusbart: m, penny: q } = TRIO;
    const mid = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
    game.player.teleport(p.x, p.z, cheatOut(p, mid(m, q), TRIO_SHOT.yaw ?? 0));
    const mb = h.minusbart;
    mb.root.position.set(m.x, PAVE_Y, m.z);
    mb.faceYaw = mb.root.rotation.y = cheatOut(m, mid(p, q), TRIO_SHOT.yaw ?? 0);
    mb.pose = 'rest';
    const pe = h.penny;
    pe.root.position.set(q.x, PAVE_Y, q.z);
    pe.faceYaw = pe.root.rotation.y = cheatOut(q, mid(p, m), TRIO_SHOT.yaw ?? 0);
    const head = st.polyHead();
    mb.lookTarget = head;
    pe.lookTarget = head;
    game.poly.lookTarget = pe.head.getWorldPosition(new THREE.Vector3());
    st.shot([p, m, q], TRIO_SHOT, true);
  }

  // ---------- intro: the Plus Zwei comes into Pirate Harbour ----------

  private async intro(): Promise<void> {
    const { game, ui, st } = this;
    const { world, poly, pi } = game;
    const h = world.hafen;
    const mb = h.minusbart;
    const pe = h.penny;
    ui.hud.setVisible(false);
    poly.setHat(true);
    ui.dialog.polyHat = true;
    h.setMoored(false);
    // Minusbart waits on the quay, arms akimbo, watching his old ship come in
    mb.root.position.set(MB_WAIT.x, PAVE_Y, MB_WAIT.z);
    mb.faceYaw = mb.root.rotation.y = MB_WAIT_YAW;
    mb.lookTarget = new THREE.Vector3(MOORING.x + 3, 3, MOORING.z);
    mb.pose = 'akimbo';
    pi.perchOn(poly.shoulder);
    const voyage = new ShipVoyage(game, APPROACH);
    voyage.place(0);
    game.cam.setShot(this.fixed([58, 14, -10, 5, 2, -18]), true);
    const sail = voyage.sailTo(voyage.route.total, 2.4);
    await ui.fade.to(0, 1);
    await st.say(
      'narrator',
      'Der Piratenhafen: Kneipe, Kodex und Kanonen. Früher oder später legt hier jeder Pirat der Karibik an.',
      'Pirate Harbour: pub, Code and cannons. Sooner or later, every pirate in the Caribbean drops anchor here.',
    );
    await st.say('narrator', 'Und mitten hinein segelt – diesmal ganz ohne Wackeln – die *Plus Zwei*.', 'And sailing right into it – without a wobble this time – comes the *Plus Two*.');

    // past Minusbart's new ship, at anchor in the basin (the camera keeps both sterns, and both names, in view;
    // upright screens only have room for the Minus Drei's)
    const ship = world.riff.ship.position;
    const stern = L(27.5, -28.5);
    const look = new THREE.Vector3();
    game.cam.setShot(
      () => this.framed(L3(36, 4.5, -30), look.set(ship.x, 3, ship.z).lerp(new THREE.Vector3(stern.x, 3, stern.z), game.cam.aspect < 1 ? 0.85 : 0.5)),
      false,
      1.2,
    );
    await st.say('pi', 'Sieh mal, da vor Anker: die *Minus Drei*!', 'Look, at anchor over there: the *Minus Three*!');
    await st.say(
      'poly',
      'Minus Eins, Minus Zwei, Minus Drei … Der zählt seine Schiffe wohl auch rückwärts.',
      'Minus One, Minus Two, Minus Three … He even counts his ships backwards.',
    );
    await sail;

    // alongside the quay – and somebody is waiting there
    poly.lookTarget = mb.head.getWorldPosition(new THREE.Vector3());
    mb.lookTarget = st.polyHead();
    // from the Plus Zwei's stern (not pulled back on upright screens: that would put the camera inside it)
    const close: Cam = [7.4, 3.9, -8.8, 5.2, 2.4, -4.6];
    await st.cut(() => game.cam.setShot(this.fixed(close, close), true), 0.3, 0.35);
    await st.say('pi', 'Oh nein. Da am Kai – ein *langer Bart* …', 'Oh no. There on the quay – a *long beard* …');
    game.cam.setShot(this.fixed([4.6, 5, -1.8, 7.6, 4.8, -11.5]), true);
    await st.say('poly', 'Madame Oktavia hatte recht: Käpt’n Minusbart! Und er wartet auf *uns*.', 'Madame Oktavia was right: Captain Minusbeard! And he’s waiting for *us*.');
    const s = HAFEN_SPOTS.landing;
    await voyage.disembark(new THREE.Vector3(s.x, world.groundHeight(s.x, s.z), s.z));
    h.setMoored(true);

    const p = game.player.pos;
    const yaw = st.sideShot(MB_WAIT, MB_SHOT);
    mb.faceYaw = cheatOut(MB_WAIT, { x: p.x, z: p.z }, yaw);
    mb.lookTarget = st.polyHead();
    poly.lookTarget = mb.head.getWorldPosition(new THREE.Vector3());
    mb.pose = 'rest';
    await st.say('minusbart', 'Meine gute alte *Minus Zwei*! Und mein Papagei Pi!', 'My good old *Minus Two*! And my parrot Pi!');
    await st.say('pi', '*Ex*-Papagei. Und das Schiff heißt jetzt *Plus Zwei*.', '*Ex*-parrot. And the ship is called the *Plus Two* now.');
    void mb.laugh();
    await st.say(
      'minusbart',
      'Hahaha! Ich hab sowieso einen neuen Papagei. Viel klüger als du. Darf ich vorstellen: *Ip*!',
      'Hahaha! I’ve got a new parrot anyway. Much cleverer than you. May I introduce: *Ip*!',
    );
    await st.say('ip', 'Kraah! Ip ich heiße. Pi rückwärts das ist. Viel besser ich bin!', 'Squawk! Ip my name is. Pi backwards that is. Much better I am!');
    await st.say('pi', 'Ein Papagei, der rückwärts denkt. Na, der passt ja zu dir.', 'A parrot who thinks backwards. Well, he suits you perfectly.');
    await st.say('poly', 'Was willst du von uns, Minusbart?', 'What do you want from us, Minusbeard?');
    mb.pose = 'point';
    await st.say(
      'minusbart',
      'Mein Segel, mein Hut, meine Kanonenkugeln, meine Seekarte, mein Schiff – alles hast du dir unter den Nagel gerissen! Hier ist die *Rechnung*!',
      'My sail, my hat, my cannonballs, my sea chart, my ship – you’ve grabbed the lot! Here’s the *bill*!',
    );
    mb.pose = 'akimbo';
    state.addItem('bill');
    await ui.modals.itemFound('bill', loc('Erhalten!', 'Received!'));
    await ui.dialog.say('note', BILL_NOTE, { sig: tr(MINUSBART) });
    await st.say('pi', 'Fünf Schulden – und als Summe ein *Plus*? Da stimmt doch was nicht!', 'Five debts – and a *plus* as the total? Something’s not right here!');
    await st.say('poly', 'Ich zahle gar nichts! Die Rechnung stimmt hinten und vorne nicht.', 'I’m not paying a thing! That bill doesn’t add up at all.');
    void mb.stomp();
    await st.say('minusbart', 'Dann hol ich mir eben mein Schiff zurück!', 'Then I’ll just take my ship back!');
    await st.say('penny', 'Moment, ihr zwei!', 'Hold it, you two!');

    // Penny chains the Plus Zwei to the bollard: the Pirate Code
    await st.cut(() => this.stageTrio());
    void pe.flap();
    await st.say(
      'penny',
      'Ich bin Penny Pelikan, die Wirtin der Hafenkneipe. Und ich führe das *Schuldbuch* des Hafens.',
      'I’m Penny Pelican, landlady of the harbour pub. And I keep the harbour’s *book of debts*.',
    );
    await st.say(
      'penny',
      'Hier gilt der *Piratenkodex*. Artikel eins: *Wer Schulden hat, segelt nicht.* Bis die Rechnung geklärt ist, bleibt das Schiff hier.',
      'The *Pirate Code* applies here. Article one: *debtors do not sail.* Until that bill is settled, the ship stays here.',
    );
    await this.pennyChain(true);
    await st.say('poly', 'He! Und wem gehört dann das Schiff?', 'Hey! So who does the ship belong to, then?');
    await st.say('penny', 'Artikel zwei: *Streit um ein Schiff entscheidet das Rechenfechten.*', 'Article two: *a quarrel over a ship is settled by maths fencing.*');
    mb.pose = 'point';
    void mb.laugh();
    await st.say('minusbart', 'Rechenfechten! Hahaha! Sehr gern – sobald du einen *Säbel* hast, Zyklop!', 'Maths fencing! Hahaha! With pleasure – as soon as you’ve got a *sabre*, cyclops!');
    mb.pose = 'rest';
    await st.say('pi', 'Das wird ein langer Tag.', 'This is going to be a long day.');
    await st.say(
      'penny',
      'Komm nachher an meine Theke, Schätzchen. Dann prüfen wir die Rechnung – in meinem Schuldbuch.',
      'Come to my counter later, darling. Then we’ll check that bill – in my book of debts.',
    );
    await st.cut(() => {
      this.pennyHome();
      this.minusbartHome();
      poly.lookTarget = null;
      st.follow(true);
    });

    if (IS_TOUCH)
      await st.say(
        'pi',
        'Zur Erinnerung: Tipp irgendwohin, dann läufst du dorthin. Tippst du auf Leute oder Dinge, redest du mit ihnen oder schaust sie dir an.',
        'Just a reminder: tap somewhere and you’ll walk there. Tap people or things to talk to them or take a look.',
      );
    else
      await st.say(
        'pi',
        'Zur Erinnerung: Laufen mit *W A S D*, den Pfeiltasten oder per Klick. Mit *E* oder einem Klick redest du mit Leuten und schaust dir Dinge an.',
        'Just a reminder: walk with *W A S D*, the arrow keys or a click. Press *E* or click to talk to people and look at things.',
      );
    if (IS_TOUCH)
      await st.say(
        'pi',
        'Und wisch mal mit einem Finger: Dann dreht sich die Sicht, und du siehst die hübschen Häuser hier auch von vorne!',
        'And try swiping with one finger: the view turns, so you can see the pretty houses here from the front too!',
      );
    else
      await st.say(
        'pi',
        'Und zieh mal mit gedrückter Maustaste oder drück die Tasten *,* und *.* – dann dreht sich die Sicht, und du siehst die hübschen Häuser hier auch von vorne!',
        'And try dragging with the mouse button held, or the *,* and *.* keys – the view turns, so you can see the pretty houses here from the front too!',
      );
    state.setFlag('hafenIntro');
    ui.hud.setVisible(true);
    this.refreshGoals();
    if (IS_TOUCH)
      await st.say(
        'pi',
        'Oben links stehen unsere Ziele. Und wenn du nicht weiterweißt: Tipp oben rechts auf mich!',
        'Our goals are top left. And if you get stuck: tap me in the top right corner!',
      );
    else
      await st.say(
        'pi',
        'Oben links stehen unsere Ziele. Und wenn du nicht weiterweißt: Klick oben rechts auf mich oder drück *H*!',
        'Our goals are top left. And if you get stuck: click me in the top right corner or press *H*!',
      );
    st.follow();
  }

  /** Penny turns to the bollard and locks (or unlocks) her chain on the Plus Zwei's bow, then turns back to Poly. */
  private async pennyChain(on: boolean): Promise<void> {
    const { game, st } = this;
    const pe = game.world.hafen.penny;
    const b = HAFEN_SPOTS.bollard;
    const at = pe.root.position;
    const back = pe.faceYaw;
    pe.faceYaw = Math.atan2(b.x - at.x, b.z - at.z);
    pe.lookTarget = new THREE.Vector3(b.x, PAVE_Y + 0.3, b.z);
    await wait(0.45);
    await pe.peck();
    game.world.hafen.setChained(on);
    audio.clank();
    await wait(0.35);
    pe.faceYaw = back;
    pe.lookTarget = st.polyHead();
  }

  private async runLedger(practice: boolean): Promise<void> {
    const res = await runLedgerPuzzle(this.ctx, {
      rng: this.rng(RNG.ledger),
      startRound: practice ? 0 : state.progress('ledger'),
      onProgress: practice ? undefined : (n) => state.setProgress('ledger', n),
    });
    if (!practice && res.done) {
      state.setFlag('ledgerDone');
      this.refreshGoals();
      await this.billChecked();
    }
  }

  /** Penny's book is in order: now she checks Minusbart's bill – and points Poly to the sabre over her dartboard. */
  private async billChecked(): Promise<void> {
    const { game, ui, st } = this;
    const pe = game.world.hafen.penny;
    ui.hud.setVisible(false);
    this.pennyShot();
    await st.say('penny', 'So, Schätzchen – mein Buch stimmt wieder. Und jetzt zu Minusbarts Rechnung.', 'There, darling – my book adds up again. And now for Minusbeard’s bill.');
    void pe.peck();
    await st.say(
      'penny',
      'Fünf Posten, alles Schulden: −12, −20, −15, −8 und −45. Zusammen sind das *−100* Gold – nicht +100!',
      'Five items, all of them debts: −12, −20, −15, −8 and −45. Together that makes *−100* gold – not +100!',
    );
    await st.say(
      'pi',
      'Und wer *−100* Gold schuldet, der schuldet gar nichts – im Gegenteil! Nach seiner eigenen Rechnung schuldet Minusbart *dir* 100 Gold.',
      'And whoever owes *−100* gold owes nothing at all – quite the opposite! By his own bill, Minusbeard owes *you* 100 gold.',
    );
    await st.say(
      'poly',
      'Segel und Hut hat er mir sowieso geschenkt – an den *ehrlichen Finder*. Das steht in seiner Flaschenpost!',
      'And he gave me the sail and the hat anyway – to the *honest finder*. It says so in his message in a bottle!',
    );
    void pe.nod();
    await st.say(
      'penny',
      'Dann ist die Sache klar: *Du* hast keine Schulden. Aber Minusbart steht bei mir tiefer in der Kreide als jeder andere Gast.',
      'Then that’s settled: *you* have no debts. But Minusbeard owes me more than any other guest.',
    );
    await st.say('poly', 'Dann kann ich jetzt mit meiner *Plus Zwei* lossegeln?', 'So can I sail off in my *Plus Two* now?');
    await st.say(
      'penny',
      'Nicht so schnell. Minusbart sagt immer noch, sie gehört *ihm*. Und nach Artikel zwei entscheidet das ein *Rechenfechten*.',
      'Not so fast. Minusbeard still says she’s *his*. And under article two, that’s settled by *maths fencing*.',
    );
    await st.say('poly', 'Aber ich habe doch gar keinen Säbel!', 'But I haven’t even got a sabre!');
    void pe.point(1);
    await st.say(
      'penny',
      'Siehst du den Säbel über meiner Dartscheibe? Den hat Minusbart bei mir *verpfändet*. Und heute ist Darts-Turnier – der Säbel ist der *Hauptpreis*.',
      'See the sabre above my dartboard? Minusbeard *pawned* it with me. And today there’s a darts tournament – the sabre is the *top prize*.',
    );
    await st.say('pi', 'Darts? Na dann – ab an die Scheibe, Großer!', 'Darts? Well then – off to the board, big fella!');
  }

  /** Poly at Penny's counter, both turned towards the camera on the terrace. */
  private pennyShot(snap = false): void {
    const { game, st } = this;
    const pe = game.world.hafen.penny;
    const at = HAFEN_SPOTS.penny;
    const p = game.player.pos;
    const yaw = PENNY_SHOT.yaw ?? 0;
    game.player.faceAngle(cheatOut(p, at, yaw));
    pe.faceYaw = cheatOut(at, p, yaw);
    pe.lookTarget = st.polyHead();
    game.poly.lookTarget = pe.head.getWorldPosition(new THREE.Vector3());
    st.shot([{ x: p.x, z: p.z }, at], PENNY_SHOT, snap);
  }

  /** A talk at Penny's counter. */
  private async withPenny(fn: () => Promise<void>): Promise<void> {
    const { game, ui, st } = this;
    const pe = game.world.hafen.penny;
    ui.hud.setVisible(false);
    this.pennyShot();
    try {
      await fn();
    } finally {
      pe.lookTarget = null;
      pe.faceYaw = 0;
      game.poly.lookTarget = null;
      st.follow();
      ui.hud.setVisible(true);
    }
  }

  /** Penny behind her counter: her book of debts until Minusbart's bill is checked, then practice and tips. */
  private async penny(): Promise<void> {
    const { st } = this;
    const pe = this.game.world.hafen.penny;
    if (!state.flag('ledgerDone')) {
      let c: number;
      if (state.progress('ledger') === 0) {
        await st.say('penny', 'Na, Schätzchen? Zeig mal her, diese Rechnung.', 'Well, darling? Let’s have a look at that bill.');
        await st.say('poly', 'Minusbart sagt, ich schulde ihm −100 Gold.', 'Minusbeard says I owe him −100 gold.');
        void pe.peck();
        c = await st.ask(
          'penny',
          'Rechnen mit Schulden ist mein Geschäft. Aber zuerst muss mein eigenes *Schuldbuch* wieder stimmen. Hilfst du mir dabei?',
          'Reckoning with debts is my business. But first my own *book of debts* has to add up again. Will you help me with it?',
          [LETS_GO, LATER],
        );
      } else c = await st.ask('penny', 'Machen wir mit meinem Schuldbuch weiter, Schätzchen?', 'Shall we carry on with my book of debts, darling?', [LETS_GO, LATER]);
      if (c === 0) await this.runLedger(false);
      else await st.say('penny', 'Ich bin hier, Schätzchen. Wie immer.', 'I’m right here, darling. As always.');
      return;
    }
    const c = await st.ask('penny', 'Na, Schätzchen? Was darf’s sein?', 'Well, darling? What’ll it be?', [loc('Im Schuldbuch üben', 'Practise with the book'), TIP, BYE]);
    if (c === 0) await this.runLedger(true);
    else if (c === 1) {
      await st.say('penny', 'Frag deinen Papagei, Schätzchen. Der weiß alles – behauptet er.', 'Ask your parrot, darling. He knows everything – or so he claims.');
      await this.piHint();
    } else await st.say('penny', 'Bis später, Schätzchen!', 'See you later, darling!');
  }

  /**
   * Darts in the pub, at the throw line with the real board in view; winning the final takes the sabre off the wall.
   * Without `cut`, Poly is already at the throw line (from the dartboard's hotspot) and the camera just moves over.
   */
  private async runDarts(practice: boolean, cut = true): Promise<void> {
    const { game, st } = this;
    const darts = this.pubDarts;
    const place = (snap: boolean) => {
      darts.toOche();
      game.cam.setShot(() => darts.shot(), snap);
    };
    if (cut) await st.cut(() => place(true));
    else place(false);
    const res = await runDartsPuzzle(this.ctx, {
      rng: this.rng(RNG.darts),
      startRound: practice ? 0 : state.progress('darts'),
      onProgress: practice ? undefined : (n) => state.setProgress('darts', n),
      scene: darts,
    });
    if (!practice && res.done) {
      state.setFlag('dartsDone');
      state.addItem('sabre');
      game.world.hafen.pub.sabre.visible = false;
      game.poly.setSabre('belt');
      this.refreshGoals();
      this.ui.hud.setVisible(false);
      await this.ui.modals.itemFound('sabre', loc('Gewonnen!', 'Won!'));
      await st.say('minusbart', 'Mein schöner Säbel! Grrr … Gewonnen ist gewonnen.', 'My beautiful sabre! Grrr … A win is a win.');
      await st.say('poly', 'Ein echter Säbel! Jetzt kann ich gegen Minusbart fechten!', 'A real sabre! Now I can fence against Minusbeard!');
      await st.say(
        'pi',
        'Damit *herumfuchteln* kannst du. *Fechten* lernst du bei Maestro Espadon – an seinem Steg im Osten des Hafens.',
        'You can *wave it about*. *Fencing* you learn from Maestro Espadon – at his pontoon in the east of the harbour.',
      );
    }
    st.follow();
    this.ui.hud.setVisible(true);
  }

  /**
   * Espadon's fencing school on his pontoon: four lessons on terms, then a practice bout with the panel docked
   * at the bottom. Passing earns the fencing licence, which Minusbart has to accept for a duel.
   */
  private async runFence(practice: boolean, cut = true): Promise<void> {
    const { game, ui, st } = this;
    const bout = this.fenceBout;
    const place = (snap: boolean) => {
      bout.toPontoon();
      game.cam.setShot(() => bout.shot(), snap);
    };
    if (cut) await st.cut(() => place(true));
    else place(false);
    const res = await runFencePuzzle(this.ctx, {
      rng: this.rng(RNG.fence),
      startRound: practice ? 0 : state.progress('fence'),
      onProgress: practice ? undefined : (n) => state.setProgress('fence', n),
      scene: bout,
      before: async (r) => {
        if (r !== BOUT_ROUND) return;
        await st.say(
          'espadon',
          'Genug Theorie, mon ami! Jetzt ein *Übungsgefecht*. Ich greife an – mit *Worten*. Du parierst mit der richtigen *Antwort*.',
          'Enough theory, mon ami! Now a *practice bout*. I attack – with *words*. You parry with the right *comeback*.',
        );
        await bout.enGarde();
        await st.say('espadon', 'En garde!', 'En garde!');
      },
      after: async (r) => {
        if (r !== BOUT_ROUND) return;
        bout.dock(null);
        audio.fanfare();
        void game.poly.celebrate();
        await game.world.hafen.espadon.bow();
        await st.say('espadon', 'Magnifique! Du fichtst mit dem Kopf – so soll es sein.', 'Magnifique! You fence with your head – as it should be.');
      },
    });
    bout.end();
    ui.hud.setVisible(false);
    if (!practice && res.done) {
      state.setFlag('fenceDone');
      await st.say(
        'espadon',
        'Hiermit erhältst du meine *Fechtlizenz*. Kein ehrbarer Pirat darf ein Duell mit dir ablehnen – nicht einmal Minusbart!',
        'I hereby grant you my *fencing licence*. No honourable pirate may refuse you a duel – not even Minusbeard!',
      );
      state.setFlag('licence');
      state.addItem('licence');
      await ui.modals.itemFound('licence');
      this.refreshGoals();
      await st.say(
        'pi',
        'Säbel *und* Fechtlizenz! Jetzt fordere Minusbart zum Duell – er lehnt an der Ecke von Pennys Kneipe.',
        'A sabre *and* a fencing licence! Now challenge Minusbeard to a duel – he’s leaning on the corner of Penny’s pub.',
      );
    }
    st.follow();
    ui.hud.setVisible(true);
  }

  // ---------- hotspots ----------

  /** Adds a hotspot that only works in Pirate Harbour. */
  private add(def: HotspotDef): void {
    this.game.hotspots.add({ ...def, enabled: () => this.game.world.island === 'hafen' && (def.enabled?.() ?? true) });
  }

  /** Quest marker while exploring, when the next thing to do is one of `ts`. */
  private marker(...ts: Target[]): () => boolean {
    return () => this.started && this.game.mode === 'explore' && ts.includes(this.target());
  }

  private setupHotspots(): void {
    if (this.hotspotsReady) return;
    this.hotspotsReady = true;
    const sp = HAFEN_SPOTS;
    this.add({
      id: 'penny',
      label: PENNY,
      ...sp.penny,
      y: PAVE_Y + PENNY_STEP,
      radius: 0.7,
      height: 2.1,
      approach: sp.counter,
      reach: 3.2,
      marker: this.marker('penny'),
      use: () => this.withPenny(() => this.penny()),
    });
    this.add({
      id: 'darts',
      label: loc('Dartscheibe', 'Dartboard'),
      ...sp.dartboard,
      y: PAVE_Y + DART_Y - 0.5,
      radius: 0.55,
      height: 1,
      approach: sp.oche,
      reach: 4,
      marker: this.marker('darts'),
      use: () => this.darts(),
    });
    this.add({
      id: 'espadon',
      label: ESPADON,
      ...sp.espadon,
      radius: 1,
      height: 1.8,
      approach: sp.pontoonFront,
      reach: 3.6,
      marker: this.marker('espadon'),
      use: () => this.espadon(),
    });
    this.add({
      id: 'minusbart',
      label: MINUSBART,
      ...sp.minusbart,
      radius: 0.7,
      height: 2.4,
      approach: sp.minusbartFront,
      marker: this.marker('minusbart', 'duel'),
      use: () => this.minusbart(),
    });
    this.add({
      id: 'kodex',
      label: KODEX_TITLE,
      ...sp.kodex,
      radius: 0.6,
      height: 2.2,
      approach: sp.kodexFront,
      use: () => this.kodex(),
    });
    this.add({
      id: 'ship',
      label: PLUS_ZWEI,
      x: MOORING.x,
      z: MOORING.z,
      radius: 2.2,
      height: 5,
      approach: sp.shipFront,
      reach: 5.6,
      enabled: () => !this.chasing,
      use: () => this.ship(),
    });
    this.add({
      id: 'plank',
      label: loc('Planke', 'Plank'),
      x: plankX(PLANK.first),
      z: PLANK.z,
      y: PLANK.y,
      radius: 0.8,
      height: 0.8,
      approach: sp.plankFront,
      enabled: () => !this.chasing,
      use: () => this.plank(),
    });
    this.add({
      id: 'lookoutScope',
      label: loc('Fernrohr', 'Telescope'),
      ...sp.telescope,
      radius: 0.6,
      height: 1.8,
      approach: sp.lookout,
      marker: this.marker('scope'),
      use: () => this.lookoutScope(),
    });
  }

  /** Ip's hotspot moves with him from perch to perch (on the fort's flagpole he is out of reach). */
  private addIpHotspot(): void {
    const i = Math.min(state.progress('riddles'), PERCHES - 1);
    const a = this.game.world.hafen.perches[i];
    const p = a.getWorldPosition(new THREE.Vector3());
    const v = PERCH_VIEWS[i];
    this.add({
      id: 'ip',
      label: loc('Ip', 'Ip'),
      x: p.x,
      z: p.z,
      y: p.y,
      follow: a,
      radius: 0.9,
      height: 1.4,
      approach: v,
      reach: Math.hypot(p.x - v.x, p.z - v.z) + 2,
      enabled: () => this.chasing && i !== FORT_PERCH,
      marker: this.marker('ip'),
      use: () => this.ipRiddle(),
    });
  }

  private target(): Target {
    if (!state.flag('ledgerDone')) return 'penny';
    if (!state.flag('dartsDone')) return 'darts';
    if (!state.flag('licence')) return 'espadon';
    if (!state.flag('hatStolen')) return 'minusbart';
    if (!state.flag('hatBack')) return state.progress('riddles') === FORT_PERCH ? 'scope' : 'ip';
    if (!state.flag('duelWon')) return 'duel';
    return null;
  }

  /** The dartboard in Penny's pub, with Minusbart's pawned sabre above it: the prize of today's tournament. */
  private async darts(): Promise<void> {
    const { game, ui, st } = this;
    const pe = game.world.hafen.penny;
    ui.hud.setVisible(false);
    this.pubDarts.toOche();
    game.cam.setShot(() => this.pubDarts.shot());
    pe.lookTarget = st.polyHead();
    try {
      if (!state.flag('ledgerDone')) {
        game.poly.lookTarget = game.world.hafen.pub.sabre.getWorldPosition(new THREE.Vector3());
        await st.say('poly', 'Eine Dartscheibe – und darüber hängt ein echter Säbel!', 'A dartboard – with a real sabre hanging above it!');
        await st.say('pi', 'Erst die Rechnung, Großer. Penny wartet an ihrer Theke.', 'The bill first, big fella. Penny’s waiting at her counter.');
        return;
      }
      if (!state.flag('dartsDone')) {
        const c = await st.ask(
          'penny',
          state.progress('darts') === 0
            ? 'Mitspielen, Schätzchen? Wer das Turnier gewinnt, bekommt den Säbel!'
            : 'Weiter im Turnier, Schätzchen? Der Säbel wartet!',
          state.progress('darts') === 0 ? 'Want to play, darling? Whoever wins the tournament gets the sabre!' : 'On with the tournament, darling? The sabre is waiting!',
          [LETS_GO, LATER],
        );
        if (c === 0) await this.runDarts(false, false);
        return;
      }
      const c = await st.ask('penny', 'Noch eine Runde, Schätzchen?', 'Another round, darling?', [PRACTISE, BYE]);
      if (c === 0) await this.runDarts(true, false);
    } finally {
      pe.lookTarget = null;
      game.poly.lookTarget = null;
      st.follow();
      ui.hud.setVisible(true);
    }
  }

  /** Maestro Espadon in front of his pontoon: lessons for anyone with a sabre, then practice. */
  private async espadon(): Promise<void> {
    const { game, ui, st } = this;
    const bout = this.fenceBout;
    ui.hud.setVisible(false);
    bout.toPontoon();
    game.cam.setShot(() => bout.shot());
    try {
      const hello = !this.metEspadon;
      this.metEspadon = true;
      if (hello) await st.say('espadon', 'Bonjour! Maestro Espadon, Fechtmeister – zu Diensten.', 'Bonjour! Maestro Espadon, fencing master – at your service.');
      if (!state.flag('dartsDone')) {
        await st.say('poly', 'Ich muss fechten lernen! Minusbart will um mein Schiff rechenfechten.', 'I have to learn to fence! Minusbeard wants a maths duel for my ship.');
        await st.say('espadon', 'Mit bloßen Händen? Non, non – ohne Säbel keine Lektion. Désolé!', 'With your bare hands? Non, non – no sabre, no lesson. Désolé!');
        await this.piHint();
        return;
      }
      if (!state.flag('licence')) {
        const first = state.progress('fence') === 0;
        const c = await st.ask(
          'espadon',
          first ? 'Ah, ein Säbel! Mal sehen, ob du ihn auch führen kannst. Bereit für deine erste Lektion?' : 'Da bist du ja wieder, mon ami! Machen wir weiter?',
          first ? 'Ah, a sabre! Let us see if you can handle it. Ready for your first lesson?' : 'There you are again, mon ami! Shall we continue?',
          [LETS_GO, LATER],
        );
        if (c === 0) await this.runFence(false, false);
        else await st.say('espadon', 'À bientôt, mon ami!', 'À bientôt, mon ami!');
        return;
      }
      const c = await st.ask('espadon', 'Eine Lektion zur Übung, mon ami?', 'A lesson for practice, mon ami?', [PRACTISE, TIP, BYE]);
      if (c === 0) await this.runFence(true, false);
      else if (c === 1) {
        await st.say('espadon', 'Frag deinen gefiederten Freund!', 'Ask your feathered friend!');
        await this.piHint();
      } else await st.say('espadon', 'À bientôt, mon ami!', 'À bientôt, mon ami!');
    } finally {
      st.follow();
      ui.hud.setVisible(true);
    }
  }

  /** The Pirate Code on its board by the quay. */
  private async kodex(): Promise<void> {
    const { game, ui, st } = this;
    ui.hud.setVisible(false);
    const k = HAFEN_SPOTS.kodex;
    game.poly.lookTarget = new THREE.Vector3(k.x, PAVE_Y + 1.65, k.z);
    game.cam.setShot(this.fixed([-1.6, 3.3, -1.6, -4.5, 2.55, -5.75]));
    try {
      const text = (l: Lang) => [KODEX_TITLE[l].toUpperCase(), ...KODEX.map((a, i) => `*${['I', 'II', 'III', 'IV'][i]}.* ${a[l]}`)].join('\n\n');
      await ui.dialog.say('note', loc(text('de'), text('en')), { sig: tr(loc('Die Bruderschaft der Küste', 'The Brethren of the Coast')) });
      if (state.flag('duelWon'))
        await st.say('pi', 'Artikel vier hat Minusbart am eigenen Leib erfahren. Ziemlich nass sogar.', 'Minusbeard learned article four the hard way. Quite a wet way, too.');
      else await st.say('pi', 'Der Kodex gilt für alle Piraten – auch für Minusbart. Das ist unsere Chance!', 'The Code applies to every pirate – Minusbeard included. That’s our chance!');
    } finally {
      game.poly.lookTarget = null;
      st.follow();
      ui.hud.setVisible(true);
    }
  }

  /** The Plus Zwei at her mooring with Egon at the cannons – on Penny's chain until the duel is won. */
  private async ship(): Promise<void> {
    const { game, ui, st } = this;
    const egon = game.world.riff.egon;
    const e = egon.root.position;
    const p = game.player.pos;
    ui.hud.setVisible(false);
    // high enough to see Egon on deck between the cannons
    const yaw = 0.2;
    game.player.faceAngle(cheatOut(p, e, yaw));
    st.shot([{ x: p.x, z: p.z }, { x: e.x, z: e.z }], { yaw, dist: 5, height: 3, lookY: 2 });
    game.poly.lookTarget = new THREE.Vector3(e.x, e.y + 0.8, e.z);
    egon.lookTarget = st.polyHead();
    try {
      if (state.flag('duelWon')) {
        await st.say('poly', 'Die *Plus Zwei* – endlich ganz allein meine!', 'The *Plus Two* – all mine at last!');
        await st.say('egon', 'Unsere. Sie gehört *uns*.', 'Ours. She belongs to *us*.');
        await st.say('pi', 'Bald geht’s weiter – zur Insel, wo sich alles vervielfacht!', 'Soon we’re off again – to the island where everything multiplies!');
        return;
      }
      await st.say('poly', 'Meine *Plus Zwei* – an Pennys Kette. Und was für ein Vorhängeschloss!', 'My *Plus Two* – on Penny’s chain. And what a padlock!');
      await st.say('egon', 'Keine Sorge. Ich pass hier auf. Vor allem auf die Kanonen.', 'Don’t worry. I’m keeping watch. Especially over the cannons.');
      if (this.egonWages) return;
      this.egonWages = true;
      await st.say(
        'egon',
        'Minusbart schuldet mir übrigens noch Lohn. Zwölf Jahre Tauchen – kein einziges Goldstück.',
        'Minusbeard still owes me wages, by the way. Twelve years of diving – not a single gold coin.',
      );
      await st.say('pi', 'Dann stell dich bei Penny hinten an. Ganz hinten.', 'Then join the queue at Penny’s. Right at the back.');
    } finally {
      game.poly.lookTarget = null;
      egon.lookTarget = null;
      st.follow();
      ui.hud.setVisible(true);
    }
  }

  /** "The plank" on the quay's east corner, its boards numbered like a number line. */
  private async plank(): Promise<void> {
    const { game, ui, st } = this;
    ui.hud.setVisible(false);
    game.cam.setShot(this.fixed([27.5, 4.6, 4.5, 28.2, 0.8, -2.5]));
    // an upright screen only fits half the plank: the second line pans along to its far end
    const pan = () => {
      if (game.cam.aspect < 1) game.cam.setShot(this.fixed([32.7, 4.6, 4.5, 33.4, 0.8, -2.5]), false, 1.6);
    };
    try {
      if (state.flag('duelWon')) {
        await st.say('poly', 'Hier ist Minusbart baden gegangen.', 'This is where Minusbeard went for a swim.');
        pan();
        await st.say('pi', 'Platsch! Ich höre es immer noch. Herrlich.', 'Splash! I can still hear it. Lovely.');
        return;
      }
      await st.say(
        'poly',
        'Eine lange, schmale Planke über dem Wasser. Die Bretter sind nummeriert: −3, −2, −1, 0, 1, 2, 3, 4.',
        'A long, narrow plank over the water. The boards are numbered: −3, −2, −1, 0, 1, 2, 3, 4.',
      );
      pan();
      await st.say(
        'pi',
        'Wie ein Zahlenstrahl! Hier wird nach Artikel vier gefochten: *Wer von der Planke fällt, hat verloren.*',
        'Like a number line! Duels here go by article four: *whoever falls off the plank loses.*',
      );
    } finally {
      st.follow();
      ui.hud.setVisible(true);
    }
  }

  // ---------- Minusbart ----------

  /** A talk with Minusbart by the pub's corner: side-on, both turned towards the camera. */
  private async withMinusbart(fn: () => Promise<void>): Promise<void> {
    const { game, ui, st } = this;
    const mb = game.world.hafen.minusbart;
    const at = HAFEN_SPOTS.minusbart;
    ui.hud.setVisible(false);
    const yaw = st.sideShot(at, MB_SHOT);
    const p = game.player.pos;
    mb.faceYaw = cheatOut(at, { x: p.x, z: p.z }, yaw);
    mb.lookTarget = st.polyHead();
    game.poly.lookTarget = mb.head.getWorldPosition(new THREE.Vector3());
    try {
      await fn();
    } finally {
      mb.lookTarget = null;
      mb.faceYaw = MINUSBART_YAW;
      mb.pose = 'rest';
      game.poly.lookTarget = null;
      st.follow();
      ui.hud.setVisible(true);
    }
  }

  /** Minusbart by the pub: what he says depends on how far Poly has come. */
  private async minusbart(): Promise<void> {
    const { ui, st } = this;
    const mb = this.game.world.hafen.minusbart;
    if (state.flag('licence') && !state.flag('hatStolen')) {
      await this.challenge();
      return;
    }
    let duel = false;
    let practice = false;
    await this.withMinusbart(async () => {
      if (!state.flag('licence')) {
        mb.pose = 'akimbo';
        await st.say(
          'minusbart',
          'Was glotzt du so, Zyklop? Erst zahlst du deine Rechnung. Dann reden wir weiter.',
          'What are you gawping at, cyclops? First you pay your bill. Then we talk.',
        );
      } else if (!state.flag('hatBack')) {
        void mb.laugh();
        await st.say('minusbart', 'Ohne Hut kein Duell! Hol ihn dir doch – wenn du Ip erwischst. Hahaha!', 'No hat, no duel! Go and get it – if you can catch Ip. Hahaha!');
      } else if (!state.flag('duelWon')) {
        await st.say('poly', 'Da bin ich wieder – mit Hut! Also: Duell um die *Plus Zwei*!', 'Here I am again – with my hat! So: a duel for the *Plus Two*!');
        mb.pose = 'cross';
        await st.say('minusbart', 'Säbel, Fechtbrief, Hut … Grrr. Kodex ist Kodex.', 'Sabre, licence, hat … Grrr. The Code is the Code.');
        mb.pose = 'point';
        void mb.laugh();
        await st.say(
          'minusbart',
          'Na schön, Zyklop – auf die Planke! Mal sehen, wer dort zuerst baden geht. Hahaha!',
          'Very well, cyclops – onto the plank! Let’s see who goes for a swim first. Hahaha!',
        );
        duel = true;
      } else {
        mb.pose = 'cross';
        const c = await st.ask(
          'minusbart',
          'Was willst du denn noch, Zyklop? Die *Plus Zwei* hast du doch schon.',
          'What more do you want, cyclops? You’ve already got the *Plus Two*.',
          [loc('Revanche!', 'A rematch!'), loc('Ips Rätsel üben', 'Practise Ip’s riddles'), BYE],
        );
        if (c === 0) {
          mb.pose = 'point';
          void mb.laugh();
          await st.say('minusbart', 'Revanche? Na warte! Auf die Planke!', 'A rematch? Just you wait! Onto the plank!');
          duel = practice = true;
        } else if (c === 1) {
          await st.say('ip', 'Kraah! Rätseln du willst? Rückwärts denken du musst!', 'Squawk! Riddles you want? Think backwards you must!');
          await runRiddlesPuzzle(this.ctx, { rng: this.rng(RNG.riddles), startRound: 0 });
          ui.hud.setVisible(false);
          await st.say('ip', 'Hmpf. Gar nicht so dumm, der Zyklop.', 'Hmph. Not so stupid, the cyclops.');
        } else await st.say('minusbart', 'Pah! Hau schon ab.', 'Bah! Off with you.');
      }
    });
    if (duel) await this.duel(practice);
  }

  /**
   * The duel on the plank: Minusbart attacks with boasts that hide a maths mistake, Poly parries with the right
   * comeback, board by board, until Minusbart runs out of plank – and Ip's leaving his shoulder sends him overboard.
   */
  private async duel(practice: boolean): Promise<void> {
    const { game, ui, st } = this;
    const scene = this.plankDuel;
    const mb = game.world.hafen.minusbart;
    ui.hud.setVisible(false);
    await st.cut(() => {
      scene.place(0);
      game.cam.setShot(() => scene.shot(), true);
    });
    await scene.enGarde();
    if (practice) await st.say('minusbart', 'Revanche! Diesmal gehst *du* baden, Zyklop!', 'A rematch! This time *you* go for a swim, cyclops!');
    else {
      await st.say(
        'minusbart',
        'Artikel vier, Zyklop: Wer von der Planke fällt, hat verloren. Und baden gehst *du*!',
        'Article four, cyclops: whoever falls off the plank has lost. And the one going for a swim is *you*!',
      );
      await st.say(
        'pi',
        'Schau, Poly: Die Bretter sind nummeriert wie ein Zahlenstrahl. Ihr kreuzt die Klingen über der Null.',
        'Look, Poly: the boards are numbered like a number line. You cross blades over the zero.',
      );
      await st.say(
        'pi',
        'Jede richtige Antwort treibt ihn ein Brett zurück – bis hinter ihm nur noch Wasser ist!',
        'Every right comeback drives him back a board – until there’s nothing but water behind him!',
      );
      void mb.laugh();
      await st.say('minusbart', 'Und jede falsche treibt *dich* zurück. En garde, Zyklop!', 'And every wrong one drives *you* back. En garde, cyclops!');
    }
    const res = await runDuelPuzzle(this.ctx, {
      rng: this.rng(RNG.duel),
      scene,
      after: async () => {
        scene.dock(null);
        await st.say('minusbart', 'Halt, halt! Zurück, Zyklop! Hinter mir ist nur noch Wasser!', 'Stop, stop! Back off, cyclops! There’s nothing but water behind me!');
        await st.say('ip', 'Kraah! Nass du wirst. Trocken ich bleibe!', 'Squawk! Wet you will get. Dry I will stay!');
        await scene.ipAbandons();
        await st.say('minusbart', 'Ip! Nicht abspringen, du bringst mich aus dem Gleichgew…', 'Ip! Don’t jump off, you’ll throw me off bal…');
        await scene.fall();
        if (practice) await st.say('minusbart', 'Blubb … Das war doch nur ein Übungsgefecht!', 'Blub … That was only a practice bout!');
        else {
          await st.say('pi', 'Artikel vier, Käpt’n Minusbart!', 'Article four, Captain Minusbeard!');
          await st.say(
            'minusbart',
            'Blubb … Ja, ja – wer von der Planke fällt, hat verloren. Kodex ist Kodex. Die *Plus Zwei* gehört dir, Zyklop!',
            'Blub … Yes, yes – whoever falls off the plank has lost. The Code is the Code. The *Plus Two* is yours, cyclops!',
          );
        }
      },
    });
    if (res.done && !practice) {
      state.setFlag('duelWon');
      this.refreshGoals();
      await this.ending();
      return;
    }
    await st.cut(() => {
      scene.end();
      const f = HAFEN_SPOTS.minusbartFront;
      const m = HAFEN_SPOTS.minusbart;
      game.player.teleport(f.x, f.z, Math.atan2(m.x - f.x, m.z - f.z));
      st.follow(true);
    });
    await this.withMinusbart(async () => {
      if (res.done) {
        mb.pose = 'akimbo';
        await st.say('minusbart', 'Brrr … Nächstes Mal gewinne *ich*!', 'Brrr … Next time *I* win!');
      } else {
        void mb.laugh();
        await st.say('minusbart', 'Hahaha! Komm wieder, wenn du dich traust!', 'Hahaha! Come back when you dare!');
      }
    });
  }

  /** The duel is won: Penny unchains the Plus Zwei, Minusbart lets slip where his treasure is – and the harbour celebrates. */
  private async ending(): Promise<void> {
    const { game, ui, st } = this;
    const h = game.world.hafen;
    const pe = h.penny;
    const mb = h.minusbart;
    ui.hud.setVisible(false);
    await st.cut(() => {
      this.plankDuel.end();
      this.stageTrio();
    });
    void pe.flap();
    await st.say(
      'penny',
      'Artikel vier, ganz klar: Minusbart ist von der Planke gefallen. Die *Plus Zwei* gehört dir, Schätzchen!',
      'Article four, plain and simple: Minusbeard fell off the plank. The *Plus Two* is yours, darling!',
    );
    await this.pennyChain(false);
    await st.say('penny', 'Leinen los, wann immer du willst.', 'Cast off whenever you like.');
    mb.pose = 'cross';
    await st.say('minusbart', 'Pah! Behalt doch den alten Kahn. Ich hab ja noch meine *Minus Drei*!', 'Bah! Keep the old tub. I’ve still got my *Minus Three*!');
    void pe.nod();
    await st.say(
      'penny',
      'Die bleibt schön hier vor Anker – bis du deine Schulden bei mir bezahlt hast. Artikel eins!',
      'She stays right here at anchor – until you’ve paid your debts to me. Article one!',
    );
    mb.pose = 'shrug';
    await st.say('minusbart', 'Schulden? Pah! Bald bin ich reich. Steinreich!', 'Debts? Bah! Soon I’ll be rich. Filthy rich!');
    mb.pose = 'point';
    await st.say(
      'minusbart',
      'Ich weiß nämlich, wo ein *Schatz* liegt: auf der Insel, wo sich alles *vervielfacht*. Sogar die Schulden!',
      'You see, I know where there’s *treasure*: on the island where everything *multiplies*. Even debts!',
    );
    mb.pose = 'rest';
    await st.say('pi', 'Schulden vervielfachen? Und was kommt bei *minus mal minus* heraus?', 'Multiplying debts? And what do you get for *minus times minus*?');
    await st.say('ip', 'Kraah! Plus das ergibt!', 'Squawk! Plus that makes!');
    void mb.stomp();
    await st.say('minusbart', 'Ip! Nicht verraten!', 'Ip! Don’t give it away!');
    await st.say('poly', 'Eine Insel, wo sich alles vervielfacht … Da müssen wir hin, Pi!', 'An island where everything multiplies … We have to go there, Pi!');
    await st.say('pi', 'Morgen, Käpt’n. Heute wird gefeiert!', 'Tomorrow, Captain. Today we celebrate!');
    void pe.flap();
    audio.fanfare();
    void game.poly.celebrate();
    await st.say('penny', 'Hafenfest! Kokosmilch für alle – geht aufs Haus!', 'Harbour party! Coconut milk for everyone – on the house!');
    await this.party();
  }

  /** Dusk over the harbour: everyone on the quay, Egon fires rockets from the Plus Zwei – then the chapter's end card. */
  private async party(): Promise<void> {
    const { game, ui, st } = this;
    const h = game.world.hafen;
    const mb = h.minusbart;
    const pe = h.penny;
    await st.cut(
      () => {
        game.world.setDusk(1);
        const { poly: p, penny: q, minusbart: m } = PARTY;
        game.player.teleport(p.x, p.z, -0.35);
        pe.root.position.set(q.x, PAVE_Y, q.z);
        pe.faceYaw = pe.root.rotation.y = 0;
        pe.lookTarget = null;
        mb.root.position.set(m.x, PAVE_Y, m.z);
        mb.faceYaw = 0;
        mb.lookTarget = null;
        mb.walking = true;
        game.poly.lookTarget = null;
        game.cam.setShot(this.fixed(PARTY_SHOT, PARTY_SHOT_TALL), true);
      },
      0.8,
      1.2,
    );
    // Minusbart dances – backwards, of course; Poly and Penny cheer
    let on = true;
    const off = game.addUpdater((dt) => {
      if (mb.faceYaw !== null) mb.faceYaw -= dt * 2.4;
    });
    const cheer = async () => {
      while (on) {
        await Promise.all([game.poly.celebrate(), pe.flap()]);
        await wait(1.2);
      }
    };
    const fireworks = async () => {
      for (let i = 0; on; i++) {
        void this.rocket(i);
        await wait(0.7 + Math.random() * 0.8);
      }
    };
    void cheer();
    void fireworks();
    await wait(1.6);
    await st.say('egon', 'Endlich darf ich wieder was abfeuern.', 'At last I get to fire something again.');
    await st.say(
      'narrator',
      'Und so feierte der ganze Piratenhafen bis tief in die Nacht. Sogar Minusbart tanzte mit – rückwärts, natürlich.',
      'And so the whole of Pirate Harbour celebrated late into the night. Even Minusbeard joined the dance – backwards, of course.',
    );
    state.setFlag('hafenDone');
    state.data.pos = null;
    state.save();
    await ui.modals.endCard(
      loc('Kapitel 3 geschafft!', 'Chapter 3 complete!'),
      loc(
        'Poly hat Pennys Schuldbuch in Ordnung gebracht und Minusbarts Rechnung entlarvt, beim Darts einen Säbel gewonnen, bei Maestro Espadon die Fechtlizenz erworben, Ips Rückwärts-Rätsel gelöst und Minusbart auf der Planke besiegt. Die „Plus Zwei“ gehört jetzt ganz offiziell ihm. Du kannst jetzt mit Guthaben und Schulden rechnen, Terme gliedern und Gleichungen mit der Umkehraufgabe lösen!',
        'Poly put Penny’s book of debts in order and exposed Minusbeard’s bill, won a sabre at darts, earned Maestro Espadon’s fencing licence, solved Ip’s backwards riddles and beat Minusbeard on the plank. The “Plus Two” is now officially his. You can now reckon with credit and debts, break terms down into their parts and solve equations with the inverse operation!',
      ),
    );
    on = false;
    off();
    await ui.fade.to(1, 0.8);
    location.reload();
  }

  /** One rocket from the Plus Zwei's deck, bursting high over the basin. */
  private async rocket(i: number): Promise<void> {
    const { game } = this;
    const fx = (this.fx ??= new Fx(game.scene));
    const [color, core] = ROCKETS[i % ROCKETS.length];
    const from = game.world.riff.egon.root.position.clone();
    from.y += 1.2;
    const rnd = ([a, b]: number[]) => a + Math.random() * (b - a);
    const at = L(rnd(BURSTS.x), rnd(BURSTS.z));
    const top = new THREE.Vector3(at.x, rnd(BURSTS.y), at.z);
    const pos = new THREE.Vector3();
    let last = -1;
    audio.rocket();
    await tween(
      1.1,
      (k) => {
        pos.lerpVectors(from, top, k);
        if (k - last < 0.025) return;
        last = k;
        fx.flash(pos, 0.35, '#ffd9a0', 0.4);
      },
      ease.out,
    );
    audio.firework();
    fx.flash(top, 1.8, core, 0.35);
    fx.sparks(top, { n: 64, colors: [color, core], size: 0.3, speed: 9, life: 1.8 });
  }

  /** Poly challenges Minusbart – who points to the Pirate Code's third article and has Ip snatch Poly's hat. */
  private async challenge(): Promise<void> {
    const { game, st } = this;
    const mb = game.world.hafen.minusbart;
    await this.withMinusbart(async () => {
      await st.say('poly', 'Minusbart! Ich fordere dich zum Duell – um die *Plus Zwei*!', 'Minusbeard! I challenge you to a duel – for the *Plus Two*!');
      void mb.laugh();
      await st.say('minusbart', 'Hahaha! Ein Duell? Mit einem Zyklopen, der nicht mal fechten kann?', 'Hahaha! A duel? With a cyclops who can’t even fence?');
      await st.say('poly', 'Kann ich wohl! Hier ist mein *Fechtbrief* – von Maestro Espadon persönlich.', 'I can too! Here is my *fencing licence* – from Maestro Espadon himself.');
      mb.pose = 'cross';
      await st.say('minusbart', 'Ein Fechtbrief von Espadon? Echt, mit Siegel … Hmm.', 'A licence from Espadon? Genuine, with a seal … Hmm.');
      mb.pose = 'point';
      await st.say(
        'minusbart',
        'Aber Artikel drei des Kodex: *Kein Duell ohne Säbel, Fechtbrief und Hut.* Ip – den Hut!',
        'But article three of the Code: *No duel without sabre, licence and hat.* Ip – the hat!',
      );
      mb.pose = 'rest';
      await this.chase.snatch();
      state.removeItem('hat');
      state.setFlag('hatStolen');
      void game.poly.scared();
      const to = this.chase.perchPoint(0);
      const p = game.player.pos;
      game.player.faceAngle(Math.atan2(to.x - p.x, to.z - p.z));
      game.cam.setShot(this.chase.trackShot(p, to));
      game.poly.lookTarget = to;
      const fly = this.chase.flyTo(0);
      await st.say('poly', 'Mein Hut! Nicht schon wieder!', 'My hat! Not again!');
      await fly;
      this.addIpHotspot();
      await st.say(
        'ip',
        'Kraah! Zurück du ihn willst? Meine Rätsel lösen du musst. Rückwärts denken du musst!',
        'Squawk! Back you want it? Solve my riddles you must. Think backwards you must!',
      );
      await st.say('pi', 'Der macht wirklich *alles* rückwärts – sogar das Reden.', 'He really does *everything* backwards – even talking.');
      st.sideShot(HAFEN_SPOTS.minusbart, MB_SHOT);
      game.poly.lookTarget = mb.head.getWorldPosition(new THREE.Vector3());
      mb.pose = 'akimbo';
      void mb.laugh();
      await st.say('minusbart', 'Hahaha! Ohne Hut kein Duell. Kodex ist Kodex!', 'Hahaha! No hat, no duel. The Code is the Code!');
      this.refreshGoals();
    });
  }

  // ---------- Ip's hat chase ----------

  /** Ip has Poly's hat and sits on one of his perches. */
  private get chasing(): boolean {
    return state.flag('hatStolen') && !state.flag('hatBack');
  }

  /** Poly in front of Ip's perch: Ip taunts him and asks his riddle; solved, he flies on (or gives the hat back). */
  private async ipRiddle(): Promise<void> {
    const { game, ui, st } = this;
    const i = Math.min(state.progress('riddles'), PERCHES - 1);
    ui.hud.setVisible(false);
    // a cut: on the way from the follow camera, a pan would pass through roofs and rigging
    game.cam.setShot(this.chase.perchShot(i), true);
    game.poly.lookTarget = this.chase.perchPoint(i);
    try {
      if (state.progress('riddles') >= PERCHES) await this.hatReturned();
      else {
        await this.taunt(i);
        if (await this.riddle(i)) await this.solved(i);
        else await this.gaveUp();
      }
    } finally {
      game.poly.lookTarget = null;
      st.follow();
      ui.hud.setVisible(true);
    }
  }

  private async taunt(i: number): Promise<void> {
    const lines = this.taunted.has(i) ? [RETAUNT] : TAUNTS[i];
    this.taunted.add(i);
    for (const [who, de, en] of lines) await this.st.say(who, de, en);
  }

  /** Ip's riddle on perch i; false if Poly left it. */
  private async riddle(i: number): Promise<boolean> {
    const res = await runRiddlesPuzzle(this.ctx, {
      rng: this.rng(RNG.riddles),
      startRound: i,
      endRound: i + 1,
      onProgress: (n) => state.setProgress('riddles', n),
    });
    this.ui.hud.setVisible(false);
    return res.done;
  }

  private async gaveUp(): Promise<void> {
    await this.st.say('ip', 'Kraah! Aufgeben du willst? Hier auf dich ich warte.', 'Squawk! Give up you want? Here for you I wait.');
  }

  /** Ip's riddle on perch i is solved: he flies on to the next perch (after the last one, he gives the hat back). */
  private async solved(i: number): Promise<void> {
    const { game, st } = this;
    if (i + 1 >= PERCHES) {
      await this.hatReturned();
      return;
    }
    await st.say('ip', ...FLY_OFF[i]);
    const j = i + 1;
    game.poly.lookTarget = this.chase.perchPoint(j);
    const t = this.chase.flightTime(j);
    const fly = this.chase.flyTo(j);
    // watch him take off, then wait for him where he lands
    await wait(Math.max(0.7, t - 1.8));
    game.cam.setShot(this.chase.landingShot(j), true);
    await fly;
    await this.landed(j);
  }

  /** Ip has landed on perch j: his hotspot moves along, Pi (and Poly) say where he is – then back to Poly. */
  private async landed(j: number): Promise<void> {
    this.addIpHotspot();
    this.refreshGoals();
    for (const [who, de, en] of LANDED[j]) await this.st.say(who, de, en);
    await this.st.cut(() => this.st.follow(true));
  }

  /** The telescope at the lookout: the fort through the lens – during the chase with Ip on its flagpole. */
  private async lookoutScope(): Promise<void> {
    const { game, ui, st } = this;
    const ipThere = this.chasing && state.progress('riddles') === FORT_PERCH;
    let lensOn = false;
    const lens = (on: boolean) => {
      lensOn = on;
      this.spyglass.classList.toggle('hidden', !on);
      this.chase.spyglass(on, ipThere);
    };
    ui.hud.setVisible(false);
    await st.cut(() => lens(true));
    try {
      if (!ipThere) {
        await st.say(
          'poly',
          'Das alte Fort auf dem Hügel. Oben auf dem Turm weht eine Piratenflagge.',
          'The old fort on the hill. A pirate flag flies on top of the tower.',
        );
        await st.say('pi', 'Von da oben sieht man jedes Schiff, das in den Hafen will.', 'From up there you can see every ship that wants to come into the harbour.');
        return;
      }
      await this.taunt(FORT_PERCH);
      // the puzzle's panel lies below the lens
      this.spyglass.classList.add('hidden');
      const ok = await this.riddle(FORT_PERCH);
      this.spyglass.classList.remove('hidden');
      if (!ok) {
        await this.gaveUp();
        return;
      }
      await st.say('ip', ...FLY_OFF[FORT_PERCH]);
      const j = FORT_PERCH + 1;
      const t = this.chase.flightTime(j);
      const fly = this.chase.flyTo(j);
      await wait(Math.max(0.9, t - 2.5));
      await st.cut(() => {
        lens(false);
        game.cam.setShot(this.chase.landingShot(j), true);
        game.poly.lookTarget = this.chase.perchPoint(j);
      });
      await fly;
      await this.landed(j);
    } finally {
      if (lensOn)
        await st.cut(() => {
          lens(false);
          st.follow(true);
        });
      else st.follow();
      game.poly.lookTarget = null;
      ui.hud.setVisible(true);
    }
  }

  /** The last riddle is solved: Ip drops the hat onto Poly's head and flies home to Minusbart. */
  private async hatReturned(): Promise<void> {
    const { game, ui, st } = this;
    await st.say('ip', 'Kraah! Geschlagen ich bin. Hier – fang!', 'Squawk! Beaten, I am. Here – catch!');
    await this.chase.giveBack();
    state.addItem('hat');
    state.setFlag('hatBack');
    this.refreshGoals();
    void this.chase.flyHome();
    await ui.modals.itemFound('hat', loc('Zurückgeholt!', 'Got it back!'));
    // from the plank's end onto Poly's face and Pi on his shoulder (the north one, as Poly faces the sea)
    const p = game.player.pos;
    game.poly.lookTarget = null;
    st.shot([{ x: p.x, z: p.z }], { yaw: Math.PI / 2 + 0.45, dist: 4.5, height: 0.4, lookY: 1.4 }, true);
    void game.poly.celebrate();
    await st.say('pi', 'Riecht ein bisschen nach Papagei. Igitt!', 'It smells a bit of parrot. Yuck!');
    await st.say('poly', 'Pi, *du* bist ein Papagei.', 'Pi, *you’re* a parrot.');
    await st.say('pi', 'Ein *gepflegter* Papagei, bitte sehr.', 'A *well-groomed* parrot, if you please.');
    await st.say(
      'pi',
      'Säbel, Fechtlizenz und Hut – Artikel drei ist erfüllt. Jetzt hat Minusbart keine Ausrede mehr!',
      'Sabre, fencing licence and hat – article three is fulfilled. Now Minusbeard has run out of excuses!',
    );
  }

  complete(d: SaveData): void {
    for (const f of FLAGS) d.flags[f] = true;
    for (const i of ['bill', 'sabre', 'licence', 'hat'] as ItemId[]) if (!d.items.includes(i)) d.items.push(i);
  }

  refreshGoals(): void {
    if (!this.started) {
      this.ui.hud.setGoals(null);
      return;
    }
    const all: [Loc, string][] = [
      [loc('Minusbarts Rechnung prüfen', 'Check Minusbeard’s bill'), 'ledgerDone'],
      [loc('Einen Säbel besorgen', 'Get a sabre'), 'dartsDone'],
      [loc('Fechten lernen', 'Learn to fence'), 'licence'],
      [loc('Minusbart zum Duell fordern', 'Challenge Minusbeard to a duel'), 'hatStolen'],
      [loc('Den Hut zurückholen', 'Get the hat back'), 'hatBack'],
      [loc('Das Duell auf der Planke gewinnen', 'Win the duel on the plank'), 'duelWon'],
    ];
    const goals: Goal[] = [];
    for (const [text, flag] of all) {
      const done = state.flag(flag);
      goals.push({ text, done });
      if (!done && goals.length >= 2) break;
    }
    this.ui.hud.setGoals(goals.slice(-3));
  }

  async piHint(): Promise<void> {
    const { st } = this;
    audio.squawk();
    switch (this.target()) {
      case 'penny':
        await st.say(
          'pi',
          'Minusbarts Rechnung – die prüfen wir mit Penny. Sie wartet an ihrer Theke in der Kneipe.',
          'Minusbeard’s bill – we’ll check it with Penny. She’s waiting at her counter in the pub.',
        );
        break;
      case 'darts':
        await st.say(
          'pi',
          'Du brauchst einen Säbel. Der über der Dartscheibe in der Kneipe ist der Hauptpreis des Turniers!',
          'You need a sabre. The one above the dartboard in the pub is the tournament’s top prize!',
        );
        break;
      case 'espadon':
        await st.say(
          'pi',
          'Mit dem Säbel herumfuchteln reicht nicht – du musst fechten lernen. Bei Maestro Espadon, an seinem Steg im Osten.',
          'Waving that sabre around isn’t enough – you need to learn to fence. With Maestro Espadon, on his pontoon in the east.',
        );
        break;
      case 'minusbart':
        await st.say('pi', 'Säbel und Fechtlizenz hast du. Jetzt fordere Minusbart zum Duell!', 'You’ve got a sabre and a fencing licence. Now challenge Minusbeard to a duel!');
        break;
      case 'ip':
      case 'scope': {
        const [de, en] = WHERE_IP[Math.min(state.progress('riddles'), PERCHES - 1)];
        await st.say('pi', de, en);
        break;
      }
      case 'duel':
        await st.say(
          'pi',
          'Säbel, Fechtlizenz und Hut – jetzt kann Minusbart nicht mehr Nein sagen. Auf zum Duell!',
          'Sabre, fencing licence and hat – now Minusbeard can’t say no. On to the duel!',
        );
        break;
      default:
        await st.say(
          'pi',
          'Die *Plus Zwei* gehört uns! Wenn du magst, üb noch ein bisschen – bei Penny, Maestro Espadon oder Minusbart.',
          'The *Plus Two* is ours! If you like, practise a bit more – with Penny, Maestro Espadon or Minusbeard.',
        );
    }
  }
}
