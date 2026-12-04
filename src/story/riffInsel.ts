import * as THREE from 'three';
import { IS_TOUCH, type Game } from '../engine/game';
import type { HotspotDef } from '../engine/hotspots';
import type { Shot } from '../engine/camera';
import { clamp, ease, lerp, tasks, tween, wait } from '../engine/tween';
import type { UI } from '../ui/ui';
import type { Goal } from '../ui/hud';
import type { Speaker } from '../ui/dialog';
import { loc, type Loc } from '../loc';
import { state, type ItemId, type SaveData } from '../state';
import { audio } from '../audio';
import { MAGIC_BASE } from '../math/magic';
import { SAIL2_LEGS } from '../math/sailing2';
import { RIFF_C, riffLocal, terrainHeight } from '../world/terrain';
import { RIFF_SPOTS } from '../world/riffLayout';
import { BELL_FLOAT, BELL_H, SHIP_FLOAT, SHIP_SUNK, type RiffWorld } from '../world/riff';
import { Fx } from '../world/fx';
import { waveHeight } from '../world/ocean';
import { runBellPuzzle, runRaisePuzzle } from '../puzzles/bellPuzzle';
import { runWallPuzzle } from '../puzzles/wallPuzzle';
import { runCannonPuzzle } from '../puzzles/cannonPuzzle';
import { runMagicPuzzle } from '../puzzles/magicPuzzle';
import { runProphecyPuzzle } from '../puzzles/prophecyPuzzle';
import { runVoyagePuzzle, voyageLeg } from '../puzzles/sail2Puzzle';
import { cheatOut, type P } from './stage';
import { Chapter, type ChapterHost } from './chapter';
import { ShipVoyage } from './shipVoyage';
import { CannonRange } from './cannonRange';
import { Polyline } from './route';

const ISLAND = loc('Riff-Insel', 'Reef Island');
const LETS_GO = loc('Los geht’s!', 'Let’s go!');
const LATER = loc('Später', 'Later');
const CAST_OFF = loc('Leinen los!', 'Cast off!');
const NOT_YET = loc('Noch nicht', 'Not yet');
const PRACTISE = loc('Noch mal üben', 'Practise again');
const TIP = loc('Einen Tipp, bitte', 'A tip, please');
const BYE = loc('Tschüss!', 'Bye!');
const PLUS_ZWEI = loc('Plus Zwei', 'Plus Two');
const MINUS_ZWEI = loc('Minus Zwei', 'Minus Two');

const L = riffLocal;
/** Where Poly stands to talk to Egon at his helmet. */
const EGON_TALK = L(14.25, 5.25);
/** The end of the jetty, between the bell and the ship's mooring. */
const DOCK_END = L(10.75, -0.25);
const EGON_DOCK = L(11.5, 0.8);
const DIVE_SIGN = L(16.7, 1.5);
const DIVE_SIGN_FRONT = L(14.6, 0.4);
const CORAL_VIEW = L(10.25, 10.75);
const GATE_VIEW = L(-14, -6.1);
const CRANE = L(10.4, -1.15);
const BOOM_LEN = 3;
/** Depth of the Minus Zwei after the first raising stage. */
const SHIP_HANG = -6;
const EGON_YAW = -1.1;

/** Story flags in the order the player reaches them. */
const FLAGS = [
  'riffIntro',
  'metEgon',
  'bellDone',
  'shipRaised',
  'wallDone',
  'practiceDone',
  'gateOpen',
  'magicDone',
  'chartFound',
  'sailed2',
];

/** Random-generator keys of the puzzles (also their progress keys). */
const RNG = { bell: 1, raise: 2, wall: 3, cannon: 4, rock: 5, magic: 6, prophecy: 7, voyage: 8 } as const;

/** Who or what the story currently points the player to. */
type Target = 'egon' | 'powder' | 'ship' | 'oktavia' | 'voyage' | null;

/** Chapter 2 on Reef Island: Egon's diving bell, the Minus Zwei, the reef gate and Oktavia's sea chart. */
export class RiffStory extends Chapter {
  readonly island = 'riff';
  readonly name = ISLAND;
  readonly flags = FLAGS;

  private readonly voyage: ShipVoyage;
  private readonly fx: Fx;
  /** Pi's perch on top of the coral that wrecks the raft. */
  private readonly coralPerch = new THREE.Object3D();
  private readonly tmp = new THREE.Vector3();
  private _range: CannonRange | null = null;
  private hotspotsReady = false;
  /** Bumped to cancel Egon's current walk. */
  private egonToken = 0;

  constructor(game: Game, ui: UI, host: ChapterHost) {
    super(game, ui, host);
    this.voyage = new ShipVoyage(game);
    this.fx = new Fx(game.scene);
    const coral = game.world.riff.coral;
    coral.updateWorldMatrix(true, false);
    this.coralPerch.position.copy(coral.localToWorld(new THREE.Vector3(0.75, 1.02, -0.45)));
    this.coralPerch.rotation.y = 1.2;
    game.scene.add(this.coralPerch);
    // the boulder hides Poly on the gate beach; it stays solid in cinematic shots (looks, cannon shots) and on the title
    const gate = RIFF_SPOTS.gateRock;
    game.world.occluders.add(game.world.riff.gateRock, gate.x, gate.z, 11.5, {
      radius: 3.8,
      when: () => game.mode !== 'title' && !game.cam.inShot,
    });
  }

  private get riff(): RiffWorld {
    return this.game.world.riff;
  }

  /** The 3D cannon range, built on first use (it measures the ship). */
  private get range(): CannonRange {
    return (this._range ??= new CannonRange(this.game));
  }

  override onSpeak(who: Speaker, on: boolean): void {
    if (who === 'egon') this.riff.egon.talking = on;
    else if (who === 'oktavia') this.riff.oktavia.talking = on;
  }

  toTitle(): void {
    const { game } = this;
    this.ui.hud.setVisible(false);
    this.restoreWorld();
    game.poly.setHat(true);
    game.titleOrbit = { focus: new THREE.Vector3(RIFF_C.x, 0, RIFF_C.z), radius: 45, height: 22 };
    game.startTitle();
    const p = game.world.nav.nearestWalkable(RIFF_C.x + 15, RIFF_C.z, 8) ?? { x: RIFF_C.x + 15, z: RIFF_C.z };
    game.player.teleport(p.x, p.z, Math.PI);
    game.pi.perchOn(game.poly.shoulder);
  }

  async begin(continued: boolean): Promise<void> {
    const { game, ui, st } = this;
    await ui.fade.to(1, 0.35);
    this.setupHotspots();
    this.restoreWorld();
    ui.hud.setIsland(ISLAND);
    if (!state.flag('riffIntro')) {
      await game.run(() => this.intro());
      game.startExplore();
      return;
    }
    const nav = game.world.nav;
    const saved = state.data.pos;
    let p: P | null = saved ? { x: saved[0], z: saved[1] } : null;
    if (p && !nav.isWalkable(p.x, p.z)) p = nav.nearestWalkable(p.x, p.z, 6);
    p ??= nav.nearestWalkable(RIFF_SPOTS.ashore.x, RIFF_SPOTS.ashore.z, 6) ?? RIFF_SPOTS.ashore;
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
   * Debug shortcut (?debug): new game with all story flags up to `upTo` set, then optionally use a
   * hotspot (e.g. 'egon') or play a scene ('dive', 'raise', 'wall', 'cannon', 'rock', 'okt', 'magic',
   * 'prophecy', 'voyage', 'arrival').
   */
  async dbg(upTo: string, what?: string): Promise<void> {
    const n = FLAGS.indexOf(upTo);
    const reached = (f: string) => n >= FLAGS.indexOf(f);
    this.ui.title.hide();
    state.newGame(4242, (d) => {
      this.host.preset('riff', d);
      for (let i = 0; i <= n; i++) d.flags[FLAGS[i]] = true;
      if (reached('magicDone')) d.flags.metOktavia = true;
    });
    if (reached('riffIntro') && !reached('bellDone')) state.removeItem('hat');
    if (reached('wallDone')) state.addItem('cannonballs');
    if (reached('chartFound')) state.addItem('chart');
    if (n < 0) {
      void this.begin(false);
      return;
    }
    await this.begin(false);
    if (!what) return;
    const { game, st } = this;
    const go = (s: P) => {
      const p = game.world.nav.nearestWalkable(s.x, s.z, 4) ?? s;
      game.player.teleport(p.x, p.z);
      st.follow(true);
    };
    const h = game.hotspots.get(what);
    if (h) {
      go(h.approach ?? game.hotspots.center(h));
      void game.useHotspot(h);
      return;
    }
    const scenes: Record<string, () => Promise<void>> = {
      dive: () => {
        go(DOCK_END);
        return this.withEgon(() => this.runBell(false));
      },
      raise: () => {
        go(DOCK_END);
        return this.withEgon(() => this.runRaise());
      },
      wall: () => {
        go(RIFF_SPOTS.powderFront);
        return this.runWall(false);
      },
      cannon: () => this.onShip(async () => void (await this.practice(false))),
      rock: () => this.shipToGate(),
      okt: () => this.oktaviaArrives(),
      magic: () => {
        go(RIFF_SPOTS.oktaviaFront);
        return this.withOktavia(() => this.runMagic(false));
      },
      prophecy: () => {
        go(RIFF_SPOTS.oktaviaFront);
        return this.withOktavia(() => this.runProphecy(false));
      },
      voyage: () => this.runVoyage(),
      arrival: () => {
        this.voyage.place(this.voyage.route.total);
        return this.arrival();
      },
    };
    const scene = scenes[what];
    if (scene) void game.run(scene);
  }

  complete(d: SaveData): void {
    for (const f of [...FLAGS, 'metOktavia']) d.flags[f] = true;
    for (const i of ['hat', 'cannonballs', 'chart'] as ItemId[]) if (!d.items.includes(i)) d.items.push(i);
  }

  // ---------- setup ----------

  private setupHotspots(): void {
    if (this.hotspotsReady) return;
    this.hotspotsReady = true;
    const { game } = this;
    const r = this.riff;
    const marker = (...ts: Target[]) => () => state.flag('riffIntro') && game.mode === 'explore' && ts.includes(this.target());
    const add = (def: HotspotDef) =>
      game.hotspots.add({ ...def, enabled: () => game.world.island === 'riff' && (def.enabled?.() ?? true) });

    add({
      id: 'egon',
      label: () => (state.flag('metEgon') ? loc('Egon', 'Egon') : loc('Taucherhelm', 'Diving helmet')),
      ...RIFF_SPOTS.egon,
      follow: r.egon.root,
      radius: 0.8,
      height: 1.2,
      approach: EGON_TALK,
      enabled: () => !this.voyage.active,
      marker: marker('egon'),
      use: () => this.egon(),
    });
    add({
      id: 'powder',
      label: loc('Pulverkammer', 'Powder room'),
      ...RIFF_SPOTS.powderDoor,
      radius: 1.2,
      height: 2.6,
      approach: RIFF_SPOTS.powderFront,
      marker: marker('powder'),
      use: () => this.powder(),
    });
    add({
      id: 'ship',
      label: loc('Schiff „Plus Zwei“', 'Ship “Plus Two”'),
      ...RIFF_SPOTS.ship,
      radius: 2.5,
      height: 4,
      approach: DOCK_END,
      enabled: () => state.flag('shipRaised') && !this.voyage.active,
      marker: marker('ship', 'voyage'),
      use: () => this.ship(),
    });
    add({
      id: 'oktavia',
      label: loc('Oktavia', 'Oktavia'),
      ...RIFF_SPOTS.oktavia,
      y: r.magic.position.y,
      radius: 1.6,
      height: 2.2,
      approach: RIFF_SPOTS.oktaviaFront,
      enabled: () => state.flag('gateOpen') && r.oktavia.root.visible,
      marker: marker('oktavia'),
      use: () => this.oktavia(),
    });
    add({
      id: 'bell',
      label: loc('Taucherglocke', 'Diving bell'),
      ...RIFF_SPOTS.bell,
      follow: r.bell,
      radius: 1.1,
      height: 2.4,
      approach: DOCK_END,
      enabled: () => !this.voyage.active,
      use: () => this.bellLook(),
    });
    add({
      id: 'diveSign',
      label: loc('Schild', 'Sign'),
      ...DIVE_SIGN,
      radius: 0.5,
      approach: DIVE_SIGN_FRONT,
      use: () => this.diveSign(),
    });
    add({
      id: 'coral',
      label: loc('Koralle', 'Coral'),
      ...RIFF_SPOTS.coral,
      y: -0.6,
      radius: 1.6,
      height: 1.6,
      approach: CORAL_VIEW,
      use: () => this.coralLook(),
    });
    add({
      id: 'gateRock',
      label: () => (state.flag('gateOpen') ? loc('Riff-Tor', 'Reef gate') : loc('Felsbrocken', 'Boulder')),
      ...RIFF_SPOTS.gateRock,
      radius: 2,
      height: 3,
      approach: GATE_VIEW,
      use: () => this.gateLook(),
    });
  }

  /** Puts the island into the state the save describes. */
  private restoreWorld(): void {
    const { game, ui } = this;
    const r = this.riff;
    this.voyage.stop();
    this._range?.clear();
    game.world.setRaftBuilt(false);
    this.resetRaft();
    const raised = state.flag('shipRaised') || state.progress('raise') >= 2;
    const hanging = !raised && state.progress('raise') >= 1;
    r.setShipName(state.flag('shipRaised') ? PLUS_ZWEI : MINUS_ZWEI);
    r.setShipAfloat(raised);
    if (hanging) {
      r.ship.visible = true;
      r.ship.position.y = SHIP_HANG;
    }
    if (raised || hanging) r.parkBell();
    else {
      const b = RIFF_SPOTS.bell;
      r.aimBoom(b.x, b.z);
      r.bell.position.set(b.x, BELL_FLOAT, b.z);
      r.bell.rotation.set(0, 0, 0);
      r.bellFloating = true;
    }
    r.setPowderDoor(state.flag('wallDone') ? 1 : 0);
    r.setGateOpen(state.flag('gateOpen'));
    this.placeOktavia(state.flag('gateOpen'));
    r.setMagicNumbers(state.flag('magicDone') ? MAGIC_BASE : new Array<number | null>(9).fill(null));
    const hat = state.hasItem('hat');
    game.poly.setHat(hat);
    ui.dialog.polyHat = hat;
    this.egonHome();
    r.egon.hideAt(state.flag('metEgon') ? 0 : 1);
  }

  private target(): Target {
    if (!state.flag('shipRaised')) return 'egon';
    if (!state.flag('wallDone')) return 'powder';
    if (!state.flag('gateOpen')) return 'ship';
    if (!state.flag('chartFound')) return 'oktavia';
    if (!state.flag('sailed2')) return 'voyage';
    return null;
  }

  /** Done goals plus the next open one (at least two), the last three of them. */
  refreshGoals(): void {
    if (!this.started) {
      this.ui.hud.setGoals(null);
      return;
    }
    const all: [Loc, string][] = [
      [loc('Hut zurückholen', 'Get the hat back'), 'bellDone'],
      [loc('Ein Schiff besorgen', 'Get a ship'), 'shipRaised'],
      [loc('Kanonenkugeln besorgen', 'Get cannonballs'), 'wallDone'],
      [loc('Das Riff-Tor freischießen', 'Blast the reef gate open'), 'gateOpen'],
      [loc('Eine Seekarte besorgen', 'Get a sea chart'), 'chartFound'],
      [loc('Zum Piratenhafen segeln', 'Sail to Pirate Harbour'), 'sailed2'],
    ];
    const goals: Goal[] = [];
    for (const [text, flag] of all) {
      const done = state.flag(flag);
      goals.push({ text, done });
      if (!done && goals.length >= 2) break;
    }
    this.ui.hud.setGoals(goals.slice(-3));
  }

  // ---------- camera & effects ----------

  /** On upright screens the camera moves further away from what it looks at. */
  private framed(pos: THREE.Vector3, look: THREE.Vector3): Shot {
    if (this.game.cam.aspect < 1) pos.sub(look).multiplyScalar(1.35).add(look);
    return { pos, look };
  }

  /** Fixed camera at riff-local (px, py, pz) looking at riff-local (lx, ly, lz). */
  private fixed(px: number, py: number, pz: number, lx: number, ly: number, lz: number): Shot {
    const p = L(px, pz);
    const l = L(lx, lz);
    return this.framed(new THREE.Vector3(p.x, py, p.z), new THREE.Vector3(l.x, ly, l.z));
  }

  /** A point on the moored ship, in ship coordinates. */
  private moored(x: number, y: number, z: number): THREE.Vector3 {
    const m = RIFF_SPOTS.ship;
    return new THREE.Vector3(m.x - 1.4 * x, SHIP_FLOAT + 1.4 * y, m.z - 1.4 * z);
  }

  /** Over the stern onto the deck of the moored ship. */
  private deckShot(): Shot {
    return this.framed(this.moored(-3.2, 6.2, -8.5), this.moored(0.6, 3.2, 1.5));
  }

  /** From the lagoon onto the port side of the Plus Zwei, wherever she lies: Egon between her cannons, Poly at the helm. */
  private gunShot(): Shot {
    const r = this.riff;
    // upright screens: further forward, so that Egon and Poly both fit into the narrow frame
    if (this.game.cam.aspect < 1) return { pos: r.shipPoint(8, 5.5, 5), look: r.shipPoint(0.3, 3, -1.5) };
    return { pos: r.shipPoint(6, 6, 0.5), look: r.shipPoint(0, 2.8, -1) };
  }

  /** The boulder plugging the reef gate between its two banks, seen from the north-east, clear of the moored ship. */
  private gateShot(): Shot {
    return this.fixed(-2, 8, -9, -15.5, 3, -4);
  }

  /** Shakes the camera around `base` for `dur` seconds, then settles on it. */
  private async shake(base: Shot, amount: number, dur: number): Promise<void> {
    const { game } = this;
    const t0 = game.time;
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    game.cam.setShot(
      () => {
        const t = game.time - t0;
        const a = amount * Math.max(0, 1 - t / dur);
        pos.set(Math.sin(t * 61) * a, Math.sin(t * 47 + 1) * a * 0.7, Math.cos(t * 53) * a);
        look.copy(base.look).addScaledVector(pos, 0.5);
        pos.add(base.pos);
        return { pos, look };
      },
      false,
      40,
    );
    await wait(dur);
    game.cam.setShot(base, false, 40);
  }

  /** Bubbles rising at (x, z) for `dur` seconds. */
  private bubbles(x: number, z: number, dur: number, radius = 0.6): void {
    let t = 0;
    let spray = 0;
    let ring = 0;
    tasks.add((dt) => {
      t += dt;
      const now = this.game.time;
      if (t >= spray) {
        spray += 0.08;
        const a = Math.random() * Math.PI * 2;
        const d = Math.random() * radius;
        const px = x + Math.cos(a) * d;
        const pz = z + Math.sin(a) * d;
        this.fx.spray(new THREE.Vector3(px, waveHeight(px, pz, now) + 0.02, pz), 3, 1.2, 0.06);
      }
      if (t >= ring) {
        ring += 0.6;
        this.fx.ring(new THREE.Vector3(x, waveHeight(x, z, now) + 0.03, z), radius + 0.5);
        audio.bubbles(3);
      }
      return t >= dur;
    });
  }

  // ---------- the hat ----------

  /** A free copy of Poly's hat, exactly where the hat is now. */
  private hatCopy(): THREE.Object3D {
    const { poly, scene } = this.game;
    poly.hat.updateWorldMatrix(true, false);
    const c = poly.hat.clone();
    poly.hat.matrixWorld.decompose(c.position, c.quaternion, c.scale);
    c.visible = true;
    scene.add(c);
    return c;
  }

  /** The copy flies onto Poly's head, spinning, and becomes his hat again. */
  private async hatToHead(c: THREE.Object3D): Promise<void> {
    const { poly } = this.game;
    const p0 = c.position.clone();
    const q0 = c.quaternion.clone();
    const p1 = new THREE.Vector3();
    const q1 = new THREE.Quaternion();
    const s1 = new THREE.Vector3();
    const spin = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    audio.whoosh();
    await tween(1.1, (k) => {
      poly.hat.updateWorldMatrix(true, false);
      poly.hat.matrixWorld.decompose(p1, q1, s1);
      c.position.lerpVectors(p0, p1, k);
      c.position.y += Math.sin(k * Math.PI) * 1.6;
      spin.setFromAxisAngle(up, (1 - k) * Math.PI * 4);
      c.quaternion.slerpQuaternions(q0, q1, k).premultiply(spin);
    });
    c.removeFromParent();
    poly.setHat(true);
    this.ui.dialog.polyHat = true;
    audio.pickup();
  }

  // ---------- bell & ship ----------

  /** The crane swings the bell out of the water onto its parking spot on the jetty. */
  private async swingBellAway(): Promise<void> {
    const r = this.riff;
    const angle = (p: P) => Math.atan2(p.z - CRANE.z, -(p.x - CRANE.x));
    const p0 = r.bell.position.clone();
    const a0 = angle(p0);
    r.parkBell();
    const a1 = angle(r.bell.position);
    const y1 = r.bell.position.y;
    r.aimBoom(p0.x, p0.z);
    r.bell.position.copy(p0);
    audio.creak();
    await tween(3, (k) => {
      const a = lerp(a0, a1, k);
      const x = CRANE.x - Math.cos(a) * BOOM_LEN;
      const z = CRANE.z + Math.sin(a) * BOOM_LEN;
      r.aimBoom(x, z);
      r.bell.position.set(x, lerp(p0.y, y1, k) + Math.sin(k * Math.PI) * 0.8, z);
    });
    audio.clank();
    r.parkBell();
  }

  /** Lifts the ship from depth `from` to `to`, rocking a little, with bubbles. */
  private async shipRise(from: number, to: number, dur: number): Promise<void> {
    const r = this.riff;
    const m = RIFF_SPOTS.ship;
    r.shipBob = false;
    r.ship.visible = true;
    r.ship.position.y = from;
    this.bubbles(m.x, m.z, dur, 2.2);
    audio.creak();
    await tween(dur, (k) => {
      r.ship.position.y = lerp(from, to, k);
      r.ship.rotation.z = Math.sin(k * Math.PI * 3) * 0.05 * (1 - k);
    });
    r.ship.rotation.z = 0;
  }

  // ---------- Egon & Oktavia ----------

  private egonHome(): void {
    const e = this.riff.egon;
    const h = RIFF_SPOTS.egon;
    this.egonToken++;
    e.walking = false;
    e.faceYaw = null;
    e.root.position.set(h.x, terrainHeight(h.x, h.z), h.z);
    e.root.rotation.y = EGON_YAW;
    e.homeYaw = EGON_YAW;
  }

  /** Egon walks along `pts` (cancelling any earlier walk), then turns to `endYaw`. */
  private egonWalk(pts: P[], endYaw: number, speed = 2.2): Promise<void> {
    const e = this.riff.egon;
    const world = this.game.world;
    const token = ++this.egonToken;
    const p0 = e.root.position;
    const path = new Polyline([{ x: p0.x, z: p0.z }, ...pts]);
    let s = 0;
    e.walking = true;
    e.faceYaw = null;
    e.lookTarget = null;
    return new Promise((resolve) => {
      tasks.add((dt) => {
        if (token !== this.egonToken) {
          resolve();
          return true;
        }
        s = Math.min(path.total, s + speed * dt);
        const p = path.sample(s);
        e.root.position.set(p.x, world.groundHeight(p.x, p.z), p.z);
        if (s < path.total) {
          e.homeYaw = path.heading(s, 0.5);
          return false;
        }
        e.walking = false;
        e.homeYaw = endYaw;
        resolve();
        return true;
      });
    });
  }

  private egonWalkHome(): Promise<void> {
    return this.egonWalk([L(15.2, 0.3), RIFF_SPOTS.egon], EGON_YAW);
  }

  private placeOktavia(on: boolean): void {
    const o = this.riff.oktavia;
    const s = RIFF_SPOTS.oktavia;
    o.root.visible = on;
    o.root.position.set(s.x, this.riff.magic.position.y + 0.5, s.z);
    o.root.rotation.set(0, Math.PI / 2, 0);
    o.swim = 0;
    o.gazing = false;
  }

  private egonHead(): THREE.Vector3 {
    const p = this.riff.egon.root.position;
    return new THREE.Vector3(p.x, p.y + 0.8, p.z);
  }

  private oktHead(): THREE.Vector3 {
    const p = this.riff.oktavia.root.position;
    return new THREE.Vector3(p.x, p.y + 1.2, p.z);
  }

  /** Side-on two-shot of Poly and Egon, looking at each other. */
  private talkShot(): void {
    const { game, st } = this;
    const e = this.riff.egon;
    const p = e.root.position;
    const yaw = st.sideShot({ x: p.x, z: p.z }, { dist: 3.8, height: 1.3, width: 4.4 });
    e.faceYaw = cheatOut(p, game.player.pos, yaw);
    e.lookTarget = st.polyHead();
    game.poly.lookTarget = this.egonHead();
  }

  /** A talk with Egon; afterwards he wanders back to his helmet. */
  private async withEgon(fn: () => Promise<void>): Promise<void> {
    const { game, ui, st } = this;
    const e = this.riff.egon;
    ui.hud.setVisible(false);
    this.talkShot();
    try {
      await fn();
    } finally {
      e.faceYaw = null;
      e.lookTarget = null;
      game.poly.lookTarget = null;
      if (!this.voyage.active) {
        st.follow();
        ui.hud.setVisible(true);
        const h = RIFF_SPOTS.egon;
        if (Math.hypot(e.root.position.x - h.x, e.root.position.z - h.z) > 0.3) void this.egonWalkHome();
      }
    }
  }

  /** Side-on two-shot of Poly and Oktavia, looking at each other; she is wide, so phones back off to keep her in frame. */
  private oktShot(): void {
    const { game, st } = this;
    const o = this.riff.oktavia;
    const p = o.root.position;
    st.sideShot({ x: p.x, z: p.z }, { dist: 4.6, height: 1.6, lookY: 1.2, width: 5.5 });
    o.lookTarget = st.polyHead();
    game.poly.lookTarget = this.oktHead();
  }

  /** A talk with Oktavia at her magic square. */
  private async withOktavia(fn: () => Promise<void>): Promise<void> {
    const { game, ui, st } = this;
    const o = this.riff.oktavia;
    ui.hud.setVisible(false);
    this.oktShot();
    try {
      await fn();
    } finally {
      o.lookTarget = null;
      o.gazing = false;
      game.poly.lookTarget = null;
      st.follow();
      ui.hud.setVisible(true);
    }
  }

  /** Poly and Egon go to the end of the jetty, next to the bell. */
  private async toDock(): Promise<void> {
    const { player, poly } = this.game;
    poly.lookTarget = null;
    this.st.follow();
    const walk = player.walkTo(DOCK_END.x, DOCK_END.z).then((ok) => {
      if (!ok) player.teleport(DOCK_END.x, DOCK_END.z);
    });
    await Promise.all([walk, this.egonWalk([L(15.2, 0.3), EGON_DOCK], -Math.PI / 2)]);
    const b = this.riff.bell.position;
    player.face(b.x, b.z);
  }

  /** Camera on the jetty end, the bell and the mooring. */
  private dockShot(): Shot {
    return this.fixed(14.2, 3.6, 5.2, 8, 0.2, -0.4);
  }

  // ---------- on board the Plus Zwei ----------

  /** Cut to the jetty; Poly boards the Plus Zwei and Egon mans the cannons, then cut to her guns. */
  private async boardShip(drive = false): Promise<void> {
    const { game, ui, st } = this;
    const r = this.riff;
    let boarding = Promise.resolve();
    ui.hud.setVisible(false);
    await st.cut(() => {
      r.setShipAfloat(true);
      this.range.inLagoon();
      this.range.dock();
      this.egonHome();
      r.egon.hideAt(0);
      game.player.teleport(DOCK_END.x, DOCK_END.z);
      boarding = this.voyage.board(drive);
      game.cam.setShot(this.fixed(14, 3.5, 3, 7, 1.5, 1.5), true);
    });
    await boarding;
    await st.cut(() => game.cam.setShot(this.gunShot(), true));
  }

  /** Cut back to the jetty: the ship is moored again and Poly stands next to it. */
  private async leaveShip(): Promise<void> {
    const { game, ui, st } = this;
    const r = this.riff;
    await st.cut(() => {
      this.voyage.stop();
      r.setShipAfloat(true);
      this.range.clear();
      this.range.inLagoon();
      this.range.dock();
      this.egonHome();
      r.egon.hideAt(0);
      game.player.teleport(DOCK_END.x, DOCK_END.z, Math.PI / 2);
      game.pi.perchOn(game.poly.shoulder);
      st.follow(true);
    });
    ui.hud.setVisible(true);
  }

  private async onShip(fn: () => Promise<void>): Promise<void> {
    await this.boardShip();
    try {
      await fn();
    } finally {
      await this.leaveShip();
    }
  }

  /** The raft in one piece again (it is hidden unless the intro uses it). */
  private resetRaft(): void {
    const raft = this.game.world.raft;
    raft.base.children.forEach((c, i) => {
      if (i < 5) {
        c.position.set((i - 2) * 0.48, 0.12, 0);
        c.rotation.set(0, Math.PI / 2, 0);
      } else c.visible = true;
    });
    raft.mast.rotation.set(0, 0, 0);
    raft.mast.visible = true;
    raft.group.rotation.set(0, 0, 0);
  }

  // ---------- intro: shipwrecked on the coral ----------

  private async intro(): Promise<void> {
    const { game, ui, st } = this;
    const { world, player, poly, pi } = game;
    const raft = world.raft;
    ui.hud.setVisible(false);
    poly.setHat(true);
    ui.dialog.polyHat = true;
    world.setRaftFloating(false);
    this.resetRaft();
    raft.group.visible = true;
    this.riff.egon.hideAt(1);

    // the raft drifts along the path; Poly rides on its deck until he is thrown off
    const path = new Polyline([L(-1, 21.7), L(-0.2, 17), L(0.4, 13), L(1.6, 10.6), L(2.3, 9.9)]);
    const fling = new THREE.Vector3();
    const ride = { s: 0, speed: 0.7, stop: path.total - 1.2, move: true, carry: true, flung: false, walk: 0 };
    const start = path.sample(0);
    player.teleport(start.x, start.z, path.heading(0, 1.5));
    pi.perchOn(poly.shoulder);
    const deck = new THREE.Vector3();
    const remove = game.addUpdater((dt, t) => {
      if (ride.move) ride.s = Math.min(ride.stop, ride.s + ride.speed * dt);
      const p = path.sample(ride.s);
      const h = path.heading(ride.s, 1.5);
      raft.group.position.set(p.x, waveHeight(p.x, p.z, t) * 0.8 - 0.05, p.z);
      raft.group.rotation.set(Math.sin(t * 1.3) * 0.035, h, Math.sin(t * 1.1 + 1) * 0.045);
      raft.group.updateMatrixWorld(true);
      if (ride.carry) {
        raft.group.localToWorld(deck.set(0, 0.38, -0.95));
        player.pos.copy(deck);
        player.heading = h;
      } else if (ride.flung) player.pos.copy(fling);
      else return;
      // the player update pulls Poly to the ground, so his rig is placed here, after it
      poly.root.position.copy(player.pos);
      poly.root.rotation.y = player.heading;
      poly.setWalk(ride.walk);
    });

    game.cam.setShot(this.fixed(9, 4.5, 31, 0, 0.5, 15), true);
    await ui.fade.to(0, 1);
    await st.say(
      'narrator',
      'Die Riff-Insel: ein Ring aus Sand, Palmen und Korallen um eine türkisblaue Lagune.',
      'Reef Island: a ring of sand, palms and coral around a turquoise lagoon.',
    );
    await st.say('narrator', 'Und mitten hinein segelt – etwas wackelig – die *Plus Eins*.', 'And sailing right into it – a little wobbly – comes the *Plus One*.');

    const rp = raft.group.position;
    const bPos = new THREE.Vector3();
    const bLook = new THREE.Vector3();
    game.cam.setShot(
      () => {
        bLook.set(rp.x - 0.3, 0.8, rp.z - 3);
        bPos.set(rp.x + 3.5, 2.8, rp.z + 6.5);
        return this.framed(bPos, bLook);
      },
      false,
      1.6,
    );
    await st.say('poly', 'Wie still das Wasser hier ist! Man sieht bis auf den Grund.', 'The water’s so calm here! You can see right to the bottom.');
    await st.say(
      'pi',
      'Und das Floß ist immer noch ganz! Mit mir als Lotse kann gar nichts schiefgehen.',
      'And the raft is still in one piece! With me as pilot nothing can go wrong.',
    );
    await st.say('poly', 'Pi … was ist das für ein bunter Felsen da vorne?', 'Pi … what’s that colourful rock up ahead?');
    ride.stop = path.total;
    ride.speed = 0.9;
    void st.say('pi', 'Das? Nur eine Koralle. Völlig harml–', 'That? Just a coral. Completely harml–');
    const hit = new Promise<void>((done) =>
      tasks.add(() => {
        if (ride.s < path.total) return false;
        done();
        return true;
      }),
    );
    await Promise.all([hit, wait(1.6)]);
    ui.dialog.interrupt();

    // crash!
    const crash = this.fixed(10, 5, 17, 4.5, 0, 6);
    game.cam.setShot(crash, true);
    ride.move = false;
    ride.carry = false;
    audio.krack();
    audio.splash();
    void this.shake(crash, 0.22, 0.7);
    const bow = raft.group.localToWorld(new THREE.Vector3(0, 0.3, 1.2));
    this.fx.debris(bow, { n: 24, colors: ['#8a5a32', '#6e4524', '#b07a46'], size: 0.12, speed: 3.2, up: 3, life: 1.6 });
    this.fx.splash(bow.clone(), 1.2);
    const logs = raft.base.children.slice(0, 5);
    const from = logs.map((l) => l.position.clone());
    const drift = logs.map((_, i) => new THREE.Vector3((i - 2) * 0.8 + (Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 2 + 0.3));
    const spin = logs.map(() => (Math.random() - 0.5) * 1.8);
    raft.base.children.slice(5).forEach((b) => (b.visible = false));
    void tween(
      2.2,
      (k) =>
        logs.forEach((l, i) => {
          l.position.set(from[i].x + drift[i].x * k, from[i].y + Math.sin(k * Math.PI) * 0.5, from[i].z + drift[i].z * k);
          l.rotation.set(spin[i] * 0.25 * k, Math.PI / 2 + spin[i] * k, 0);
        }),
      ease.out,
    );
    void tween(1, (k) => (raft.mast.rotation.x = 1.45 * k), ease.in);

    const hat = this.hatCopy();
    poly.setHat(false);
    ui.dialog.polyHat = false;
    state.removeItem('hat');
    void this.hatSinks(hat);
    void pi.flyTo(() => this.coralPerch.getWorldPosition(this.tmp), 1.2, this.coralPerch);
    audio.squawk();
    void poly.scared();
    const f0 = player.pos.clone();
    const land = L(7.4, 7.6);
    const f1 = new THREE.Vector3(land.x, Math.max(terrainHeight(land.x, land.z), -1), land.z);
    fling.copy(f0);
    ride.flung = true;
    audio.whoosh();
    await tween(
      1.1,
      (k) => {
        fling.lerpVectors(f0, f1, k);
        fling.y += Math.sin(k * Math.PI) * 2.4;
      },
      ease.linear,
    );
    this.fx.splash(f1.clone(), 1);
    audio.splash();
    await wait(0.8);

    game.cam.setShot(this.fixed(5.6, 2.4, 14.5, 5.2, 0.4, 7.7), false, 1.5);
    const sink = RIFF_SPOTS.hatSink;
    poly.lookTarget = new THREE.Vector3(sink.x, 0, sink.z);
    await st.say('poly', 'Mein Hut! Mein Dreispitz!', 'My hat! My tricorn!');
    await st.say(
      'pi',
      'Weg. Da drüben ist das *Blaue Loch* – so tief, dass selbst die Fische Taschenlampen brauchen.',
      'Gone. That’s the *Blue Hole* – so deep even the fish need torches.',
    );
    await st.say('poly', 'Und unser Floß ist Kleinholz.', 'And our raft is matchwood.');
    await st.say('pi', 'Sieh’s positiv: Jetzt haben wir *fünf* Flöße. Kleine.', 'Look on the bright side: now we have *five* rafts. Small ones.');

    // wading ashore, where something stirs in an old diving helmet
    await st.cut(() => {
      raft.group.visible = false;
      game.cam.setShot(this.fixed(9.5, 3, 13.5, 14, 0.8, 5), true);
    });
    const a = RIFF_SPOTS.ashore;
    const w0 = fling.clone();
    const wade = Math.atan2(a.x - w0.x, a.z - w0.z);
    player.heading = wade;
    poly.lookTarget = null;
    ride.walk = 0.7;
    void pi.flyTo(() => poly.shoulder.getWorldPosition(this.tmp), 1.6, poly.shoulder);
    await tween(
      3.5,
      (k) => {
        const x = lerp(w0.x, a.x, k);
        const z = lerp(w0.z, a.z, k);
        fling.set(x, Math.max(world.groundHeight(x, z), -1), z);
      },
      ease.linear,
    );
    remove();
    player.teleport(a.x, a.z, wade);
    this.resetRaft();
    const e = this.riff.egon;
    game.cam.setShot(this.fixed(8, 3, 9.5, 14.3, 1, 5), false, 1.2);
    poly.lookTarget = this.egonHead();
    await wait(1.2);
    e.hide = 0.6;
    await wait(1.1);
    e.hide = 1;
    await wait(0.4);
    await st.say('pi', 'Hast du das gesehen? In dem alten Taucherhelm hat sich was bewegt!', 'Did you see that? Something moved in that old diving helmet!');
    await st.say('poly', 'Wir brauchen ein Schiff, Pi. Und meinen Hut.', 'We need a ship, Pi. And my hat.');
    await st.say('pi', 'Eins nach dem anderen. Fragen wir mal den Helm.', 'One thing at a time. Let’s ask the helmet.');
    poly.lookTarget = null;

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
    state.setFlag('riffIntro');
    ui.hud.setVisible(true);
    this.refreshGoals();
    if (IS_TOUCH)
      await st.say(
        'pi',
        'Oben links stehen wieder unsere Ziele. Und wenn du nicht weiterweißt: Tipp oben rechts auf mich!',
        'Our goals are top left again. And if you get stuck: tap me in the top right corner!',
      );
    else
      await st.say(
        'pi',
        'Oben links stehen wieder unsere Ziele. Und wenn du nicht weiterweißt: Klick oben rechts auf mich oder drück *H*!',
        'Our goals are top left again. And if you get stuck: click me in the top right corner or press *H*!',
      );
    st.follow();
  }

  /** The lost hat sails off in an arc, bobs on the water and sinks into the Blue Hole. */
  private async hatSinks(hat: THREE.Object3D): Promise<void> {
    const s = RIFF_SPOTS.hatSink;
    const p0 = hat.position.clone();
    const p1 = new THREE.Vector3(s.x, 0.04, s.z);
    const r0 = hat.rotation.clone();
    await tween(
      1.3,
      (k) => {
        hat.position.lerpVectors(p0, p1, k);
        hat.position.y += Math.sin(k * Math.PI) * 3;
        hat.rotation.set(r0.x + k * 4.2, r0.y + k * 3, r0.z);
      },
      ease.linear,
    );
    hat.rotation.set(0, r0.y + 3, 0);
    this.fx.splash(p1.clone(), 0.5);
    audio.splash();
    await tween(1.8, (k) => {
      hat.position.y = 0.04 + Math.sin(k * Math.PI * 3) * 0.05;
      hat.rotation.x = Math.sin(k * 7) * 0.15;
    });
    this.bubbles(s.x, s.z, 3, 0.35);
    await tween(3, (k) => (hat.position.y = lerp(0.04, -9, k)), ease.in);
    hat.removeFromParent();
  }

  // ---------- Egon, the diving bell and the Minus Zwei ----------

  private egon(): Promise<void> {
    return this.withEgon(() => (state.flag('metEgon') ? this.egonTalk() : this.meetEgon()));
  }

  private async meetEgon(): Promise<void> {
    const { st } = this;
    const e = this.riff.egon;
    await st.say('poly', 'Hallo? Ist da jemand drin?', 'Hello? Anyone in there?');
    e.hide = 0;
    await wait(1.4);
    await st.say('egon', 'Wer stört? … Ach, ein Zyklop. Und ein Papagei. Auch das noch.', 'Who’s disturbing me? … Oh, a cyclops. And a parrot. That’s all I needed.');
    await st.say('egon', 'Egon. Einsiedlerkrebs. Ich wohne hier allein – darum heißt es *Einsiedler*.', 'Egon. Hermit crab. I live here alone – hence *hermit*.');
    await st.say(
      'poly',
      'Ich bin Poly. Unser Floß ist am Riff zerschellt – und mein Hut liegt jetzt im *Blauen Loch*.',
      'I’m Poly. Our raft was wrecked on the reef – and my hat is now at the bottom of the *Blue Hole*.',
    );
    await st.say('egon', 'Da unten liegt so einiges. Ich war mal Käpt’n Minusbarts Taucher.', 'There’s all sorts down there. I used to be Captain Minusbeard’s diver.');
    await st.say('poly', 'Minusbart? Dem gehörte die *Minus Eins* auf unserer Insel!', 'Minusbeard? He owned the *Minus One* on our island!');
    await st.say('egon', 'Er zählt seine Schiffe rückwärts. Fragt nicht.', 'He numbers his ships backwards. Don’t ask.');
    await st.say(
      'egon',
      'Mit meiner *Taucherglocke* kommst du runter. Aber Taucher müssen *rechnen*: Schwimmer ziehen nach oben, Gewichte nach unten. Ein Fehler – und blubb.',
      'With my *diving bell* you can get down. But divers have to *calculate*: floats pull up, weights pull down. One mistake – and glug.',
    );
    await st.say('egon', 'Ich bring’s dir bei. Sonst werd ich euch ja nie wieder los.', 'I’ll teach you. Otherwise I’ll never get rid of you.');
    state.setFlag('metEgon');
    const c = await st.ask('egon', 'Also? Tauchstunde?', 'Well? Diving lesson?', [LETS_GO, LATER]);
    if (c === 0) await this.runBell(false);
    else await st.say('egon', 'Wie du willst. Du weißt ja, wo mein Helm steht.', 'Suit yourself. You know where my helmet is.');
  }

  private async egonTalk(): Promise<void> {
    const { st } = this;
    if (!state.flag('bellDone')) {
      const c = await st.ask('egon', 'Machen wir mit der Tauchstunde weiter?', 'Shall we carry on with the diving lesson?', [LETS_GO, LATER]);
      if (c === 0) await this.runBell(false);
      else await st.say('egon', 'Wie du willst. Ich hab Zeit. Viel Zeit.', 'Suit yourself. I’ve got time. Lots of time.');
      return;
    }
    if (!state.flag('shipRaised')) {
      await this.askRaise('Heben wir jetzt die *Minus Zwei*?', 'Are we raising the *Minus Two* now?');
      return;
    }
    const c = await st.ask('egon', 'Was gibt’s? Ich hab zu tun. Nichts, aber das gründlich.', 'What is it? I’m busy. Doing nothing, but thoroughly.', [
      loc('Mit der Glocke üben', 'Practise with the bell'),
      TIP,
      BYE,
    ]);
    if (c === 0) await this.runBell(true);
    else if (c === 1) {
      await st.say('egon', 'Frag den Vogel. Der weiß angeblich alles.', 'Ask the bird. Supposedly he knows everything.');
      await this.piHint();
    }
  }

  private async askRaise(de: string, en: string): Promise<void> {
    const { st } = this;
    const c = await st.ask('egon', de, en, [LETS_GO, LATER]);
    if (c === 0) await this.runRaise();
    else await st.say('egon', 'Das Schiff läuft nicht weg. Es schwimmt ja nicht mal.', 'The ship isn’t going anywhere. It doesn’t even float.');
  }

  /** Poly and Egon at the end of the jetty, facing each other for a talk; seen from the south-west, clear of the moored ship. */
  private dockTalk(snap = false): void {
    const { game, st } = this;
    const e = this.riff.egon;
    const p = game.player.pos;
    const q = e.root.position;
    // upright screens move the camera further back, which from the south-west would put it inside the moored ship
    const yaw = game.cam.aspect < 1 ? -0.25 : -0.5;
    game.player.faceAngle(cheatOut(p, q, yaw));
    e.faceYaw = cheatOut(q, p, yaw);
    e.lookTarget = st.polyHead();
    game.poly.lookTarget = this.egonHead();
    st.shot(
      [
        { x: p.x, z: p.z },
        { x: q.x, z: q.z },
      ],
      { yaw, dist: 4.2, height: 1.2, lookY: 1.1 },
      snap,
      1.6,
    );
  }

  /** Egon's diving lesson at the end of the jetty; in the story the last dive brings back Poly's hat. */
  private async runBell(practice: boolean): Promise<void> {
    const { game, ui, st } = this;
    ui.hud.setVisible(false);
    await this.toDock();
    game.cam.setShot(this.dockShot(), false, 1.6);
    const res = await runBellPuzzle(this.ctx, {
      rng: this.rng(RNG.bell),
      startRound: practice ? 1 : state.progress('bell'),
      rounds: practice ? 4 : undefined,
      onProgress: practice ? undefined : (r) => state.setProgress('bell', r),
      after: practice
        ? undefined
        : async (r) => {
            if (r === 4 && !state.hasItem('hat')) await this.hatDive();
          },
    });
    ui.hud.setVisible(false);
    this.dockTalk();
    if (practice) {
      if (res.done) await st.say('egon', 'Nicht schlecht. Für einen Zyklopen.', 'Not bad. For a cyclops.');
      else await st.say('egon', 'Genug getaucht für heute.', 'Enough diving for today.');
      return;
    }
    if (!res.done) {
      await st.say('egon', 'Auftauchen, durchatmen. Die Glocke wartet.', 'Surface, catch your breath. The bell will wait.');
      return;
    }
    if (!state.hasItem('hat')) await this.hatDive();
    state.setFlag('bellDone');
    this.refreshGoals();
    await st.say(
      'egon',
      'Dein Hut lag auf einem *Deck*: die *Minus Zwei*, Minusbarts zweites Schiff.',
      'Your hat was lying on a *deck*: the *Minus Two*, Minusbeard’s second ship.',
    );
    await st.say('pi', 'Ein Schiff! Genau, was wir brauchen!', 'A ship! Just what we need!');
    await st.say(
      'egon',
      'Er wollte Ballast *abwerfen* und hat stattdessen welchen *geladen*. Plus und Minus verwechselt – blubb.',
      'He wanted to *drop* ballast and *loaded* some instead. Mixed up plus and minus – glug.',
    );
    await st.say('egon', 'Wer ein Minus wegnimmt, bekommt ein Plus.', 'Take away a minus and you get a plus.');
    await this.askRaise('Heben wir sie?', 'Shall we raise her?');
  }

  /** The bell's last dive: down into the Blue Hole and up again with the hat on top. */
  private async hatDive(): Promise<void> {
    const { game, ui, st } = this;
    const r = this.riff;
    const b = r.bell;
    const { x, z } = b.position;
    const y0 = b.position.y;
    r.bellFloating = false;
    audio.creak();
    this.bubbles(x, z, 3.5, 0.5);
    await tween(3.5, (k) => (b.position.y = lerp(y0, -9.5, k)), ease.in);
    await wait(1.2);
    const hat = this.hatCopy();
    hat.rotation.set(0, 0.6, 0);
    const onTop = () => hat.position.set(x, b.position.y + BELL_H, z);
    onTop();
    audio.creak();
    this.bubbles(x, z, 3, 0.5);
    await tween(
      3,
      (k) => {
        b.position.y = lerp(-9.5, BELL_FLOAT, k);
        onTop();
      },
      ease.out,
    );
    r.bellFloating = true;
    this.fx.splash(new THREE.Vector3(x, 0, z), 0.8);
    audio.splash();
    this.dockTalk();
    game.poly.lookTarget = hat.position;
    await wait(1.2);
    await this.hatToHead(hat);
    game.poly.lookTarget = this.egonHead();
    state.addItem('hat');
    await ui.modals.itemFound('hat', loc('Zurückgeholt!', 'Got it back!'));
    void game.poly.celebrate();
    await st.say('pi', 'Er riecht ein bisschen nach Tintenfisch.', 'It smells a bit of octopus.');
  }

  /** Behind the moored ship's stern, where her name is written. */
  private sternShot(): Shot {
    return this.framed(this.moored(-2.2, 3.4, -11), this.moored(0, 2.5, -4.27));
  }

  /** Raising the Minus Zwei in two stages, then renaming her. */
  private async runRaise(): Promise<void> {
    const { game, ui, st } = this;
    const r = this.riff;
    ui.hud.setVisible(false);
    await this.toDock();
    game.cam.setShot(this.fixed(14.5, 4.5, 6.5, 5.6, 0.5, 0), false, 1.6);
    const res = await runRaisePuzzle(this.ctx, {
      rng: this.rng(RNG.raise),
      startRound: state.progress('raise'),
      onProgress: (n) => state.setProgress('raise', n),
      afterStage: async (stage) => {
        if (stage === 0) {
          if (r.bellFloating) await this.swingBellAway();
          audio.hammer();
          await wait(0.5);
          await this.shipRise(SHIP_SUNK, SHIP_HANG, 4);
          return;
        }
        await this.shipRise(SHIP_HANG, SHIP_FLOAT, 3.5);
        r.setShipAfloat(true);
        const m = RIFF_SPOTS.ship;
        this.fx.splash(new THREE.Vector3(m.x, 0, m.z), 2.5);
        audio.splash();
        await wait(0.8);
      },
    });
    ui.hud.setVisible(false);
    this.dockTalk();
    if (!res.done) {
      await st.say(
        'egon',
        'Pause. Gut. Die *Minus Zwei* hat lange gewartet – da kommt es auf ein paar Minuten auch nicht an.',
        'A break. Fine. The *Minus Two* has waited a long time – a few more minutes won’t matter.',
      );
      return;
    }

    game.cam.setShot(this.sternShot(), false, 1.6);
    await st.say('pi', 'Sie schwimmt! Aber *Minus Zwei* … das klingt nach Untergang.', 'She floats! But *Minus Two* … that sounds like sinking.');
    await st.say('egon', 'Dann tauf sie um. Ein anständiges Schiff bekommt die *Gegenzahl*.', 'Then rename her. A decent ship gets the *opposite number*.');
    for (let tries = 0; ; tries++) {
      const c = await st.ask('egon', 'Was ist die Gegenzahl von −2?', 'What is the opposite of −2?', [MINUS_ZWEI, loc('Null', 'Zero'), PLUS_ZWEI, loc('Plus Eins', 'Plus One')]);
      if (c === 2) break;
      audio.wrong();
      if (tries === 0)
        await st.say(
          'egon',
          'Die Gegenzahl ist gleich weit von der Null entfernt – nur auf der anderen Seite.',
          'The opposite number is just as far from zero – only on the other side.',
        );
      else
        await st.say(
          'pi',
          '−2 liegt *zwei* Schritte links von der Null. Gleich weit rechts liegt +2 – also *Plus Zwei*!',
          '−2 is *two* steps left of zero. Just as far to the right is +2 – so: *Plus Two*!',
        );
    }
    audio.correct();
    r.setShipName(PLUS_ZWEI);
    state.setFlag('shipRaised');
    this.refreshGoals();
    await wait(0.4);
    audio.fanfare();
    void game.poly.celebrate();
    await st.say('poly', 'Die *Plus Zwei*! Unser eigenes Schiff!', 'The *Plus Two*! Our very own ship!');
    await st.cut(() => game.cam.setShot(this.fixed(4.5, 4.2, -11.5, -0.5, 2, -19.6), true));
    await st.say(
      'egon',
      'Zwei Kanonen, aber keine Kugel. Minusbart hat seine Kugeln in der *Pulverkammer* im Norden – hinter einer Tür mit Rechenschloss.',
      'Two cannons, but no ball. Minusbeard keeps his cannonballs in the *powder room* in the north – behind a door with a number lock.',
    );
    // on upright screens the camera, moved further back, would end up inside the moored Plus Zwei
    await st.cut(() => game.cam.setShot(game.cam.aspect < 1 ? this.gateShot() : this.fixed(2, 6, 5, -16.6, 0.8, 0), true));
    await st.say(
      'egon',
      'Und ohne Kanonen kommt ihr hier nicht raus: Ein *Felsbrocken* versperrt das Riff-Tor im Westen.',
      'And without cannons you won’t get out of here: a *boulder* blocks the reef gate in the west.',
    );
    await st.cut(() => this.dockTalk(true));
    await st.say('pi', 'Also: Kugeln holen, Felsen wegpusten. Klingt nach einem Plan!', 'So: fetch cannonballs, blast the boulder. Sounds like a plan!');
  }

  // ---------- the powder room ----------

  private async powder(): Promise<void> {
    const { st } = this;
    if (!state.flag('shipRaised')) {
      await st.say(
        'poly',
        'Da steht: „Pulverkammer – Eigentum von Käpt’n Minusbart. Raten ist zwecklos!“',
        'It says: “Powder room – property of Captain Minusbeard. Guessing is pointless!”',
      );
      await st.say('pi', 'Pulver? Wir haben ja nicht mal ein Schiff.', 'Powder? We haven’t even got a ship.');
      return;
    }
    if (!state.flag('wallDone')) {
      const c = await st.ask(
        'pi',
        'Minusbarts Pulverkammer! Vier Riegel, jeder mit einem Mauerschloss. Knackst du sie?',
        'Minusbeard’s powder room! Four bolts, each with a wall lock. Will you crack them?',
        [LETS_GO, LATER],
      );
      if (c === 0) await this.runWall(false);
      return;
    }
    const c = await st.ask('pi', 'Leer geräumt. Aber die Mauerschlösser funktionieren noch …', 'Cleaned out. But the wall locks still work …', [PRACTISE, LATER]);
    if (c === 0) await this.runWall(true);
  }

  private async runWall(practice: boolean): Promise<void> {
    const { game, ui, st } = this;
    const d = RIFF_SPOTS.powderDoor;
    game.player.face(d.x, d.z);
    game.cam.setShot(this.fixed(2.4, 3.6, -13, -0.5, 2.2, -19.6), false, 1.6);
    const res = await runWallPuzzle(this.ctx, {
      rng: this.rng(RNG.wall),
      startRound: practice ? 1 : state.progress('wall'),
      onProgress: practice ? undefined : (n) => state.setProgress('wall', n),
      after: async () => {
        audio.clank();
        await wait(0.5);
      },
    });
    ui.hud.setVisible(false);
    try {
      if (practice) {
        if (res.done) await st.say('pi', 'Klack, klack, klack, klack – alle vier Riegel! Du bist ein echter Mauerknacker.', 'Clack, clack, clack, clack – all four bolts! You’re a real wall cracker.');
        else await st.say('pi', 'Gut geübt!', 'Good practice!');
        return;
      }
      if (!res.done) {
        await st.say('pi', 'Die Mauer steht morgen auch noch. Versuch’s später noch mal!', 'The wall will still be standing tomorrow. Try again later!');
        return;
      }
      audio.creak();
      await tween(2.2, (k) => this.riff.setPowderDoor(k), ease.inOut);
      state.setFlag('wallDone');
      state.addItem('cannonballs');
      this.refreshGoals();
      await ui.modals.itemFound('cannonballs');
      const cam = L(1.6, -13.9);
      game.player.face(cam.x, cam.z);
      game.cam.setShot(this.fixed(1.6, 2.6, -13.9, -0.5, 1.9, -18.4), false, 1.6);
      await st.say('pi', 'Kanonenkugeln! Jetzt muss nur noch jemand zielen können.', 'Cannonballs! Now we just need someone who can aim.');
      void game.poly.celebrate();
      await st.say('poly', 'Zielen? Dafür hab ich genau das richtige Auge.', 'Aiming? I’ve got just the right eye for that.');
      await st.say('pi', 'Ab zur *Plus Zwei*! Egon zeigt dir die Kanonen.', 'Off to the *Plus Two*! Egon will show you the cannons.');
    } finally {
      st.follow();
      ui.hud.setVisible(true);
    }
  }

  // ---------- the Plus Zwei: cannon practice and the reef gate ----------

  private async ship(): Promise<void> {
    const { st } = this;
    if (!state.hasItem('cannonballs')) {
      await st.say(
        'poly',
        'Die *Plus Zwei* hat zwei Kanonen – aber ohne Kugeln sind die nur Deko.',
        'The *Plus Two* has two cannons – but without cannonballs they’re just decoration.',
      );
      await st.say('pi', 'Minusbarts Kugeln liegen in der *Pulverkammer* im Norden.', 'Minusbeard’s cannonballs are in the *powder room* in the north.');
      return;
    }
    if (!state.flag('gateOpen')) {
      await this.shipToGate();
      return;
    }
    if (state.flag('chartFound') && !state.flag('sailed2')) {
      const c = await st.ask(
        'pi',
        'Seekarte an Bord, Kanonen geladen. Bereit für die Fahrt zum Piratenhafen?',
        'Chart on board, cannons loaded. Ready for the voyage to Pirate Harbour?',
        [CAST_OFF, PRACTISE, NOT_YET],
      );
      if (c === 0) await this.runVoyage();
      else if (c === 1) await this.onShip(async () => void (await this.practice(true)));
      return;
    }
    const c = await st.ask('pi', 'Ein bisschen Schießübung mit Egon?', 'A bit of target practice with Egon?', [PRACTISE, BYE]);
    if (c === 0) await this.onShip(async () => void (await this.practice(true)));
  }

  /** On board: the cannon practice (until it is done), then the shot at the gate rock. Oktavia comes in through the open gate. */
  private async shipToGate(): Promise<void> {
    const wasOpen = state.flag('gateOpen');
    await this.onShip(async () => {
      if (!state.flag('practiceDone') && !(await this.practice(false))) return;
      await this.runRock();
    });
    if (!wasOpen && state.flag('gateOpen')) await this.oktaviaArrives();
  }

  /** Egon's cannon practice from the mooring. Returns whether it was finished. */
  private async practice(again: boolean): Promise<boolean> {
    const { game, ui, st } = this;
    if (!again && state.progress('cannon') === 0)
      await st.say(
        'egon',
        'Erst üben, dann schießen. Ich hab euch ein paar Zielscheiben in die Lagune gestellt.',
        'Practise first, then shoot. I’ve put a few targets out in the lagoon for you.',
      );
    const res = await runCannonPuzzle(this.ctx, {
      rng: this.rng(RNG.cannon),
      startRound: again ? 1 : state.progress('cannon'),
      onProgress: again ? undefined : (n) => state.setProgress('cannon', n),
      scene: this.range,
    });
    ui.hud.setVisible(false);
    game.cam.setShot(this.gunShot(), false, 1.6);
    if (again) {
      if (res.done) await st.say('egon', 'Treffer, Treffer, Treffer. Kann man nicht meckern.', 'Hit, hit, hit. Can’t complain.');
      else await st.say('egon', 'Feierabend. Die Kugeln tauch ich morgen raus.', 'That’s enough. I’ll dive for the cannonballs tomorrow.');
      return res.done;
    }
    if (!res.done) {
      await st.say('egon', 'Feuerpause. Die Zielscheiben schwimmen nicht weg.', 'Cease fire. The targets aren’t swimming away.');
      return false;
    }
    state.setFlag('practiceDone');
    await st.say('egon', 'Nicht schlecht, Zyklop. Jetzt der echte Brocken.', 'Not bad, cyclops. Now for the real boulder.');
    return true;
  }

  /** The shot at the weak spot of the boulder in the reef gate (the cannon range blows it up). */
  private async runRock(): Promise<void> {
    const { game, ui, st } = this;
    const c = await st.ask('egon', 'Auf zum Riff-Tor?', 'Off to the reef gate?', [LETS_GO, LATER]);
    if (c !== 0) return;
    const res = await runCannonPuzzle(this.ctx, {
      rng: this.rng(RNG.rock),
      kinds: ['rock'],
      startRound: state.progress('rock'),
      onProgress: (n) => state.setProgress('rock', n),
      scene: this.range,
    });
    ui.hud.setVisible(false);
    if (!res.done) {
      game.cam.setShot(this.gunShot(), false, 1.6);
      await st.say('egon', 'Der Brocken bleibt, wo er ist. Wir auch – vorerst.', 'The boulder stays where it is. So do we – for now.');
      return;
    }
    state.setFlag('gateOpen');
    this.refreshGoals();
    game.cam.setShot(this.fixed(-5, 6, -10, -16.6, 0.8, -0.5), false, 1.4);
    audio.fanfare();
    void game.poly.celebrate();
    await st.say('pi', 'Das Riff-Tor ist frei! Weg ist der Brocken!', 'The reef gate is clear! The boulder is gone!');
    await st.say('egon', 'Sauberer Schuss. Minusbart hätte das nie geschafft.', 'Clean shot. Minusbeard could never have done that.');
  }

  /** Past the open gate onto Oktavia's slab. Upright screens are too narrow for her whole way in, so there the camera pans along with her. */
  private arrivalShot(oktavia: THREE.Object3D): Shot | (() => Shot) {
    const base = this.fixed(-8, 4.5, 3, -17, 0.5, -4.5);
    if (this.game.cam.aspect >= 1) return base;
    const look = new THREE.Vector3();
    return () => {
      look.copy(oktavia.position);
      look.y += 0.8;
      return { pos: base.pos, look: look.lerp(base.look, 0.4) };
    };
  }

  /** Through the open gate Oktavia swims into the lagoon and settles on her magic square. */
  private async oktaviaArrives(): Promise<void> {
    const { game, ui, st } = this;
    const o = this.riff.oktavia;
    const path = new Polyline([L(-26, 0.3), L(-21, 0.2), L(-17.5, -1.5), L(-16.4, -4.5), RIFF_SPOTS.oktavia]);
    const swimAt = (s: number) => {
      const p = path.sample(s);
      const ground = terrainHeight(p.x, p.z);
      o.root.position.set(p.x, Math.max(ground + 0.5, waveHeight(p.x, p.z, game.time) - 0.3), p.z);
      o.root.rotation.y = path.heading(s, 1.5);
      o.swim = clamp(-(ground + 0.4) / 1.2, 0, 1);
    };
    ui.hud.setVisible(false);
    await st.cut(() => {
      this.placeOktavia(true);
      swimAt(0);
      game.cam.setShot(this.arrivalShot(o.root), true);
    });
    let s = 0;
    await new Promise<void>((done) =>
      tasks.add((dt) => {
        s = Math.min(path.total, s + 2.2 * dt);
        swimAt(s);
        if (s < path.total) return false;
        done();
        return true;
      }),
    );
    const h0 = o.root.rotation.y;
    const dh = Math.atan2(Math.sin(Math.PI / 2 - h0), Math.cos(Math.PI / 2 - h0));
    const y0 = o.root.position.y;
    const y1 = this.riff.magic.position.y + 0.5;
    const s0 = o.swim;
    await tween(0.8, (k) => {
      o.root.rotation.y = h0 + dh * k;
      o.root.position.y = lerp(y0, y1, k);
      o.swim = s0 * (1 - k);
    });
    this.placeOktavia(true);
    audio.magic();
    await st.say('oktavia', 'Ahhh … das Tor ist wieder offen. Ich sehe … Zahlen. Viele Zahlen.', 'Ahhh … the gate is open again. I see … numbers. Lots of numbers.');
    await st.say(
      'egon',
      'Das ist Madame *Oktavia*. Wahrsagerin. Seit der Brocken im Tor lag, saß sie draußen auf dem Riff fest.',
      'That’s Madame *Oktavia*. Fortune-teller. She’s been stuck outside on the reef ever since the boulder blocked the gate.',
    );
    await st.say('pi', 'Eine Wahrsagerin? Vielleicht weiß sie, wo wir eine *Seekarte* herbekommen!', 'A fortune-teller? Maybe she knows where we can get a *sea chart*!');
    await st.cut(() => st.follow(true));
    ui.hud.setVisible(true);
  }

  // ---------- Madame Oktavia ----------

  private oktavia(): Promise<void> {
    return this.withOktavia(async () => {
      const { st } = this;
      if (!state.flag('metOktavia')) {
        await st.say(
          'oktavia',
          'Ein Zyklop! Wie selten. Nur ein Auge – aber ich wette, es sieht mehr als viele andere.',
          'A cyclops! How rare. Only one eye – but I bet it sees more than many others.',
        );
        await st.say('poly', 'Wir brauchen eine *Seekarte*, Madame. Zum Piratenhafen.', 'We need a *sea chart*, Madame. To Pirate Harbour.');
        await st.say(
          'oktavia',
          'Minusbart wollte seine Zukunft wissen – und konnte nicht bezahlen. Also ließ er mir seine *Seekarte* da.',
          'Minusbeard wanted to know his future – and couldn’t pay. So he left me his *sea chart*.',
        );
        await st.say('oktavia', 'Wer die Karte will, muss meine Zahlen verstehen.', 'Whoever wants the chart must understand my numbers.');
        state.setFlag('metOktavia');
      }
      if (!state.flag('magicDone')) {
        const c = await st.ask('oktavia', 'Zuerst mein *magisches Quadrat*. Bist du bereit?', 'First, my *magic square*. Are you ready?', [LETS_GO, LATER]);
        if (c !== 0) {
          await st.say('oktavia', 'Die Zahlen warten. Sie sind sehr geduldig.', 'The numbers will wait. They are very patient.');
          return;
        }
        await this.runMagic(false);
        if (!state.flag('magicDone')) return;
      }
      if (!state.flag('chartFound')) {
        const c = await st.ask(
          'oktavia',
          'Und nun meine *Prophezeiungen*. Schau in meine Kugel …',
          'And now my *prophecies*. Look into my crystal ball …',
          [LETS_GO, LATER],
        );
        if (c === 0) await this.runProphecy(false);
        else await st.say('oktavia', 'Ich sehe … du kommst wieder.', 'I see … you will come back.');
        return;
      }
      const c = await st.ask('oktavia', 'Die Zahlen rufen dich zurück?', 'The numbers are calling you back?', [
        loc('Magisches Quadrat', 'Magic square'),
        loc('Prophezeiungen', 'Prophecies'),
        BYE,
      ]);
      if (c === 0) await this.runMagic(true);
      else if (c === 1) await this.runProphecy(true);
    });
  }

  /** The magic square; every solved square lights up on the stones Oktavia sits on. */
  private async runMagic(practice: boolean): Promise<void> {
    const { game, ui, st } = this;
    const r = this.riff;
    const res = await runMagicPuzzle(this.ctx, {
      rng: this.rng(RNG.magic),
      startRound: practice ? 0 : state.progress('magic'),
      onProgress: practice ? undefined : (n) => state.setProgress('magic', n),
      after: async (_, task) => {
        if (!('square' in task)) return;
        game.cam.setShot(this.fixed(-9.5, 6.5, -8.5, -15.6, 0.3, -8.5), false, 1.4);
        await wait(0.8);
        r.setMagicNumbers(task.square);
        audio.magic();
        await wait(1.4);
      },
    });
    ui.hud.setVisible(false);
    this.oktShot();
    if (practice) {
      if (res.done) await st.say('oktavia', 'Die Zahlen lieben dich, mein Lieber.', 'The numbers love you, my dear.');
      else await st.say('oktavia', 'Ein andermal, mein Lieber.', 'Another time, my dear.');
      return;
    }
    if (!res.done) {
      await st.say('oktavia', 'Die Zahlen laufen nicht weg. Sie haben ja keine Beine. Nur ich habe Arme.', 'The numbers won’t run away. They have no legs. Only I have arms.');
      return;
    }
    state.setFlag('magicDone');
    await st.say(
      'oktavia',
      'Wunderbar! Jede Zeile, jede Spalte, jede Diagonale – immer dieselbe Summe.',
      'Wonderful! Every row, every column, every diagonal – always the same sum.',
    );
  }

  /** Oktavia's prophecies about all numbers; in the story she hands over Minusbart's sea chart afterwards. */
  private async runProphecy(practice: boolean): Promise<void> {
    const { game, ui, st } = this;
    const o = this.riff.oktavia;
    o.gazing = true;
    const res = await runProphecyPuzzle(this.ctx, {
      rng: this.rng(RNG.prophecy),
      startRound: practice ? 0 : state.progress('prophecy'),
      onProgress: practice ? undefined : (n) => state.setProgress('prophecy', n),
    }).finally(() => (o.gazing = false));
    ui.hud.setVisible(false);
    this.oktShot();
    if (practice) {
      if (res.done) await st.say('oktavia', 'Du durchschaust jede Prophezeiung. Fast unheimlich.', 'You see through every prophecy. Almost spooky.');
      else await st.say('oktavia', 'Die Kugel wird schon müde. Ein andermal.', 'The crystal ball is getting tired. Another time.');
      return;
    }
    if (!res.done) {
      await st.say('oktavia', 'Die Kugel braucht eine Pause. Komm wieder, wenn die Sterne günstig stehen.', 'The crystal ball needs a rest. Come back when the stars are right.');
      return;
    }
    await st.say('oktavia', 'Du hast meine Zahlen verstanden. Die Karte gehört dir.', 'You have understood my numbers. The chart is yours.');
    state.addItem('chart');
    await ui.modals.itemFound('chart');
    state.setFlag('chartFound');
    this.refreshGoals();
    o.gazing = true;
    await st.say(
      'oktavia',
      'Und eine Prophezeiung gibt’s gratis: Ich sehe … einen *langen Bart*. Er wartet auf dich. Im *Piratenhafen*.',
      'And here’s a prophecy for free: I see … a *long beard*. It is waiting for you. In *Pirate Harbour*.',
    );
    o.gazing = false;
    await st.say('pi', 'Ein langer Bart? Das kann ja nur einer sein …', 'A long beard? That can only be one person …');
    void game.poly.nod();
    await st.say('poly', 'Käpt’n Minusbart!', 'Captain Minusbeard!');
    await st.say('pi', 'Also: ab zur *Plus Zwei* – und Leinen los!', 'So: off to the *Plus Two* – and cast off!');
  }

  // ---------- the voyage to Pirate Harbour ----------

  private async runVoyage(): Promise<void> {
    const { game, ui, st, voyage } = this;
    ui.hud.setVisible(false);
    const start = state.progress('voyage');
    if (start === 0) {
      await this.boardShip(true);
      await st.say('egon', 'Ich komme mit. Nicht wegen euch. Wegen der Kanonen.', 'I’m coming along. Not because of you. Because of the cannons.');
      await st.say('pi', 'Kurs West – zum Piratenhafen!', 'Course west – to Pirate Harbour!');
      await st.cut(() => game.cam.setShot(this.deckShot(), true));
      await voyage.unmoor();
      game.cam.setShot(() => voyage.chaseShot(), false, 1.4);
      await voyage.sailTo(voyage.castOff, 5);
    } else {
      // the last sail leg finished before the break
      let leg = -1;
      for (let r = start - 1; r >= 0 && leg < 0; r--) leg = voyageLeg(r);
      await st.cut(() => {
        this.egonHome();
        this.riff.egon.hideAt(0);
        this.riff.setShipAfloat(true);
        voyage.place(leg < 0 ? voyage.castOff : voyage.legEnd(leg, SAIL2_LEGS));
      });
      await st.say('pi', 'Weiter geht’s, Käpt’n – da, wo wir umgedreht haben!', 'Onwards, Captain – from where we turned back!');
    }
    const res = await runVoyagePuzzle(this.ctx, {
      rng: this.rng(RNG.voyage),
      startRound: start,
      onProgress: (n) => state.setProgress('voyage', n),
      demo: start === 0,
      scene: this.range,
      before: async (r) => {
        if (voyageLeg(r) >= 0) return;
        voyage.hold();
        this.range.atSea();
      },
      after: async (r) => {
        const leg = voyageLeg(r);
        if (leg >= 0) {
          await voyage.sailTo(voyage.legEnd(leg, SAIL2_LEGS));
          return;
        }
        await this.range.fadeMarks();
        game.cam.setShot(() => voyage.chaseShot(), false, 1.4);
        await voyage.onCourse();
      },
    });
    ui.hud.setVisible(false);
    if (!res.done) {
      await this.leaveShip();
      await st.say('pi', 'Zurück an Egons Steg. Kein Problem – das Meer läuft nicht weg!', 'Back at Egon’s jetty. No problem – the sea isn’t going anywhere!');
      return;
    }
    await this.arrival();
  }

  private async arrival(): Promise<void> {
    const { game, ui, st } = this;
    ui.hud.setVisible(false);
    game.cam.setShot(this.framed(new THREE.Vector3(-96, 8, -158), new THREE.Vector3(-145, 3.5, -176)), false, 1.2);
    await wait(1.5);
    audio.fanfare();
    void game.poly.celebrate();
    await st.say('poly', 'Da! Der *Piratenhafen*!', 'There! *Pirate Harbour*!');
    await st.say('pi', 'Und das Schiff ist sogar noch ganz … ich sag lieber nichts mehr.', 'And the ship is even still in one piece … I’d better not say anything.');
    await st.say('egon', 'Kluger Vogel.', 'Clever bird.');
    await st.say(
      'narrator',
      'So erreichten Poly, Pi und Egon den Piratenhafen. Doch dort wartete schon jemand: Käpt’n Minusbart …',
      'And so Poly, Pi and Egon reached Pirate Harbour. But someone was already waiting for them there: Captain Minusbeard …',
    );
    state.setFlag('sailed2');
    state.data.pos = null;
    state.save();
    await ui.modals.endCard(
      loc('Kapitel 2 geschafft!', 'Chapter 2 complete!'),
      loc(
        'Poly hat mit Egons Taucherglocke seinen Hut zurückgeholt, die „Minus Zwei“ gehoben und zur „Plus Zwei“ getauft, Minusbarts Pulverkammer geknackt, das Riff-Tor freigeschossen und Madame Oktavias Seekarte gewonnen. Du kannst jetzt sicher mit ganzen Zahlen rechnen – auch mit Klammern und Gegenzahlen!',
        'Poly got his hat back with Egon’s diving bell, raised the “Minus Two” and renamed her the “Plus Two”, cracked Minusbeard’s powder room, blasted the reef gate open and won Madame Oktavia’s sea chart. You can now calculate confidently with integers – brackets and opposite numbers included!',
      ),
    );
    await ui.fade.to(1, 0.8);
    location.reload();
  }

  // ---------- Pi's help and things to look at ----------

  async piHint(): Promise<void> {
    const { st } = this;
    audio.squawk();
    switch (this.target()) {
      case 'egon':
        if (!state.flag('metEgon'))
          return st.say(
            'pi',
            'In dem alten *Taucherhelm* am Strand wohnt jemand. Sprich ihn an – vielleicht kann er uns helfen!',
            'Someone lives in the old *diving helmet* on the beach. Talk to them – maybe they can help us!',
          );
        if (!state.flag('bellDone'))
          return st.say(
            'pi',
            'Egon bringt dir das Tauchen bei – und mit seiner Glocke holen wir deinen Hut aus dem Blauen Loch!',
            'Egon is teaching you to dive – and with his bell we’ll get your hat back from the Blue Hole!',
          );
        return st.say(
          'pi',
          'Die *Minus Zwei* liegt im Blauen Loch. Sprich mit Egon – zusammen könnt ihr sie heben!',
          'The *Minus Two* is lying in the Blue Hole. Talk to Egon – together you can raise her!',
        );
      case 'powder':
        return st.say(
          'pi',
          'Ohne Kugeln keine Kanonen. Minusbarts *Pulverkammer* liegt im Norden der Insel.',
          'No cannonballs, no cannons. Minusbeard’s *powder room* is in the north of the island.',
        );
      case 'ship':
        return st.say(
          'pi',
          'Kugeln haben wir. Jetzt an Bord der *Plus Zwei* – und dann weg mit dem Brocken im Riff-Tor!',
          'We’ve got cannonballs. Now aboard the *Plus Two* – and then away with the boulder in the reef gate!',
        );
      case 'oktavia':
        if (!state.flag('magicDone'))
          return st.say(
            'pi',
            'Madame *Oktavia* sitzt auf ihrem magischen Quadrat am Riff-Tor im Westen. Sie hat Minusbarts Seekarte!',
            'Madame *Oktavia* sits on her magic square by the reef gate in the west. She has Minusbeard’s sea chart!',
          );
        return st.say(
          'pi',
          'Jetzt noch Oktavias *Prophezeiungen* durchschauen – dann rückt sie die Seekarte raus!',
          'Now see through Oktavia’s *prophecies* – then she’ll hand over the sea chart!',
        );
      case 'voyage':
        return st.say(
          'pi',
          'Wir haben die Seekarte! Ab an Bord der *Plus Zwei* und Leinen los – zum Piratenhafen!',
          'We’ve got the chart! Aboard the *Plus Two* and cast off – to Pirate Harbour!',
        );
      default:
        return st.say(
          'pi',
          'Kapitel 2 geschafft! Bei Egon und Oktavia kannst du trotzdem weiter üben.',
          'Chapter 2 complete! You can still practise with Egon and Oktavia.',
        );
    }
  }

  private async bellLook(): Promise<void> {
    const { st } = this;
    await st.say('poly', 'Eine alte *Taucherglocke*. Ziemlich rostig – aber hoffentlich dicht.', 'An old *diving bell*. Pretty rusty – but watertight, hopefully.');
    if (!state.flag('metEgon')) await st.say('pi', 'Wem die wohl gehört? Vielleicht dem Helm da drüben …', 'I wonder whose it is? Maybe the helmet over there …');
    else if (!state.flag('bellDone')) await st.say('pi', 'Egon zeigt dir, wie man damit taucht. Sprich mit ihm!', 'Egon will show you how to dive with it. Talk to him!');
    else await st.say('pi', 'Sie hat deinen Hut zurückgebracht. Gute alte Glocke.', 'It brought your hat back. Good old bell.');
  }

  private async diveSign(): Promise<void> {
    const { game, ui, st } = this;
    ui.hud.setVisible(false);
    game.cam.setShot(this.fixed(13.1, 3.8, 6.3, 15.6, 1.5, 1.0), false, 1.6);
    try {
      await st.say(
        'poly',
        'Da steht: „Tauchstation“. Und darunter, ganz klein: „Geschlossen. Für immer. – Egon“',
        'It says: “Diving Station”. And underneath, in tiny letters: “Closed. Forever. – Egon”',
      );
      if (state.flag('metEgon')) await st.say('pi', '„Für immer“ hat ja nicht lange gehalten.', '“Forever” didn’t last long, then.');
    } finally {
      st.follow();
      ui.hud.setVisible(true);
    }
  }

  private async coralLook(): Promise<void> {
    const { st } = this;
    await st.say('poly', 'Die Koralle, die unser Floß versenkt hat.', 'The coral that sank our raft.');
    await st.say('pi', 'Völlig harmlos. Hab ich ja gesagt. Für Korallen.', 'Completely harmless. Like I said. For corals.');
  }

  private async gateLook(): Promise<void> {
    const { game, ui, st } = this;
    const open = state.flag('gateOpen');
    ui.hud.setVisible(false);
    // from the lagoon: the boulder plugging the gap (a cut: a glide would pass its face), or the open gap with the harbour beyond
    if (open) game.cam.setShot(this.fixed(-4, 4, -7.5, -16, 2.5, -7.3), false, 1.4);
    else game.cam.setShot(this.gateShot(), true);
    try {
      if (open) {
        await st.say('poly', 'Das Riff-Tor ist frei. Dahinter liegt das offene Meer.', 'The reef gate is clear. Beyond it lies the open sea.');
        await st.say('pi', 'Und irgendwo da draußen: der Piratenhafen!', 'And somewhere out there: Pirate Harbour!');
        return;
      }
      await st.say('poly', 'Ein riesiger Felsbrocken. Er versperrt die einzige Lücke im Riff.', 'A huge boulder. It blocks the only gap in the reef.');
      if (!state.flag('shipRaised'))
        await st.say('pi', 'Ohne Schiff kommen wir hier sowieso nicht weg. Eins nach dem anderen!', 'Without a ship we can’t get away from here anyway. One thing at a time!');
      else await st.say('pi', 'Den pusten wir mit den Kanonen der *Plus Zwei* weg!', 'We’ll blast it away with the *Plus Two*’s cannons!');
    } finally {
      st.follow();
      ui.hud.setVisible(true);
    }
  }
}
