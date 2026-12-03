import * as THREE from 'three';
import { NavGrid } from '../engine/nav';
import { cloneModel, model } from '../engine/assets';
import { loc } from '../loc';
import { Turtle, Crab } from '../characters/turtle';
import { NumberPier, PIER } from './pier';
import { SteppingStones } from './stones';
import { makeCampfire, makeLogPile, makeRaft, makeSign, makeTablet, makeTelescope, shadow, type Raft } from './props';
import { Ocean, waveHeight } from './ocean';
import { Sky, SUN_DIR, HORIZON } from './sky';
import { HAFEN_ISLAND, NULL_ISLAND, RIFF_ISLAND, buildDepthTexture, buildIslandMesh, islandHeight, landness, terrainHeight } from './terrain';
import { rand01 } from './noise';

export const WORLD_MODELS = [
  'palm-bend', 'palm-straight', 'palm-detailed-bend', 'palm-detailed-straight',
  'rocks-a', 'rocks-b', 'rocks-c', 'rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c',
  'grass', 'grass-plant', 'grass-patch', 'barrel', 'crate', 'crate-bottles', 'bottle', 'chest',
  'ship-wreck', 'ship-pirate-large', 'ship-pirate-medium', 'ship-large', 'boat-row-small', 'flag',
  'tower-complete-large', 'tower-complete-small', 'castle-wall', 'castle-gate', 'structure-platform-dock', 'flag-pirate-high',
];

/** Important places on Null-Insel (x east, z south). */
export const SPOTS = {
  introPoly: { x: -8.5, z: -21.6 },
  cave: { x: -15, z: -5.6 },
  campfire: { x: -11.5, z: -1.8 },
  tortuga: { x: -2.6, z: -22.3 },
  tablet: { x: 26.2, z: -8.4 },
  logs: { x: 42.5, z: -4.5 },
  bottle: { x: -32.4, z: 2.5 },
  chest: { x: -27.5, z: 11 },
  wreck: { x: -33, z: 18.8 },
  /** Poly's shipyard on the beach; the finished raft is moored next to the pier stem. */
  raft: { x: 8.5, z: -20.4 },
  raftWater: { x: 2.5, z: -28.2 },
  telescope: { x: -14, z: -12.5 },
  rowboat: { x: -7.5, z: -24.4 },
  sign: { x: 1.9, z: -22.4 },
  stonesZ: -6,
  riffLanding: { x: 129, z: -128.3 },
};

export class World {
  readonly group = new THREE.Group();
  readonly nav: NavGrid;
  readonly pier = new NumberPier();
  readonly stones: SteppingStones;
  readonly ocean: Ocean;
  readonly sky: Sky;
  readonly tortuga = new Turtle();
  readonly crab: Crab;
  readonly raft: Raft;
  readonly bottle: THREE.Group;
  readonly logPile: THREE.Group;
  readonly chest: THREE.Group;
  readonly ship: THREE.Group;
  shipActive = true;
  private chestMixer: THREE.AnimationMixer;
  private chestClips: THREE.AnimationClip[];
  private campfire = makeCampfire();
  private obstacles: { x: number; z: number; r: number }[] = [];
  private palms: { x: number; z: number; top: number; mats: THREE.Material[]; op: number }[] = [];
  private raftFloating = false;

  constructor(
    scene: THREE.Scene,
    opts: { shadowSize: number },
  ) {
    this.group.name = 'world';
    scene.add(this.group);
    scene.fog = new THREE.Fog(HORIZON.clone(), 130, 430);
    scene.background = HORIZON.clone();

    this.sky = new Sky(opts.shadowSize);
    this.group.add(this.sky.group);
    this.ocean = new Ocean(buildDepthTexture(), SUN_DIR);
    this.group.add(this.ocean.group);
    for (const def of [NULL_ISLAND, RIFF_ISLAND, HAFEN_ISLAND]) this.group.add(buildIslandMesh(def));

    this.group.add(this.pier.group);

    // stepping stones between the east shore and the islet
    const z = SPOTS.stonesZ;
    let x0 = 20;
    while (islandHeight(NULL_ISLAND, x0 + 0.5, z) > 0.25) x0 += 0.5;
    let x1 = SPOTS.logs.x; // from the islet's centre westwards to its shore
    while (islandHeight(NULL_ISLAND, x1 - 0.5, z) > 0.25) x1 -= 0.5;
    const count = 6;
    const pts = Array.from({ length: count }, (_, i) => ({ x: x0 + ((i + 0.5) / count) * (x1 - x0), z: z + Math.sin(i * 1.7) * 0.25 }));
    this.stones = new SteppingStones(pts);
    this.group.add(this.stones.group);

    this.addCharactersAndProps();
    this.crab = new Crab(-3, 23.2, 9, 22.4, (x, zz) => this.groundHeight(x, zz));
    this.group.add(this.crab.root);

    this.raft = makeRaft();
    this.raft.group.visible = false;
    this.group.add(this.raft.group);

    this.bottle = cloneModel(model('bottle'), { x: SPOTS.bottle.x, z: SPOTS.bottle.z, scale: 0.9, parent: this.group });
    this.bottle.rotation.set(0, 0.6, Math.PI / 2);

    this.logPile = makeLogPile();
    this.logPile.position.set(SPOTS.logs.x, islandHeight(NULL_ISLAND, SPOTS.logs.x, SPOTS.logs.z), SPOTS.logs.z);
    this.logPile.rotation.y = 0.4;
    this.group.add(this.logPile);

    const chestT = model('chest');
    this.chest = cloneModel(chestT, { x: SPOTS.chest.x, z: SPOTS.chest.z, y: islandHeight(NULL_ISLAND, SPOTS.chest.x, SPOTS.chest.z) - 0.22, rotY: 1.2, scale: 1.25, parent: this.group });
    this.chestMixer = new THREE.AnimationMixer(this.chest);
    this.chestClips = chestT.animations;

    this.ship = cloneModel(model('ship-pirate-large'), { x: -60, z: -66, scale: 1.3, parent: this.group });
    this.ship.rotation.y = Math.PI / 2;

    this.nav = this.buildNav();
  }

  private place(name: string, x: number, z: number, rotY = 0, scale = 1, yOff = 0, obstacle = 0): THREE.Group {
    const y = terrainHeight(x, z) + yOff;
    const g = cloneModel(model(name), { x, z, y, rotY, scale, parent: this.group });
    if (obstacle > 0) this.obstacles.push({ x, z, r: obstacle });
    return g;
  }

  /** Palms get their own materials so they can fade out when they hide Poly from the camera. */
  private addPalm(name: string, x: number, z: number, rotY: number, scale: number): void {
    const g = this.place(name, x, z, rotY, scale, -0.05, 0.5);
    const mats: THREE.Material[] = [];
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = (m.material as THREE.Material).clone();
      mats.push(m.material);
    });
    this.palms.push({ x, z, top: 4.3 * scale, mats, op: 1 });
  }

  private fadeOccluders(dt: number, focus: THREE.Vector3, cam: THREE.Vector3): void {
    const dx = focus.x - cam.x;
    const dz = focus.z - cam.z;
    const len2 = dx * dx + dz * dz;
    for (const p of this.palms) {
      let target = 1;
      if (len2 > 1) {
        const t = ((p.x - cam.x) * dx + (p.z - cam.z) * dz) / len2;
        if (t > 0.05 && t < 1.08) {
          const px = cam.x + dx * t - p.x;
          const pz = cam.z + dz * t - p.z;
          const lineY = cam.y + (focus.y + 1.3 - cam.y) * t;
          if (px * px + pz * pz < 2.6 * 2.6 && lineY < p.top + 0.6) target = 0.22;
        }
      }
      const cx = p.x - cam.x;
      const cz = p.z - cam.z;
      if (cx * cx + cz * cz < 7.5 * 7.5 && cam.y < p.top + 7) target = 0.22;
      if (Math.abs(p.op - target) < 0.005) continue;
      p.op += (target - p.op) * (1 - Math.exp(-8 * dt));
      if (Math.abs(p.op - target) < 0.01) p.op = target;
      for (const m of p.mats) {
        m.transparent = p.op < 0.99;
        m.opacity = p.op;
        m.depthWrite = p.op > 0.6;
      }
    }
  }

  private addCharactersAndProps(): void {
    const T = SPOTS;
    // Opa Tortuga next to his pier
    this.tortuga.root.position.set(T.tortuga.x, islandHeight(NULL_ISLAND, T.tortuga.x, T.tortuga.z), T.tortuga.z);
    this.tortuga.homeYaw = this.tortuga.root.rotation.y = 0.5;
    this.group.add(this.tortuga.root);
    this.obstacles.push({ x: T.tortuga.x, z: T.tortuga.z, r: 0.7 });

    const sign = makeSign(loc('Zahlensteg', 'Number Pier'), 2.0);
    sign.position.set(T.sign.x, terrainHeight(T.sign.x, T.sign.z), T.sign.z);
    sign.rotation.y = -0.2;
    this.group.add(sign);
    this.obstacles.push({ x: T.sign.x, z: T.sign.z, r: 0.25 });

    const yard = makeSign(loc('Polys Werft', 'Poly’s Shipyard'), 2.0);
    yard.position.set(T.raft.x + 2.2, terrainHeight(T.raft.x + 2.2, T.raft.z + 0.3), T.raft.z + 0.3);
    yard.rotation.y = -0.35;
    this.group.add(yard);
    this.obstacles.push({ x: T.raft.x + 2.2, z: T.raft.z + 0.3, r: 0.25 });

    this.place('barrel', 3.6, -20.6, 0.3, 0.8, 0, 0.6);
    this.place('crate', 4.6, -21.6, 0.7, 0.9, 0, 0.7);
    this.place('crate-bottles', -5, -20.2, 0.2, 0.85, 0, 0.7);
    this.place('boat-row-small', T.rowboat.x, T.rowboat.z, 2.6, 1.0, -0.1, 1.3);
    this.place('flag', 5.7, -22.3, 0, 1, 0, 0.3);

    // Poly's cave: rock formation with a dark entrance
    const c = T.cave;
    this.place('rocks-b', c.x - 2.2, c.z - 1.0, 0.4, 1.5, -0.2, 2.0);
    this.place('rocks-a', c.x + 2.4, c.z - 0.8, 2.6, 1.3, -0.2, 2.0);
    this.place('rocks-c', c.x, c.z - 2.0, 1.2, 1.6, 1.4, 1.6);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(1.25, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#141010' }));
    hole.scale.set(1, 1.35, 1);
    hole.position.set(c.x, terrainHeight(c.x, c.z) - 0.05, c.z - 0.9);
    this.group.add(hole);
    this.obstacles.push({ x: c.x, z: c.z - 1.2, r: 1.2 });

    this.campfire.group.position.set(T.campfire.x, terrainHeight(T.campfire.x, T.campfire.z), T.campfire.z);
    this.group.add(this.campfire.group);
    this.obstacles.push({ x: T.campfire.x, z: T.campfire.z, r: 0.8 });

    const tele = makeTelescope();
    tele.position.set(T.telescope.x, terrainHeight(T.telescope.x, T.telescope.z), T.telescope.z);
    tele.rotation.y = Math.PI * 0.8;
    this.group.add(tele);
    this.obstacles.push({ x: T.telescope.x, z: T.telescope.z, r: 0.45 });

    const tablet = makeTablet();
    tablet.position.set(T.tablet.x, terrainHeight(T.tablet.x, T.tablet.z), T.tablet.z);
    tablet.rotation.y = -0.5;
    this.group.add(tablet);
    this.obstacles.push({ x: T.tablet.x, z: T.tablet.z, r: 0.8 });

    // wreck of the "Minus One" on the west beach
    // stranded stern-first in the shallows (Captain Minusbeard sailed backwards)
    const wreck = this.place('ship-wreck', T.wreck.x, T.wreck.z, -1.75, 1.0);
    wreck.position.y = -2.2;
    wreck.rotation.z = 0.1;
    this.place('rocks-sand-a', -30.5, 14.5, 0.5, 0.7, -0.2, 1.6);
    this.place('rocks-sand-c', -24.5, 14.8, 1.9, 0.6, -0.2, 1.0);
    this.place('barrel', -34.8, 5.8, 1.2, 0.8, -0.25);

    // palms, rocks and grass – deterministic scatter
    const keep = [
      T.introPoly, T.cave, T.campfire, T.tortuga, T.tablet, T.logs, T.bottle, T.chest, T.raft, T.telescope, T.rowboat, T.sign,
      { x: 0, z: -18 }, { x: 0, z: -14 }, { x: 28, z: -6 }, { x: 34, z: -6 },
    ];
    const free = (x: number, z: number, r: number) =>
      keep.every((k) => (k.x - x) ** 2 + (k.z - z) ** 2 > r * r) && !(Math.abs(x) < 3.5 && z < -16) && this.obstacles.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + 1.5) ** 2);
    const palms = ['palm-bend', 'palm-straight', 'palm-detailed-bend', 'palm-detailed-straight'];
    let placed = 0;
    for (let i = 0; i < 900 && placed < 26; i++) {
      const x = -48 + rand01(i * 3 + 1) * 100;
      const z = -40 + rand01(i * 3 + 2) * 76;
      const L = landness(NULL_ISLAND, x, z);
      if (L < 3.2 || L > (x > 34 ? 7 : 11)) continue;
      if (!free(x, z, 4.2) || (x > -15 && x < 15 && z < -14)) continue;
      const name = palms[Math.floor(rand01(i * 7 + 5) * palms.length)];
      this.addPalm(name, x, z, rand01(i * 11) * Math.PI * 2, 0.95 + rand01(i * 13) * 0.3);
      placed++;
    }
    for (let i = 0; i < 400; i++) {
      const x = -48 + rand01(5000 + i * 3) * 100;
      const z = -40 + rand01(5001 + i * 3) * 76;
      const L = landness(NULL_ISLAND, x, z);
      if (L < 5 || !free(x, z, 3)) continue;
      const kind = rand01(6000 + i);
      const name = kind < 0.4 ? 'grass-plant' : kind < 0.75 ? 'grass' : 'grass-patch';
      const base = name === 'grass-plant' ? 0.6 : 0.9;
      this.place(name, x, z, rand01(7000 + i) * 6.28, base + rand01(8000 + i) * 0.35, -0.02);
    }
    const rockSpots: [string, number, number, number][] = [
      ['rocks-sand-b', 18, -21, 0.8],
      ['rocks-sand-c', -20, -18, 0.7],
      ['rocks-sand-a', 22, 12, 0.8],
      ['rocks-c', -19, -13, 0.9],
      ['rocks-a', -25, -16, 0.7],
      ['rocks-sand-c', 14, 20, 0.6],
      ['rocks-sand-b', 46, -2, 0.6],
    ];
    for (const [name, x, z, s] of rockSpots) this.place(name, x, z, x * 0.7, s, -0.2, 2.0 * s);

    // the islet: more palms
    for (const [x, z, r] of [[39, -10, 0.3], [45, -9, 1.8], [44, -1, 2.5], [38.5, -2.2, 4]] as const) this.addPalm(palms[(x | 0) % 4], x, z, r, 1.25);

    // Riff (reef atoll) – next island, decor only for now
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.2;
      const x = 130 + Math.cos(a) * 15;
      const z = -150 + Math.sin(a) * 15;
      if (i % 2 === 0) this.place(palms[i % 4], x, z, a, 1.7, -0.05);
      else this.place('rocks-sand-c', x, z, a, 0.8, -0.2);
    }
    // Piratenhafen – the pirate harbour far in the north-west
    this.place('tower-complete-large', -168, -205, 0.3, 1.6, -0.1);
    this.place('tower-complete-small', -150, -190, 0.6, 1.5, -0.1);
    this.place('castle-wall', -160, -180, 0, 2, -0.1);
    this.place('castle-gate', -166, -180, 0, 2, -0.1);
    this.place('flag-pirate-high', -158, -200, 0, 2, -0.1);
    for (const [x, z] of [[-176, -176], [-150, -172], [-182, -205]]) this.place(palms[Math.abs(x) % 4], x, z, x, 2.2, -0.05);
    const harbourShips: [string, number, number, number][] = [
      ['ship-pirate-medium', -128, -160, 0.4],
      ['ship-large', -195, -158, 2.0],
    ];
    for (const [name, x, z, r] of harbourShips) {
      const s = cloneModel(model(name), { x, z, rotY: r, scale: 1.2, parent: this.group });
      s.userData.bob = true;
    }
    shadow(this.group);
  }

  private buildNav(): NavGrid {
    const def = NULL_ISLAND;
    const nav = new NavGrid(def.minX, def.minZ, def.maxX - def.minX, def.maxZ - def.minZ, 0.5);
    nav.fill((x, z) => {
      const h = islandHeight(def, x, z);
      if (h < 0.14) return false;
      const dx = Math.abs(islandHeight(def, x + 0.5, z) - islandHeight(def, x - 0.5, z));
      const dz = Math.abs(islandHeight(def, x, z + 0.5) - islandHeight(def, x, z - 0.5));
      return dx < 0.9 && dz < 0.9;
    });
    for (const o of this.obstacles) nav.paintCircle(o.x, o.z, o.r, 0);
    nav.erode(1);
    nav.paintRect(-0.35, PIER.stemZ1 - 0.2, 0.35, PIER.stemZ0 + 1.2, 1);
    nav.paintRect(-10.25, PIER.z - 0.3, 10.25, PIER.z + 0.3, 1);
    return nav;
  }

  /** After the ordering puzzle the stones carry Poly to the islet. */
  setStonesRaised(on: boolean): void {
    this.stones.setRaised(on);
    this.updateStoneNav();
  }

  updateStoneNav(): void {
    const pts = this.stones.points;
    const first = pts[0];
    const last = pts[pts.length - 1];
    const v = this.stones.raised ? 1 : 0;
    for (let i = 0; i + 1 < pts.length; i++) this.nav.paintSegment(pts[i], pts[i + 1], 0.3, v);
    this.nav.paintSegment({ x: first.x - 1.6, z: first.z }, first, 0.3, v);
    this.nav.paintSegment(last, { x: last.x + 1.6, z: last.z }, 0.3, v);
  }

  /** Floating raft next to the pier, ready to sail. */
  setRaftBuilt(on: boolean): void {
    this.raft.group.visible = on;
    this.raftFloating = on;
    if (on) {
      this.raft.group.position.set(SPOTS.raftWater.x, 0, SPOTS.raftWater.z);
      this.raft.group.rotation.set(0, 0, 0);
      this.raft.mast.visible = true;
    }
  }

  setRaftFloating(on: boolean): void {
    this.raftFloating = on;
  }

  async openChest(): Promise<void> {
    const clip = THREE.AnimationClip.findByName(this.chestClips, 'open');
    if (!clip) return;
    const action = this.chestMixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.reset().play();
    await new Promise<void>((resolve) => {
      const done = () => {
        this.chestMixer.removeEventListener('finished', done);
        resolve();
      };
      this.chestMixer.addEventListener('finished', done);
    });
  }

  setChestOpen(): void {
    const clip = THREE.AnimationClip.findByName(this.chestClips, 'open');
    if (!clip) return;
    const action = this.chestMixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.reset().play();
    this.chestMixer.update(clip.duration + 0.01);
  }

  groundHeight(x: number, z: number): number {
    let h = terrainHeight(x, z);
    const deck = this.pier.deckAt(x, z);
    if (deck !== null) h = Math.max(h, deck);
    const st = this.stones.heightAt(x, z);
    if (st !== null) h = Math.max(h, st);
    return h;
  }

  isWood(x: number, z: number): boolean {
    return this.pier.deckAt(x, z) !== null || this.stones.heightAt(x, z) !== null;
  }

  update(dt: number, t: number, focus: THREE.Vector3, cam: THREE.Vector3): void {
    this.sky.update(dt, focus, cam);
    this.fadeOccluders(dt, focus, cam);
    this.ocean.update(t, cam);
    this.campfire.update(t);
    this.chestMixer.update(dt);
    this.tortuga.update(dt, t);
    this.crab.update(dt, t);
    if (this.bottle.visible) this.bottle.position.y = waveHeight(this.bottle.position.x, this.bottle.position.z, t) + 0.05;
    if (this.raftFloating) {
      const p = this.raft.group.position;
      p.y = waveHeight(p.x, p.z, t) * 0.8 - 0.05;
      this.raft.group.rotation.z = Math.sin(t * 1.3) * 0.04;
      this.raft.group.rotation.x = Math.sin(t * 1.1 + 1) * 0.03;
    }
    if (this.shipActive) {
      this.ship.position.x += dt * 3.2;
      if (this.ship.position.x > 260) this.ship.position.x = -260;
      this.ship.position.y = waveHeight(this.ship.position.x, this.ship.position.z, t) * 0.6 - 0.1;
      this.ship.rotation.z = Math.sin(t * 0.8) * 0.03;
    }
  }
}
