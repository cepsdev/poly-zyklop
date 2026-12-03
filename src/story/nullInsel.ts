import * as THREE from 'three';
import { IS_TOUCH, type Game } from '../engine/game';
import type { Hotspot, HotspotDef } from '../engine/hotspots';
import { clamp, wait } from '../engine/tween';
import type { UI } from '../ui/ui';
import type { Goal } from '../ui/hud';
import { el } from '../ui/dom';
import { joinLoc, loc } from '../loc';
import { tr } from '../i18n';
import { ITEMS, state, type ItemId } from '../state';
import { audio } from '../audio';
import { Rng } from '../math/rng';
import { genDistinct } from '../math/ordering';
import { SPOTS } from '../world/world';
import { activePuzzle, type PuzzleCtx } from '../puzzles/common';
import { runPierPuzzle } from '../puzzles/pierPuzzle';
import { runOrderPuzzle } from '../puzzles/orderPuzzle';
import { runLockPuzzle } from '../puzzles/lockPuzzle';
import { runSailPuzzle, SAIL_LEGS } from '../puzzles/sailPuzzle';
import { Stage, cheatOut, type P } from './stage';
import { Voyage } from './voyage';
import { pierLesson } from './lessons';
import * as F from './flavour';

const ISLAND = loc('Null-Insel', 'Zero Island');
const LETS_GO = loc('Los geht’s!', 'Let’s go!');
const LATER = loc('Später', 'Later');
const CAST_OFF = loc('Leinen los!', 'Cast off!');
const NOT_YET = loc('Noch nicht', 'Not yet');

/** East shore in front of the sunken stones. */
const SHORE: P = { x: 25.75, z: -6.25 };
/** Where Poly stands after the pier puzzle, facing Opa Tortuga. */
/** Where Poly stands when talking to Opa Tortuga (due east of him, so the talk shot looks out to sea). */
const TALK_SPOT: P = { x: -0.5, z: -22.3 };
/** Pier stem next to the moored raft. */
const STEM: P = { x: 0, z: -27.5 };
const YARD_APPROACH: P = { x: 8.5, z: -18.6 };

type Target = 'tortuga' | 'tablet' | 'logs' | 'bottle' | 'chest' | 'raftSpot' | 'raft' | null;

/** Story flags in the order the player reaches them (the debug helper uses this). */
const FLAGS = ['intro', 'metTortuga', 'pierDone', 'tabletSeen', 'orderDone', 'logsTaken', 'bottleRead', 'chestOpen', 'raftBuilt', 'sailed'];

const NOTE = loc(
  'An den ehrlichen Finder!\n\nIn meiner Truhe am Strand, gleich neben meiner guten alten *Minus Eins*, liegen mein *Segel* und mein *bester Hut*.\n\nDie Truhe hat ein *Zahlenschloss*. Die Zahlen musst du *ausrechnen* – Raten ist zwecklos!\n\nIch mache mich jetzt auf den Weg – rückwärts um die Welt. Man sieht sich!\n\nP.S. Mein Papagei Pi weiß alles. Behauptet er.',
  'To the honest finder!\n\nIn my chest on the beach, right next to my good old *Minus One*, you will find my *sail* and my *best hat*.\n\nThe chest has a *combination lock*. You have to *work out* the numbers – guessing is pointless!\n\nI am off now – backwards around the world. See you!\n\nP.S. My parrot Pi knows everything. So he claims.',
);

const AFTER_LEG = [
  loc('Eine Etappe geschafft! Weiter so, Käpt’n!', 'One leg done! Keep it up, Captain!'),
  loc('Da vorne – die Riff-Insel! Nur noch eine Etappe!', 'Up ahead – Reef Island! Just one more leg!'),
];

/**
 * Chapter 1 on Null-Insel: Poly needs a rope (number pier), wood (ordering → stepping stones)
 * and a sail (message in a bottle → combination lock) to build a raft and sail to Reef Island.
 */
export class Story {
  private readonly st: Stage;
  private readonly ctx: PuzzleCtx;
  private readonly voyage: Voyage;
  private readonly cratePerch = new THREE.Object3D();
  private readonly bottlePerch = new THREE.Object3D();
  private readonly spyglass = el('div', 'spyglass hidden');
  private readonly tmp = new THREE.Vector3();
  private hs: Record<string, Hotspot> = {};
  private stoneNums: number[] = [];
  private runs = 0;
  private saveT = 0;

  constructor(
    private game: Game,
    private ui: UI,
  ) {
    this.st = new Stage(game, ui);
    this.ctx = { game, ui };
    this.voyage = new Voyage(game);
    const w = game.world;
    this.cratePerch.position.set(-5, w.groundHeight(-5, -20.2) + 0.92, -20.2);
    this.cratePerch.rotation.y = -2.3;
    this.bottlePerch.position.set(-29.75, w.groundHeight(-29.75, 4.25), 4.25);
    this.bottlePerch.rotation.y = -0.6;
    game.scene.add(this.cratePerch, this.bottlePerch);
    ui.root.append(this.spyglass);

    ui.dialog.onSpeak = (who, on) => {
      if (who === 'poly') game.poly.talking = on;
      else if (who === 'pi') game.pi.talking = on;
      else if (who === 'tortuga') w.tortuga.talking = on;
    };
    ui.hud.onAskPi = () => this.askPi();
    ui.hud.onMenu = () => this.openMenu();
    ui.hud.onItem = (id) => this.onItem(id);
    state.onChange(() => this.refreshGoals());
    game.addUpdater((dt) => this.autosave(dt));
  }

  // ---------- public API (main.ts) ----------

  /** Title screen: orbiting camera, Poly on the beach, Pi on his crate. */
  toTitle(): void {
    this.ui.hud.setVisible(false);
    this.game.startTitle();
    this.game.player.teleport(SPOTS.introPoly.x, SPOTS.introPoly.z, Math.PI);
    this.game.pi.perchOn(this.cratePerch);
  }

  async begin(continued: boolean): Promise<void> {
    const { game, ui, st } = this;
    await ui.fade.to(1, 0.35);
    this.setupHotspots();
    this.restoreWorld();
    ui.hud.setIsland(ISLAND);
    if (!state.flag('intro')) {
      await game.run(() => this.intro());
      game.startExplore();
      return;
    }
    const nav = game.world.nav;
    const saved = state.data.pos;
    let p: P | null = saved ? { x: saved[0], z: saved[1] } : null;
    if (p && !nav.isWalkable(p.x, p.z)) p = nav.nearestWalkable(p.x, p.z, 6);
    p ??= SPOTS.introPoly;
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

  askPi(): void {
    if (activePuzzle.askPi) {
      activePuzzle.askPi();
      return;
    }
    const { game, ui } = this;
    if (game.mode !== 'explore' || game.paused || ui.dialog.open || ui.modals.open) return;
    void game.run(() => this.piHint());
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

  /**
   * Debug shortcut (?debug): new game with all story flags up to `upTo` set, then optionally
   * use a hotspot (e.g. 'chest') or play a scene ('pier', 'order', 'lock', 'sail', 'scout', 'arrival').
   */
  async dbg(upTo: string, what?: string): Promise<void> {
    const n = FLAGS.indexOf(upTo);
    const reached = (f: string) => n >= FLAGS.indexOf(f);
    this.ui.title.hide();
    state.newGame(4242);
    for (let i = 0; i <= n; i++) state.setFlag(FLAGS[i]);
    if (reached('pierDone')) state.addItem('rope');
    if (reached('logsTaken')) state.addItem('logs');
    if (reached('bottleRead')) state.addItem('bottle');
    if (reached('chestOpen')) (['sail', 'hat'] as ItemId[]).forEach((i) => state.addItem(i));
    if (reached('raftBuilt')) (['rope', 'logs', 'sail'] as ItemId[]).forEach((i) => state.removeItem(i));
    if (n < 0) {
      void this.begin(false);
      return;
    }
    await this.begin(false);
    if (!what) return;
    const { game } = this;
    const h = game.hotspots.get(what);
    if (h) {
      const a = h.approach ?? game.hotspots.center(h);
      const p = game.world.nav.nearestWalkable(a.x, a.z, 4);
      if (p) game.player.teleport(p.x, p.z);
      this.st.follow(true);
      void game.useHotspot(h);
      return;
    }
    const scenes: Record<string, () => Promise<void>> = {
      pier: async () => {
        try {
          await this.runPier(false);
        } finally {
          this.st.gaze(null);
          this.st.follow();
        }
      },
      order: () => this.runOrder(false),
      lock: () => this.runLock(false),
      sail: () => {
        game.player.teleport(0.2, -28.2);
        return this.runSail(false);
      },
      scout: () => this.scouting(),
      arrival: () => {
        this.voyage.place(this.voyage.total);
        return this.arrival();
      },
    };
    const scene = scenes[what];
    if (scene) void game.run(scene);
  }

  // ---------- setup ----------

  private setupHotspots(): void {
    if (this.hs.tortuga) return;
    const { game } = this;
    const w = game.world;
    const marker = (t: Target) => () => state.flag('intro') && game.mode === 'explore' && this.target() === t;
    const add = (def: HotspotDef) => (this.hs[def.id] = game.hotspots.add(def));
    const first = w.stones.points[0];
    const crab = w.crab.root.position;

    add({ id: 'tortuga', label: loc('Opa Tortuga', 'Grandpa Tortuga'), ...SPOTS.tortuga, radius: 1.1, height: 2.2, approach: TALK_SPOT, marker: marker('tortuga'), use: () => this.tortuga() });
    add({ id: 'tablet', label: loc('Steintafel', 'Stone tablet'), ...SPOTS.tablet, approach: { x: 25.3, z: -6.6 }, marker: marker('tablet'), use: () => this.tablet() });
    add({
      id: 'channel',
      label: loc('Versunkene Steine', 'Sunken stones'),
      x: first.x + 1.5,
      z: first.z,
      y: -0.6,
      radius: 1.6,
      approach: { x: first.x - 2, z: first.z },
      enabled: () => !w.stones.raised,
      use: () => this.channel(),
    });
    add({ id: 'logs', label: loc('Holzstämme', 'Logs'), ...SPOTS.logs, radius: 1.3, approach: SHORE, enabled: () => w.logPile.visible, marker: marker('logs'), use: () => this.logs() });
    add({
      id: 'bottle',
      label: loc('Flaschenpost', 'Message in a bottle'),
      ...SPOTS.bottle,
      y: -0.3,
      height: 1.4,
      approach: { x: -29.75, z: 4.25 },
      enabled: () => w.bottle.visible,
      marker: marker('bottle'),
      use: () => this.bottle(),
    });
    add({ id: 'chest', label: loc('Schatztruhe', 'Treasure chest'), ...SPOTS.chest, approach: { x: -26, z: 11.6 }, marker: marker('chest'), use: () => this.chest() });
    add({
      id: 'shipyard',
      label: loc('Floß-Bauplatz', 'Raft-building spot'),
      ...SPOTS.raft,
      radius: 1.6,
      approach: YARD_APPROACH,
      enabled: () => !state.flag('raftBuilt'),
      marker: marker('raftSpot'),
      use: () => this.shipyard(),
    });
    add({
      id: 'raft',
      label: loc('Floß „Plus Eins“', 'Raft “Plus One”'),
      ...SPOTS.raftWater,
      radius: 1.6,
      height: 2.5,
      follow: w.raft.group,
      approach: { x: 0.2, z: -28.2 },
      enabled: () => state.flag('raftBuilt') && !this.voyage.active,
      marker: marker('raft'),
      use: () => this.raft(),
    });
    add({ id: 'cave', label: loc('Polys Höhle', 'Poly’s cave'), x: -15, z: -6.8, approach: { x: -15, z: -4.6 }, use: () => F.cave(this.st) });
    add({ id: 'campfire', label: loc('Lagerfeuer', 'Campfire'), ...SPOTS.campfire, use: () => F.campfire(this.st, this.rng(5)) });
    add({ id: 'telescope', label: loc('Fernrohr', 'Telescope'), ...SPOTS.telescope, radius: 0.6, use: () => F.telescope(this.st, this.spyglass) });
    add({
      id: 'wreck',
      label: loc('Schiffswrack', 'Shipwreck'),
      ...SPOTS.wreck,
      radius: 3,
      height: 4,
      approach: w.nav.nearestWalkable(-29, 15, 6) ?? undefined,
      use: () => F.wreck(this.st, state.flag('bottleRead')),
    });
    add({ id: 'rowboat', label: loc('Ruderboot', 'Rowing boat'), ...SPOTS.rowboat, radius: 1.3, use: () => F.rowboat(this.st) });
    add({ id: 'sign', label: loc('Schild', 'Sign'), ...SPOTS.sign, radius: 0.5, approach: { x: 0.5, z: -22.2 }, use: () => F.sign(this.st) });
    add({ id: 'crab', label: loc('Krabbe', 'Crab'), x: crab.x, z: crab.z, radius: 0.6, height: 0.8, follow: w.crab.root, use: () => F.crab(this.st) });
  }

  /** Puts the world into the state of the loaded save. */
  private restoreWorld(): void {
    const { game, ui } = this;
    const w = game.world;
    this.stoneNums = genDistinct(new Rng(state.data.seed + 101), w.stones.points.length, -12, 12, { minNeg: 3 });
    const ordered = state.flag('orderDone');
    w.stones.setNumbers(ordered ? [...this.stoneNums].sort((a, b) => a - b) : this.stoneNums);
    w.setStonesRaised(ordered);
    this.hs.logs.approach = ordered ? undefined : SHORE;
    w.logPile.visible = !state.flag('logsTaken');
    w.bottle.visible = state.flag('logsTaken') && !state.flag('bottleRead') && !state.hasItem('bottle');
    const open = state.flag('chestOpen');
    if (open) w.setChestOpen();
    game.poly.setHat(open);
    ui.dialog.polyHat = open;
    w.setRaftBuilt(state.flag('raftBuilt'));
  }

  private rng(k: number): Rng {
    return new Rng((state.data.seed * 31 + k * 7919 + ++this.runs * 104729) >>> 0);
  }

  /** The next thing to do (quest markers and Pi's hints). */
  private target(): Target {
    if (!state.flag('pierDone')) return 'tortuga';
    if (!state.flag('orderDone')) return 'tablet';
    if (!state.flag('logsTaken')) return 'logs';
    if (!state.flag('bottleRead')) return 'bottle';
    if (!state.flag('chestOpen')) return 'chest';
    if (!state.flag('raftBuilt')) return 'raftSpot';
    if (!state.flag('sailed')) return 'raft';
    return null;
  }

  private refreshGoals(): void {
    if (!state.flag('intro')) {
      this.ui.hud.setGoals(null);
      return;
    }
    let goals: Goal[];
    if (state.flag('raftBuilt'))
      goals = [
        { text: loc('Ein Floß bauen', 'Build a raft'), done: true },
        { text: loc('Zur Riff-Insel segeln', 'Sail to Reef Island'), done: state.flag('sailed') },
      ];
    else {
      goals = [
        { text: loc('Ein Seil besorgen', 'Get a rope'), done: state.hasItem('rope') },
        { text: loc('Holz besorgen', 'Get wood'), done: state.hasItem('logs') },
        { text: loc('Ein Segel besorgen', 'Get a sail'), done: state.hasItem('sail') },
      ];
      if (goals.every((g) => g.done)) goals.push({ text: loc('Das Floß bauen', 'Build the raft'), done: false });
    }
    this.ui.hud.setGoals(goals);
  }

  private autosave(dt: number): void {
    if (this.game.mode !== 'explore' || !state.flag('intro')) return;
    this.saveT += dt;
    if (this.saveT < 2) return;
    this.saveT = 0;
    const p = this.game.player.pos;
    const s = state.data.pos;
    if (s && Math.hypot(s[0] - p.x, s[1] - p.z) < 0.5) return;
    state.setPos(p.x, p.z);
    state.save();
  }

  private async exitToTitle(): Promise<void> {
    const { game, ui } = this;
    if (game.mode === 'explore' && state.flag('intro')) state.setPos(game.player.pos.x, game.player.pos.z);
    state.save();
    await ui.fade.to(1, 0.4);
    location.reload();
  }

  // ---------- intro ----------

  private async intro(): Promise<void> {
    const { game, ui, st } = this;
    const { poly, pi, player, world } = game;
    ui.hud.setVisible(false);
    world.ship.position.x = -52;
    player.teleport(SPOTS.introPoly.x, SPOTS.introPoly.z, Math.PI);
    game.scene.attach(pi.root);
    pi.root.position.set(25, 14, -45);
    const ship = world.ship.position;
    game.cam.setShot(() => ({ pos: new THREE.Vector3(-8.4, 3.6, -17.5), look: new THREE.Vector3(clamp(ship.x, -24, 8), 2.5, -45) }), true, 1.5);
    await ui.fade.to(0, 1.2);
    await st.say(
      'narrator',
      'Die Karibik. Zwischen unzähligen Inseln liegt eine, die auf keiner Karte steht: die *Null-Insel*.',
      'The Caribbean. Among countless islands lies one that is on no map at all: *Zero Island*.',
    );
    await st.say(
      'narrator',
      'Hier wohnt Poly, ein junger Zyklop. Jeden Tag steht er am Strand und schaut den Schiffen nach …',
      'This is where Poly lives, a young cyclops. Every day he stands on the beach and watches the ships go by …',
    );
    game.cam.setShot({ pos: new THREE.Vector3(-7.4, 2.3, -25), look: new THREE.Vector3(-8.5, 1.7, -21.6) }, true);
    await wait(0.3);
    await st.say(
      'poly',
      'Eines Tages segle ich auch übers Meer. Von Insel zu Insel – bis zum großen *Piratenhafen*!',
      'One day I’ll sail across the sea too. From island to island – all the way to the great *Pirate Harbour*!',
    );
    await st.say('poly', 'Nur … ein Zyklop ohne Schiff ist eben bloß ein Zyklop am Strand.', 'Only … a cyclops without a ship is just a cyclops on a beach.');

    // Pi swoops in and lands on the crate
    audio.squawk();
    const crate: P = { x: this.cratePerch.position.x, z: this.cratePerch.position.z };
    // tight enough that Opa Tortuga (further east, by the pier) stays out of the frame
    st.shot([SPOTS.introPoly, crate], { yaw: Math.PI - 0.3, dist: 2.5, height: 2 });
    const look = new THREE.Vector3();
    const offLook = game.addUpdater(() => pi.root.getWorldPosition(look));
    poly.lookTarget = look;
    await pi.flyTo(() => this.cratePerch.getWorldPosition(this.tmp), 2.6, this.cratePerch);
    player.face(crate.x, crate.z);
    await st.say(
      'pi',
      'Kraah! Ahoi, Großer! Darf ich mich vorstellen: *Pi*. Papagei, Weltenbummler und Pi-Rat.',
      'Squawk! Ahoy, big fella! Allow me to introduce myself: *Pi*. Parrot, globetrotter and Pi-rate.',
    );
    await st.say('poly', 'Pi? Wie die Zahl?', 'Pi? Like the number?');
    await st.say(
      'pi',
      'Genau! 3,14159 … und so weiter. Meine Nachkommastellen hören nie auf – ich bin sozusagen *unendlich* schlau.',
      'Exactly! 3.14159 … and so on. My decimal places never end – you could say I’m *infinitely* clever.',
    );
    await st.say('poly', 'Und warum trägst du eine Augenklappe? Hast du etwa auch nur ein Auge?', 'And why the eye patch? Have you only got one eye too?');
    await st.say('pi', 'Nö, zwei. Die Klappe trage ich aus *Stil*-Gründen.', 'Nope, two. I wear the patch for reasons of *style*.');
    await st.say('poly', 'Angeber.', 'Show-off.');
    await st.say(
      'pi',
      'Also: Du willst übers Meer? Dann bau dir ein *Floß*! Dafür brauchst du drei Dinge: ein *Seil*, *Holz* und ein *Segel*.',
      'So: you want to cross the sea? Then build yourself a *raft*! For that you need three things: a *rope*, *wood* and a *sail*.',
    );
    await st.say('poly', 'Und wo finde ich die?', 'And where do I find them?');
    await st.say(
      'pi',
      'Frag Opa Tortuga, unten am Steg. Der ist 150 Jahre alt und weiß fast alles.',
      'Ask Grandpa Tortuga, down by the pier. He’s 150 years old and knows almost everything.',
    );
    await st.say('pi', 'Oder 151. So genau weiß das keiner.', 'Or 151. Nobody knows for sure.');

    // Pi joins Poly
    await pi.flyTo(() => poly.shoulder.getWorldPosition(this.tmp), 1.1, poly.shoulder);
    offLook();
    poly.lookTarget = null;
    st.shot([SPOTS.introPoly], { yaw: Math.PI - 0.5, dist: 4.2, lookY: 1.3 });
    await st.say('pi', 'Ich komme mit. Einer muss ja ein Auge auf dich haben!', 'I’m coming with you. Someone has to keep an eye on you!');
    await st.say('poly', 'Ich hab selbst eins, danke.', 'I’ve got one of my own, thanks.');
    if (IS_TOUCH)
      await st.say(
        'pi',
        'Tipp einfach irgendwohin, dann läufst du dorthin. Tippst du auf Leute oder Dinge, redest du mit ihnen oder schaust sie dir an.',
        'Just tap somewhere and you’ll walk there. Tap people or things to talk to them or take a look.',
      );
    else
      await st.say(
        'pi',
        'Lauf mit *W A S D* oder den Pfeiltasten – oder klick einfach irgendwohin. Mit *E* oder einem Klick redest du mit Leuten und schaust dir Dinge an.',
        'Walk with *W A S D* or the arrow keys – or just click somewhere. Press *E* or click to talk to people and look at things.',
      );
    state.setFlag('intro');
    ui.hud.setVisible(true);
    this.refreshGoals();
    if (IS_TOUCH)
      await st.say(
        'pi',
        'Oben links steht, was wir suchen. Und wenn du mal nicht weiterweißt: Tipp oben rechts auf mich!',
        'Top left shows what we’re looking for. And if you ever get stuck: tap me in the top right corner!',
      );
    else
      await st.say(
        'pi',
        'Oben links steht, was wir suchen. Und wenn du mal nicht weiterweißt: Klick oben rechts auf mich oder drück *H*!',
        'Top left shows what we’re looking for. And if you ever get stuck: click me in the top right corner or press *H*!',
      );
    st.follow();
  }

  // ---------- Opa Tortuga & the number pier ----------

  private tortugaHead(): THREE.Vector3 {
    const t = this.game.world.tortuga.root.position;
    return new THREE.Vector3(t.x, t.y + 1.5, t.z);
  }

  /** Side-on two-shot of Poly and Tortuga from the island side, with the sea behind them. */
  private talkShot(): void {
    const { player, world } = this.game;
    const t = world.tortuga.root.position;
    const yaw = this.st.sideShot({ x: t.x, z: t.z }, { dist: 4.2, height: 1.6 });
    world.tortuga.faceYaw = cheatOut(t, player.pos, yaw);
  }

  private async tortuga(): Promise<void> {
    const { st } = this;
    this.talkShot();
    st.gaze(this.tortugaHead(), st.polyHead());
    try {
      if (!state.flag('metTortuga')) {
        await st.say('tortuga', 'Na, sieh mal einer an – der kleine Poly! Und mit einem Papagei auf der Schulter.', 'Well, look who it is – little Poly! And with a parrot on his shoulder.');
        await st.say('pi', 'Pi. Sehr erfreut. Sie sind also der 150-Jährige?', 'Pi. Charmed. So you’re the 150-year-old?');
        await st.say('tortuga', '151! Aber wer zählt schon mit.', '151! But who’s counting.');
        await st.say(
          'poly',
          'Opa Tortuga, ich will ein Floß bauen und zur Riff-Insel segeln! Dafür brauche ich ein Seil, Holz und ein Segel.',
          'Grandpa Tortuga, I want to build a raft and sail to Reef Island! For that I need a rope, wood and a sail.',
        );
        await st.say(
          'tortuga',
          'Ein Seil hätte ich – ein gutes altes Schiffstau. Aber auf hoher See muss ein Kapitän *rechnen* können. Vor allem mit Zahlen *unter null*!',
          'I do have a rope – a good old ship’s rope. But on the high seas a captain has to be able to *calculate*. Especially with numbers *below zero*!',
        );
        await st.say(
          'tortuga',
          'Komm mit auf meinen *Zahlensteg*. Wenn du meine Aufgaben löst, gehört das Seil dir.',
          'Come along to my *number pier*. If you solve my tasks, the rope is yours.',
        );
        state.setFlag('metTortuga');
        if ((await st.ask('tortuga', 'Bist du bereit?', 'Are you ready?', [LETS_GO, LATER])) === 0) await this.runPier(false);
        else await st.say('tortuga', 'Ich laufe nicht weg. In meinem Alter läuft man sowieso nirgends mehr hin.', 'I’m not going anywhere. At my age you don’t run off anywhere anyway.');
      } else if (!state.flag('pierDone')) {
        const c = await st.ask('tortuga', 'Na, Poly? Machen wir weiter auf dem Zahlensteg?', 'Well, Poly? Shall we carry on with the number pier?', [LETS_GO, LATER]);
        if (c === 0) await this.runPier(false);
        else await st.say('tortuga', 'Ganz wie du willst. Ich bin hier.', 'As you like. I’ll be here.');
      } else {
        const c = await st.ask('tortuga', 'Ahoi, Seebär! Was kann ich für dich tun?', 'Ahoy, old sea dog! What can I do for you?', [
          loc('Noch mal üben', 'Practise again'),
          loc('Einen Tipp, bitte', 'A tip, please'),
          loc('Tschüss!', 'Bye!'),
        ]);
        if (c === 0) await this.runPier(true);
        else if (c === 1) {
          await st.say('tortuga', 'Frag lieber Pi. Der ist schneller als ich – aber das ist ja auch keine Kunst.', 'Better ask Pi. He’s quicker than me – not that that’s hard.');
          await this.piHint();
        } else
          await st.say(
            'tortuga',
            'Mach’s gut! Und denk dran: erst das *Vorzeichen*, dann das *Rechenzeichen*!',
            'Take care! And remember: first the *sign*, then the *operator*!',
          );
      }
    } finally {
      st.gaze(null);
      st.follow();
    }
  }

  private async runPier(practice: boolean): Promise<void> {
    const { game, ui, st } = this;
    st.gaze(null);
    let first = true;
    const res = await runPierPuzzle(this.ctx, {
      rng: this.rng(1),
      startRound: practice ? 3 : state.progress('pier'),
      lesson: practice
        ? undefined
        : async (round) => {
            await pierLesson(st, round, first && round > 0);
            first = false;
          },
      onProgress: practice ? undefined : (r) => state.setProgress('pier', r),
    });

    // back to Opa Tortuga
    st.follow();
    if (!(await game.player.walkTo(TALK_SPOT.x, TALK_SPOT.z, 6.5))) game.player.teleport(TALK_SPOT.x, TALK_SPOT.z);
    const t = game.world.tortuga.root.position;
    game.player.face(t.x, t.z);
    this.talkShot();
    st.gaze(this.tortugaHead(), st.polyHead());
    if (practice) {
      if (res.done) await st.say('tortuga', 'Prima! Du wirst immer sicherer.', 'Splendid! You’re getting more and more confident.');
      else await st.say('tortuga', 'Gut geübt! Komm wieder, wann immer du willst.', 'Good practice! Come back whenever you like.');
      return;
    }
    if (!res.done) {
      await st.say(
        'tortuga',
        'Eine Pause? Gute Idee. Komm wieder, wenn du bereit bist – wir machen dann genau da weiter.',
        'A break? Good idea. Come back when you’re ready – we’ll carry on right where we stopped.',
      );
      return;
    }
    audio.fanfare();
    void game.poly.celebrate();
    await st.say('tortuga', 'Donnerwetter! Du rechnest ja wie ein alter *Seebär*!', 'Blow me down! You calculate like an old *sea dog*!');
    await st.say('tortuga', 'Versprochen ist versprochen. Hier, mein bestes Schiffstau!', 'A promise is a promise. Here, my best ship’s rope!');
    state.setFlag('pierDone');
    state.addItem('rope');
    await ui.modals.itemFound('rope');
    await st.say(
      'tortuga',
      'Holz findest du auf der kleinen Insel im *Osten*. Früher führte ein Weg aus Steinen hinüber – aber der ist längst versunken.',
      'You’ll find wood on the little island to the *east*. There used to be a path of stones leading across – but it sank long ago.',
    );
    await st.say(
      'tortuga',
      'Am Ufer steht noch eine alte *Steintafel*. Vielleicht verrät sie dir, wie du hinüberkommst.',
      'There’s still an old *stone tablet* on the shore. Perhaps it will tell you how to get across.',
    );
    await st.say('pi', 'Osten – das ist auf der Karte *rechts*. Wie Plus auf dem Zahlenstrahl!', 'East – that’s *right* on the map. Like plus on the number line!');
  }

  // ---------- stone tablet, stepping stones, logs ----------

  private channelShot(): void {
    const pts = this.game.world.stones.points;
    const a = pts[0];
    const b = pts[pts.length - 1];
    const center = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
    this.game.cam.setShot(() => this.game.cam.fitWidth(center, b.x - a.x + 9, 38, 10), false, 1.6);
  }

  private async tablet(): Promise<void> {
    const { ui, st } = this;
    if (!state.flag('pierDone')) {
      await st.say('poly', 'Eine alte Steintafel voller Zahlen. Viele davon haben ein Minus davor …', 'An old stone tablet full of numbers. Lots of them have a minus in front …');
      await st.say('pi', 'Lern erst mal bei Opa Tortuga, was das Minus bedeutet. Dann kommen wir wieder.', 'First let Grandpa Tortuga teach you what the minus means. Then we’ll come back.');
      return;
    }
    if (state.flag('orderDone')) {
      const c = await st.ask('pi', 'Die Steine sind schon oben. Willst du trotzdem noch ein bisschen Ordnen üben?', 'The stones are already up. Do you want to practise ordering a bit more anyway?', [
        loc('Üben', 'Practise'),
        loc('Nein, danke', 'No, thanks'),
      ]);
      if (c === 0) await this.runOrder(true);
      return;
    }
    if (!state.flag('tabletSeen')) {
      await ui.dialog.say('note', loc('Ordne die Zahlen,\nund die Steine tragen dich.', 'Put the numbers in order,\nand the stones will carry you.'));
      await st.say('poly', 'Welche Steine?', 'What stones?');
      ui.hud.setVisible(false);
      this.channelShot();
      await wait(1.0);
      await st.say(
        'pi',
        'Da, im Wasser! Da liegen Steine mit Zahlen drauf – genau auf dem Weg zur kleinen Insel.',
        'There, in the water! There are stones with numbers on them – right on the way to the little island.',
      );
      await st.say('pi', 'Wenn du die Zahlen richtig ordnest, tauchen sie vielleicht auf!', 'If you put the numbers in the right order, maybe they’ll come up!');
      state.setFlag('tabletSeen');
      st.follow();
      ui.hud.setVisible(true);
    }
    if ((await st.ask('pi', 'Na, Käpt’n? Ordnen wir die Zahlen?', 'Well, Captain? Shall we put the numbers in order?', [LETS_GO, LATER])) === 0) await this.runOrder(false);
  }

  private async runOrder(practice: boolean): Promise<void> {
    const { game, ui, st } = this;
    const w = game.world;
    const rng = this.rng(2);
    const res = await runOrderPuzzle(this.ctx, {
      rng,
      stoneNumbers: practice ? genDistinct(rng, w.stones.points.length, -15, 15, { minNeg: 3 }) : this.stoneNums,
      startRound: practice ? 0 : state.progress('order'),
      onProgress: practice ? undefined : (r) => state.setProgress('order', r),
    });
    if (practice) {
      if (res.done) await st.say('pi', 'Alles in bester Ordnung! Haha – Ordnung, verstehst du?', 'Everything’s in perfect order! Haha – order, get it?');
      else await st.say('pi', 'Gut geübt, Käpt’n!', 'Good practice, Captain!');
      return;
    }
    if (!res.done) {
      await st.say('pi', 'Die Steine laufen nicht weg. Komm wieder, wenn du so weit bist!', 'The stones aren’t going anywhere. Come back when you’re ready!');
      return;
    }
    ui.hud.setVisible(false);
    this.channelShot();
    await wait(1.0);
    w.stones.setNumbers([...this.stoneNums].sort((a, b) => a - b));
    await w.stones.rise();
    w.updateStoneNav();
    this.hs.logs.approach = undefined;
    state.setFlag('orderDone');
    audio.fanfare();
    await st.say(
      'poly',
      'Die Steine tauchen auf! Und jetzt liegen sie der Reihe nach – von der kleinsten Zahl bis zur größten.',
      'The stones are coming up! And now they’re in order – from the smallest number to the biggest.',
    );
    await st.say(
      'pi',
      'Von links nach rechts, genau wie auf dem Zahlenstrahl. Los, hüpf rüber und hol das Holz!',
      'From left to right, just like on the number line. Go on, hop across and get the wood!',
    );
    st.follow();
    ui.hud.setVisible(true);
  }

  private async channelHint(): Promise<void> {
    const { st } = this;
    if (!state.flag('pierDone')) await st.say('pi', 'Frag erst mal Opa Tortuga. Der weiß bestimmt Rat.', 'Ask Grandpa Tortuga first. He’s sure to know what to do.');
    else if (!state.flag('tabletSeen')) await st.say('pi', 'Hier am Ufer steht doch die alte Steintafel. Schau sie dir mal an!', 'The old stone tablet is right here on the shore. Have a look at it!');
    else await st.say('pi', 'Ordne die Zahlen auf der Steintafel – dann tauchen die Steine auf!', 'Put the numbers on the stone tablet in order – then the stones will come up!');
  }

  private async channel(): Promise<void> {
    await this.st.say(
      'poly',
      'Da liegen Steine unter Wasser. Aber es ist zu tief zum Waten – und ein Zyklop schwimmt wie ein Stein.',
      'There are stones under the water. But it’s too deep to wade – and a cyclops swims like a stone.',
    );
    await this.channelHint();
  }

  private async logs(): Promise<void> {
    const { game, ui, st } = this;
    if (!game.world.stones.raised) {
      await st.say(
        'poly',
        'Da drüben auf der kleinen Insel liegen dicke Holzstämme! Aber wie komme ich da hin?',
        'There are thick logs over there on the little island! But how do I get there?',
      );
      await this.channelHint();
      return;
    }
    game.world.logPile.visible = false;
    state.addItem('logs');
    state.setFlag('logsTaken');
    await ui.modals.itemFound('logs');
    await st.say('pi', 'Äh … wo hast du die ganzen Stämme denn hingesteckt?', 'Er … where did you put all those logs?');
    await st.say('poly', 'Frag nicht.', 'Don’t ask.');
    await this.scouting();
  }

  /** Pi flies up, spots the message in the bottle on the west beach and comes back. */
  private async scouting(): Promise<void> {
    const { game, ui, st } = this;
    const { pi, player } = game;
    await st.say(
      'pi',
      'Seil und Holz hätten wir. Fehlt nur noch ein Segel. Warte hier, ich seh mich mal von oben um!',
      'Rope and wood – check. Now we just need a sail. Wait here, I’ll take a look from up high!',
    );
    ui.hud.setVisible(false);
    const p = player.pos.clone();
    game.cam.setShot({ pos: new THREE.Vector3(p.x - 4.5, p.y + 2.4, p.z + 6), look: new THREE.Vector3(p.x, p.y + 4.5, p.z) }, false, 1.6);
    audio.squawk();
    const up = new THREE.Vector3(p.x - 2, p.y + 13, p.z - 3);
    await pi.flyTo(() => up, 1.8);
    await st.cut(() => {
      game.world.bottle.visible = true;
      pi.root.position.set(-24, 9, 8);
      game.cam.setShot({ pos: new THREE.Vector3(-26, 6, 10), look: new THREE.Vector3(-32.4, 0, 2.5) }, true);
    });
    await pi.flyTo(() => this.bottlePerch.getWorldPosition(this.tmp), 2.0, this.bottlePerch);
    audio.squawk();
    await st.say('pi', 'KRAAH! Eine Flaschenpost! Hier unten am *Weststrand*!', 'SQUAWK! A message in a bottle! Down here on the *west beach*!');
    await st.cut(() => {
      pi.perchOn(game.poly.shoulder);
      st.follow(true);
    });
    ui.hud.setVisible(true);
    await st.say(
      'pi',
      'Bin wieder da! Am Weststrand schaukelt eine Flaschenpost im Wasser. Vielleicht steht drin, wo es ein Segel gibt!',
      'I’m back! There’s a message in a bottle bobbing in the water on the west beach. Maybe it says where to find a sail!',
    );
  }

  // ---------- message in a bottle & Captain Minusbeard's chest ----------

  private async bottle(): Promise<void> {
    const { game, ui, st } = this;
    const { player } = game;
    const b = SPOTS.bottle;
    const wade: P = { x: -31.4, z: 3.0 };
    const beach: P = { x: -29.75, z: 4.25 };
    ui.hud.setVisible(false);
    st.shot([wade, beach], { yaw: 0.75, dist: 5 });
    await player.walkPath([wade], 2.2);
    player.face(b.x, b.z);
    await wait(0.35);
    game.world.bottle.visible = false;
    audio.splash();
    state.addItem('bottle');
    await wait(0.3);
    await player.walkPath([beach], 2.6);
    await ui.modals.itemFound('bottle');
    st.follow();
    ui.hud.setVisible(true);
    await this.readBottle();
  }

  private async readBottle(): Promise<void> {
    const { ui, st } = this;
    await ui.dialog.say('note', NOTE, { sig: tr(loc('Käpt’n Minusbart', 'Captain Minusbeard')) });
    if (state.flag('bottleRead')) return;
    await st.say('poly', 'Pi! Da steht *dein* Name drin! Du kennst diesen Käpt’n Minusbart?', 'Pi! *Your* name is in there! You know this Captain Minusbeard?');
    await st.say(
      'pi',
      'Äh … ja. Er war mal mein Käpt’n. Netter Kerl – aber er hat Plus und Minus *ständig* verwechselt. Das Wrack da drüben ist seine *Minus Eins*.',
      'Er … yes. He used to be my captain. Nice fellow – but he *always* mixed up plus and minus. That wreck over there is his *Minus One*.',
    );
    await st.say('poly', 'Und gleich daneben liegt seine Truhe. Nichts wie hin!', 'And his chest is right next to it. Let’s go!');
    state.setFlag('bottleRead');
  }

  private async chest(): Promise<void> {
    const { st } = this;
    if (state.flag('chestOpen')) {
      const c = await st.ask('poly', 'Die Truhe ist leer. Aber das Zahlenschloss klickt immer noch so schön …', 'The chest is empty. But the combination lock still clicks so nicely …', [
        loc('Schloss üben', 'Practise the lock'),
        loc('Lieber nicht', 'Rather not'),
      ]);
      if (c === 0) await this.runLock(true);
      return;
    }
    if (!state.flag('bottleRead')) {
      await st.say(
        'poly',
        'Eine alte Schatztruhe mit einem Zahlenschloss! Ohne einen Hinweis bekomme ich die nie auf.',
        'An old treasure chest with a combination lock! Without a clue I’ll never get it open.',
      );
      await st.say('pi', 'Halt dein Auge offen, Großer. Vielleicht findet sich irgendwo ein Hinweis.', 'Keep your eye peeled, big fella. Maybe there’s a clue somewhere.');
      return;
    }
    const c = await st.ask(
      'pi',
      'Käpt’n Minusbarts Truhe! Knackst du das Schloss? Aber denk dran: ausrechnen, nicht raten!',
      'Captain Minusbeard’s chest! Will you crack the lock? But remember: work it out, don’t guess!',
      [LETS_GO, LATER],
    );
    if (c === 0) await this.runLock(false);
  }

  private async runLock(practice: boolean): Promise<void> {
    const { game, ui, st } = this;
    const res = await runLockPuzzle(this.ctx, {
      rng: this.rng(3),
      startRound: practice ? 0 : state.progress('lock'),
      onProgress: practice ? undefined : (r) => state.setProgress('lock', r),
    });
    if (practice) {
      if (res.done) await st.say('pi', 'Klick, klack – geknackt! Du bist ein echter Schlossknacker.', 'Click, clack – cracked! You’re a real safecracker.');
      else await st.say('pi', 'Gut geübt!', 'Good practice!');
      return;
    }
    if (!res.done) {
      await st.say('pi', 'Das Schloss rostet schon nicht weg. Versuch’s später noch mal!', 'The lock won’t rust away. Try again later!');
      return;
    }
    ui.hud.setVisible(false);
    const p = game.player.pos;
    st.shot([{ x: p.x, z: p.z }, SPOTS.chest], { yaw: 0.35, dist: 4.2 });
    audio.creak();
    await game.world.openChest();
    state.setFlag('chestOpen');
    state.addItem('sail');
    await ui.modals.itemFound('sail');
    state.addItem('hat');
    await ui.modals.itemFound('hat', loc('Und noch etwas!', 'And there’s more!'));
    game.poly.setHat(true);
    ui.dialog.polyHat = true;
    audio.fanfare();
    // Poly shows off the hat: close-up, turned to the camera and looking into it.
    const portrait = st.shotOf([{ x: p.x, z: p.z }], { yaw: 0.35, dist: 3.9, height: 0.5, lookY: 1.4 });
    game.player.face(portrait.pos.x, portrait.pos.z);
    st.gaze(portrait.pos);
    game.cam.setShot(portrait, false, 3);
    void game.poly.celebrate();
    await st.say('poly', 'Ein echter Dreispitz! Wie sehe ich aus?', 'A real tricorn hat! How do I look?');
    await st.say('pi', 'Wie ein richtiger Käpt’n. Ein *einäugiger* Käpt’n – ganz klassisch!', 'Like a proper captain. A *one-eyed* captain – a true classic!');
    st.gaze(null);
    await st.say(
      'pi',
      'Seil, Holz, Segel – wir haben alles! Ab zum Bauplatz am Strand, gleich östlich von Opa Tortugas Steg.',
      'Rope, wood, sail – we’ve got everything! Off to the building spot on the beach, just east of Grandpa Tortuga’s pier.',
    );
    st.follow();
    ui.hud.setVisible(true);
  }

  // ---------- raft ----------

  private async shipyard(): Promise<void> {
    const { game, ui, st } = this;
    const missing = (['rope', 'logs', 'sail'] as ItemId[]).filter((i) => !state.hasItem(i));
    if (missing.length) {
      const list = joinLoc(
        missing.map((i) => ITEMS[i].name),
        ', ',
      );
      await ui.dialog.say(
        'poly',
        loc(`Hier will ich mein Floß bauen. Mir fehlt aber noch: *${list.de}*.`, `This is where I’ll build my raft. But I still need: *${list.en.toLowerCase()}*.`),
      );
      return;
    }
    await st.say('poly', 'Seil, Holz und Segel – jetzt wird gebaut!', 'Rope, wood and sail – time to build!');
    ui.hud.setVisible(false);
    await ui.fade.to(1, 0.6);
    for (let i = 0; i < 5; i++) {
      audio.hammer();
      await wait(0.42);
    }
    state.setFlag('raftBuilt');
    for (const i of ['logs', 'rope', 'sail'] as ItemId[]) state.removeItem(i);
    game.world.setRaftBuilt(true);
    game.player.teleport(STEM.x, STEM.z, Math.PI / 2);
    st.shot([STEM, SPOTS.raftWater], { yaw: 0.3, dist: 5.5 }, true);
    await ui.fade.to(0, 0.8);
    audio.fanfare();
    void game.poly.celebrate();
    await st.say('poly', 'Fertig! Mein eigenes Floß! Ich taufe es auf den Namen … *Plus Eins*!', 'Done! My very own raft! I name her … *Plus One*!');
    await st.say('pi', 'Plus Eins? Als Gegenstück zu Käpt’n Minusbarts *Minus Eins*?', 'Plus One? As a counterpart to Captain Minusbeard’s *Minus One*?');
    await st.say('poly', 'Genau. Plus eins und minus eins – das sind Gegenzahlen!', 'Exactly. Plus one and minus one – they’re opposite numbers!');
    await st.say('pi', 'Und zusammen ergeben sie … *null*. Hoffentlich kein schlechtes Omen.', 'And together they make … *zero*. Let’s hope that’s not a bad omen.');
    await st.say('pi', 'Wenn du bereit bist: Steig aufs Floß, und dann Kurs auf die Riff-Insel!', 'When you’re ready: climb aboard, and then set course for Reef Island!');
    st.follow();
    ui.hud.setVisible(true);
  }

  private async raft(): Promise<void> {
    const { st } = this;
    const sailed = state.flag('sailed');
    const c = sailed
      ? await st.ask('pi', 'Lust auf eine Proberunde?', 'Fancy a practice trip?', [CAST_OFF, NOT_YET])
      : await st.ask('pi', 'Bereit für die große Fahrt zur Riff-Insel?', 'Ready for the big voyage to Reef Island?', [CAST_OFF, NOT_YET]);
    if (c === 0) await this.runSail(sailed);
  }

  private async runSail(practice: boolean): Promise<void> {
    const { ui, st, voyage } = this;
    ui.hud.setVisible(false);
    const start = practice ? 0 : state.progress('sail');
    if (start === 0) {
      await voyage.board();
      await st.say('pi', 'Leinen los! Kurs Nordost!', 'Cast off! Course north-east!');
      await voyage.sailTo(voyage.castOff, 4);
      if (!practice) {
        await st.say(
          'pi',
          'Bis zur Riff-Insel sind es drei Etappen. Der *Wind* schiebt uns ins Plus, die *Strömung* zieht uns ins Minus.',
          'It’s three legs to Reef Island. The *wind* pushes us into the plus, the *current* pulls us into the minus.',
        );
        await st.say(
          'pi',
          'Wähle die Karten so, dass wir genau am Ziel ankommen – und nie auf einem Riff anhalten!',
          'Pick the cards so that we arrive exactly at the goal – and never stop on a reef!',
        );
      }
    } else {
      await st.cut(() => voyage.place(voyage.legEnd(start - 1, SAIL_LEGS)));
      await st.say('pi', 'Weiter geht’s, Käpt’n – da, wo wir umgedreht haben!', 'Onwards, Captain – from where we turned back!');
    }
    const res = await runSailPuzzle(this.ctx, {
      rng: this.rng(4),
      startRound: start,
      afterLeg: async (i) => {
        const line = AFTER_LEG[i];
        await Promise.all([voyage.sailTo(voyage.legEnd(i, SAIL_LEGS)), line ? ui.dialog.say('pi', line) : null]);
      },
      onProgress: practice ? undefined : (r) => state.setProgress('sail', r),
    });
    ui.hud.setVisible(false);
    if (!res.done) {
      await this.backToPier();
      await st.say('pi', 'Zurück am Steg. Kein Problem – das Meer läuft nicht weg!', 'Back at the pier. No problem – the sea isn’t going anywhere!');
      return;
    }
    if (practice) {
      await st.say('pi', 'Gut gesegelt! An Land gehen wir aber erst in Teil 2. Zurück zum Steg!', 'Well sailed! But we only go ashore in part 2. Back to the pier!');
      await this.backToPier();
      return;
    }
    await this.arrival();
  }

  private async backToPier(): Promise<void> {
    const { game, ui, st, voyage } = this;
    await st.cut(() => {
      voyage.stop();
      game.world.setRaftBuilt(true);
      game.player.teleport(STEM.x, STEM.z, Math.PI / 2);
      st.follow(true);
    });
    ui.hud.setVisible(true);
  }

  private async arrival(): Promise<void> {
    const { game, ui, st } = this;
    ui.hud.setVisible(false);
    game.cam.setShot({ pos: new THREE.Vector3(126, 8, -116), look: new THREE.Vector3(130, -1.4, -142) }, false, 1.2);
    audio.fanfare();
    void game.poly.celebrate();
    await st.say('poly', 'Land in Sicht! Die *Riff-Insel*! Wir haben es geschafft!', 'Land ho! *Reef Island*! We made it!');
    await st.say('pi', 'Sauber navigiert, Käpt’n Poly! Und das Floß ist sogar noch ganz.', 'Neat navigating, Captain Poly! And the raft is even still in one piece.');
    await st.say(
      'narrator',
      'So erreichte Poly die Riff-Insel. Welche Abenteuer dort auf ihn warten? Das ist eine andere Geschichte …',
      'And so Poly reached Reef Island. What adventures await him there? That is another story …',
    );
    state.setFlag('sailed');
    state.setPos(YARD_APPROACH.x, YARD_APPROACH.z);
    state.save();
    await ui.modals.endCard(
      loc('Kapitel 1 geschafft!', 'Chapter 1 complete!'),
      loc(
        'Poly hat den Zahlenstrahl erobert, negative Zahlen geordnet, Käpt’n Minusbarts Schloss geknackt und ist mit der „Plus Eins“ zur Riff-Insel gesegelt. Du kannst jetzt ganze Zahlen addieren und subtrahieren!',
        'Poly conquered the number line, put negative numbers in order, cracked Captain Minusbeard’s lock and sailed the “Plus One” to Reef Island. You can now add and subtract integers!',
      ),
    );
    await ui.fade.to(1, 0.8);
    location.reload();
  }

  // ---------- Pi's help & inventory ----------

  private async piHint(): Promise<void> {
    const { st } = this;
    audio.squawk();
    switch (this.target()) {
      case 'tortuga':
        if (!state.flag('metTortuga'))
          await st.say('pi', 'Geh zu Opa Tortuga, unten am Steg. Der weiß bestimmt, wo wir ein Seil herbekommen.', 'Go to Grandpa Tortuga, down by the pier. He’s sure to know where we can get a rope.');
        else
          await st.say(
            'pi',
            'Opa Tortuga wartet am Steg. Löse seine Aufgaben auf dem Zahlensteg, dann bekommst du das Seil!',
            'Grandpa Tortuga is waiting by the pier. Solve his tasks on the number pier and you’ll get the rope!',
          );
        break;
      case 'tablet':
        if (!state.flag('tabletSeen'))
          await st.say(
            'pi',
            'Opa Tortuga meinte, im *Osten* steht eine Steintafel. Osten ist auf der Karte rechts – wie Plus!',
            'Grandpa Tortuga said there’s a stone tablet in the *east*. East is right on the map – like plus!',
          );
        else
          await st.say(
            'pi',
            'Ordne die Zahlen auf der Steintafel, dann tauchen die Steine auf. Denk an den Zahlenstrahl: Links ist klein, rechts ist groß!',
            'Put the numbers on the stone tablet in order, then the stones will come up. Think of the number line: left is small, right is big!',
          );
        break;
      case 'logs':
        await st.say('pi', 'Die Steine sind oben! Hüpf rüber zur kleinen Insel im Osten und hol das Holz.', 'The stones are up! Hop across to the little island in the east and get the wood.');
        break;
      case 'bottle':
        if (state.hasItem('bottle'))
          await st.say('pi', 'Lies doch mal die Flaschenpost! Du findest sie unten bei deinen Sachen.', 'Why not read the message in the bottle? You’ll find it down with your things.');
        else await st.say('pi', 'Die Flaschenpost schaukelt am *Weststrand* im Wasser. Hol sie dir!', 'The message in a bottle is bobbing in the water on the *west beach*. Go and get it!');
        break;
      case 'chest':
        await st.say(
          'pi',
          'Die Truhe liegt am Strand neben dem Wrack der *Minus Eins*. Rechne die Zahlen fürs Schloss genau aus!',
          'The chest is on the beach next to the wreck of the *Minus One*. Work out the numbers for the lock carefully!',
        );
        break;
      case 'raftSpot':
        await st.say(
          'pi',
          'Wir haben alles! Ab zum Bauplatz am Strand, gleich östlich von Opa Tortugas Steg.',
          'We’ve got everything! Off to the building spot on the beach, just east of Grandpa Tortuga’s pier.',
        );
        break;
      case 'raft':
        await st.say('pi', 'Die *Plus Eins* liegt am Steg bereit. Steig auf und segle zur Riff-Insel!', 'The *Plus One* is ready at the pier. Climb aboard and sail to Reef Island!');
        break;
      default:
        await st.say(
          'pi',
          'Kapitel 1 hast du geschafft! Wenn du magst, übe noch ein bisschen: bei Opa Tortuga, an der Steintafel, an der Truhe – oder mit einer Proberunde auf dem Floß.',
          'You’ve completed chapter 1! If you like, practise a bit more: with Grandpa Tortuga, at the stone tablet, at the chest – or with a practice trip on the raft.',
        );
    }
  }

  private onItem(id: ItemId): void {
    const { game, ui, st } = this;
    if (game.mode !== 'explore' || game.paused || ui.dialog.open || ui.modals.open) return;
    void game.run(async () => {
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
      }
    });
  }
}
