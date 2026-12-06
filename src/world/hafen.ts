import * as THREE from 'three';
import type { NavGrid } from '../engine/nav';
import { cloneModel, model } from '../engine/assets';
import { textPlane, textTexture } from '../engine/textures';
import { Minusbart } from '../characters/minusbart';
import { IP_LOOK, Parrot } from '../characters/parrot';
import { mat } from '../characters/parts';
import { Pelican } from '../characters/pelican';
import { makeSabre } from '../characters/sabre';
import { Swordfish } from '../characters/swordfish';
import { onLangChange, tr } from '../i18n';
import { loc, type Loc } from '../loc';
import { fmt } from '../math/integers';
import { Batch } from './batch';
import { waveHeight } from './ocean';
import type { Occluders } from './palms';
import { makeSign, makeTelescope, shadow } from './props';
import { Chain, Rope } from './rope';
import { SHIP_FLOAT, SHIP_GUNNER, SHIP_SCALE, shipOccluder, type RiffWorld } from './riff';
import { HAFEN_SPOTS, HOUSES, MINUSBART_YAW, MOORING, PAVE_Y, PENNY_STEP, PLANK, PLANK_END, PONTOON, hafenDecor, hafenDeckAt, hafenNav, hafenPavedAt, houseHalf, plankX } from './hafenLayout';
import { buildHouse, buildKodex, buildPavement, buildPub, buildQuay, makeBollard, makeLamp, makeWell, type Pub } from './hafenTown';
import { HAFEN_C, QUAY_Z, hafenLocal, terrainHeight } from './terrain';

const L = hafenLocal;
const C = HAFEN_C;

/** Mooring lines from the Plus Zwei (hull space) to bollards on the quay (world), and how much they sag. */
const LINES = [
  { hull: new THREE.Vector3(0.6, 2.4, 3.9), quay: L(-6.2, -7.0), sag: 0.5 },
  { hull: new THREE.Vector3(0.9, 2.6, -3.7), quay: L(12.5, -7.0), sag: 0.45 },
];
/** Penny's chain runs from the bow to the iron bollard by the pirate code. */
const CHAIN_HULL = new THREE.Vector3(1.1, 1.9, 2.8);
/** Height above the paving where lines are made fast on a bollard. */
const BOLLARD_TIE = 0.4;

/** Pirate Harbour: the quay town with Penny's pub, the fencing pontoon, the plank, the fort and the Minus Drei. */
export class HafenWorld {
  readonly group = new THREE.Group();
  readonly nav: NavGrid;
  readonly pub: Pub;
  readonly kodex: THREE.Group;
  readonly minusDrei = new THREE.Group();
  readonly telescope: THREE.Group;
  /**
   * Ip's perches in the order he flies to them (see PERCH_VIEWS), each facing north: the pub's name board, the fort's
   * flagpole, the well's roof, the Plus Zwei's masthead (riding on the ship) and the plank's end pile.
   */
  readonly perches: THREE.Object3D[];
  /** Top of the fort's flagpole, seen through the telescope at the lookout. */
  readonly fortFlag: THREE.Vector3;
  readonly minusbart = new Minusbart();
  /** Minusbart's parrot; sits on his shoulder until he steals Poly's hat. */
  readonly ip: Parrot;
  readonly penny = new Pelican();
  readonly espadon = new Swordfish();
  /** The Plus Zwei lies at her mooring (lines out, bobbing at the quay). */
  moored = false;
  private readonly lines: Rope[];
  private readonly chain: Chain;
  private readonly padlock: THREE.Group;
  private chained = false;
  private readonly mdName = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false });
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();

  constructor(
    occluders: Occluders,
    private readonly riff: RiffWorld,
    scene: THREE.Scene,
  ) {
    this.group.name = 'hafen';
    const obstacles: { x: number; z: number; r: number }[] = [];

    for (const d of hafenDecor()) {
      const g = cloneModel(model(d.model), { x: d.x, z: d.z, y: terrainHeight(d.x, d.z) + d.yOff, rotY: d.rotY, scale: d.scale, parent: this.group });
      if (d.palm) occluders.add(g, d.x, d.z, 4.3 * d.scale);
    }

    const pave = buildPavement();
    pave.name = 'pavement';
    this.group.add(pave);
    const quay = buildQuay();
    quay.name = 'quay';
    this.group.add(quay);

    this.pub = buildPub(loc('Zur Schwarzen Null', 'The Zero Sum'));
    this.group.add(this.pub.group);
    obstacles.push(...this.pub.obstacles);
    // in the way once the camera is turned to look across the basin at Poly by the counter
    const pubPts = [-18.4, -16.0, -13.5, -11.0, -8.6].map((lx) => L(lx, -5.8));
    occluders.add(this.pub.group, pubPts[0].x, pubPts[0].z, Math.max(PAVE_Y + 4.35, this.pub.signTop.y), { points: pubPts.slice(1), radius: 1.9, orbitOnly: true });

    const k = HAFEN_SPOTS.kodex;
    this.kodex = buildKodex();
    this.kodex.position.set(k.x, PAVE_Y, k.z);
    this.group.add(this.kodex);
    for (const dx of [-0.8, 0, 0.8]) obstacles.push({ x: k.x + dx, z: k.z, r: 0.45 });

    HOUSES.forEach((h, i) => {
      const { mesh, top } = buildHouse(h, i + 1);
      this.group.add(mesh);
      const { hx, hz } = houseHalf(h);
      occluders.add(mesh, h.x, h.z, top, { radius: Math.max(hx, hz) + 0.6 });
    });

    // bollards along the quay: the bow and stern lines', Penny's chain bollard by the code, two spare ones
    for (const [lx, lz] of [[-6.2, -7.0], [-3.6, -7.0], [12.5, -7.0], [21.3, -7.0], [24.65, -4.6], [24.65, 1.2]] as const) {
      const p = L(lx, lz);
      const b = makeBollard();
      b.position.set(p.x, PAVE_Y, p.z);
      this.group.add(b);
      obstacles.push({ ...p, r: 0.4 });
    }

    const well = makeWell();
    const wp = L(4.5, 3.5);
    well.position.set(wp.x, PAVE_Y, wp.z);
    well.rotation.y = 0.35;
    this.group.add(well);
    obstacles.push({ ...wp, r: 1.15 });

    for (const [lx, lz] of [[-1.2, 4.2], [11.5, 4.6], [20.6, 0.8], [-19.3, 1.5], [10.6, -6.5]] as const) {
      const p = L(lx, lz);
      const lamp = makeLamp();
      lamp.position.set(p.x, PAVE_Y, p.z);
      this.group.add(lamp);
      obstacles.push({ ...p, r: 0.35 });
    }

    // harbour clutter: Minusbart's barrel by the pub, cargo on the quay, a cannon at the corner, a rowboat on the beach
    const place = (name: string, lx: number, lz: number, rotY: number, scale: number, r: number, y?: number) => {
      const p = L(lx, lz);
      const g = cloneModel(model(name), { x: p.x, z: p.z, y: y ?? PAVE_Y, rotY, scale, parent: this.group });
      if (r) obstacles.push({ ...p, r });
      return g;
    };
    place('barrel', -6.3, -4.5, 0.3, 0.75, 0.55).userData.noPerch = true;
    place('crate', 0.6, -6.3, 0.15, 0.85, 0.65);
    place('crate-bottles', 1.75, -6.25, -0.2, 0.85, 0.65);
    place('crate', 1.15, -6.3, 0.4, 0.75, 0, PAVE_Y + 0.66);
    place('barrel', 14.4, -6.35, 0.8, 0.75, 0.55);
    place('barrel', 22.6, -5.6, 1.9, 0.75, 0.55);
    place('barrel', 23.5, -5.9, 0.6, 0.7, 0.5);
    place('cannon', 23.9, -6.5, (3 * Math.PI) / 4, 1, 0.8);
    place('crate', 22.4, 2.6, 0.7, 0.85, 0.65);
    const boat = L(28.6, 5.6);
    cloneModel(model('boat-row-small'), { x: boat.x, z: boat.z, y: terrainHeight(boat.x, boat.z) - 0.12, rotY: 0.9, scale: 1.2, parent: this.group });

    this.buildPontoon(obstacles);
    this.buildPlank();
    this.buildMinusDrei();
    shipOccluder(occluders, this.minusDrei, 5.6);
    this.fortFlag = this.buildFort();

    // the lookout on the west shore, its telescope trained on the fort
    const tp = HAFEN_SPOTS.telescope;
    this.telescope = makeTelescope();
    this.telescope.position.set(tp.x, terrainHeight(tp.x, tp.z), tp.z);
    this.telescope.rotation.y = Math.atan2(this.fortFlag.x - tp.x, this.fortFlag.z - tp.z);
    this.group.add(this.telescope);
    obstacles.push({ ...tp, r: 0.5 });

    shadow(this.group);
    pave.castShadow = false;
    // flat labels lying on the planks would only shadow the boards they rest on
    this.group.traverse((o) => {
      if (o.name === 'plank-label') o.castShadow = false;
    });

    // mooring lines and Penny's chain (shown while the Plus Zwei lies at the quay)
    const hemp = mat('#cdb27a', { roughness: 0.95 });
    this.lines = LINES.map(() => new Rope(0.045, hemp, 16, 5));
    for (const r of this.lines) {
      r.mesh.visible = false;
      this.group.add(r.mesh);
    }
    this.chain = new Chain(0.13, mat('#3a3633', { metalness: 0.6, roughness: 0.45 }), 64);
    this.chain.mesh.visible = false;
    this.group.add(this.chain.mesh);
    this.padlock = makePadlock();
    const cb = HAFEN_SPOTS.bollard;
    this.padlock.position.set(cb.x, PAVE_Y + 0.22, cb.z + 0.24);
    this.padlock.visible = false;
    this.group.add(this.padlock);

    // the harbour folk at their usual places
    const mb = HAFEN_SPOTS.minusbart;
    this.minusbart.root.position.set(mb.x, PAVE_Y, mb.z);
    this.minusbart.root.rotation.y = MINUSBART_YAW;
    this.group.add(this.minusbart.root);
    obstacles.push({ ...mb, r: 0.5 });
    this.ip = new Parrot(scene, IP_LOOK);
    this.ip.perchOn(this.minusbart.shoulder);
    const pp = HAFEN_SPOTS.penny;
    this.penny.root.position.set(pp.x, PAVE_Y + PENNY_STEP, pp.z);
    this.group.add(this.penny.root);
    const ep = HAFEN_SPOTS.espadon;
    this.espadon.root.position.set(ep.x, 0, ep.z);
    this.group.add(this.espadon.root);

    const perch = (p: THREE.Vector3, parent: THREE.Object3D = this.group) => {
      const o = new THREE.Object3D();
      o.position.copy(p);
      parent.add(o);
      return o;
    };
    // the top of the main mast (Kenney model (0, 9.96, −0.62)), turned back against the moored ship's heading
    const mast = perch(new THREE.Vector3(0, 9.96 * SHIP_SCALE, -0.62 * SHIP_SCALE), riff.ship);
    mast.rotation.y = -MOORING.yaw;
    this.perches = [
      perch(this.pub.signTop),
      perch(this.fortFlag),
      perch(new THREE.Vector3(wp.x, PAVE_Y + 2.5, wp.z)),
      mast,
      perch(new THREE.Vector3(PLANK_END + 0.05, PLANK.y + 1.45, PLANK.z - PLANK.w / 2 - 0.12)),
    ];

    this.nav = hafenNav(obstacles);
  }

  /** Espadon's floating pontoon with its gangway, a training dummy, a sabre rack and the school's sign. */
  private buildPontoon(obstacles: { x: number; z: number; r: number }[]): void {
    const p = PONTOON;
    const b = new Batch();
    const top = p.y;
    const xm = (p.x0 + p.x1) / 2;
    const zm = (p.z0 + p.z1) / 2;
    const W = p.x1 - p.x0;
    const D = p.z1 - p.z0;
    const float = new THREE.CylinderGeometry(0.34, 0.34, W - 0.5, 10);
    for (const z of [p.z0 + 0.65, zm, p.z1 - 0.65]) b.add(float, '#36404a', xm, top - 0.45, z, { rz: Math.PI / 2 });
    for (const z of [p.z0 + 0.08, p.z1 - 0.08]) b.box(W, 0.2, 0.16, '#5a3a22', xm, top - 0.18, z);
    for (const x of [p.x0 + 0.08, p.x1 - 0.08]) b.box(0.16, 0.2, D, '#5a3a22', x, top - 0.18, zm);
    const n = Math.round(W / 0.42);
    for (let i = 0; i < n; i++) {
      const x = p.x0 + ((i + 0.5) * W) / n;
      b.box(W / n - 0.04, 0.08, D, i % 3 ? '#b07a45' : '#a87141', x, top - 0.04, zm + Math.sin(i * 2.3) * 0.015);
    }
    // piles that hold the pontoon in place, at its outer corners
    const pile = new THREE.CylinderGeometry(0.15, 0.17, 4.6, 8);
    for (const [x, z] of [[p.x0 - 0.12, p.z0 - 0.12], [p.x1 + 0.12, p.z0 - 0.12], [p.x1 + 0.12, p.z1 - 0.4]]) b.add(pile, '#5a3a22', x, top + 0.9 - 2.3, z);

    // the gangway from the quay's coping down to the pontoon, with handrails
    const zTop = C.z + QUAY_Z + 0.2;
    const zBot = p.z1;
    const run = zTop - zBot;
    const rise = PAVE_Y - top;
    const len = Math.hypot(run, rise);
    const slope = Math.atan2(rise, run);
    const m = Math.round(len / 0.3);
    for (let i = 0; i < m; i++) {
      const t = (i + 0.5) / m;
      b.box(p.gw, 0.06, len / m - 0.04, i % 2 ? '#a87141' : '#b07a45', p.gx, top + rise * t - 0.03, zBot + run * t, 0, -slope);
    }
    for (const s of [-1, 1]) {
      const x = p.gx + s * (p.gw / 2 + 0.03);
      b.box(0.08, 0.14, len, '#5a3a22', x, (top + PAVE_Y) / 2 - 0.09, (zTop + zBot) / 2, 0, -slope);
      b.box(0.06, 0.06, len, '#6b4426', x, (top + PAVE_Y) / 2 + 0.88, (zTop + zBot) / 2, 0, -slope);
      for (const [z, y] of [[zBot + 0.05, top], [zTop - 0.05, PAVE_Y]]) b.box(0.08, 0.92, 0.08, '#5a3a22', x, y + 0.44, z);
    }

    // training dummy in the south-east corner by the gangway, out of the way of the bouts at the north edge
    const dx = p.x1 - 0.8;
    const dz = p.z1 - 0.9;
    b.box(0.5, 0.08, 0.12, '#5a3a22', dx, top + 0.04, dz);
    b.box(0.12, 0.08, 0.5, '#5a3a22', dx, top + 0.04, dz);
    b.box(0.12, 1.85, 0.12, '#6b4426', dx, top + 0.92, dz);
    b.add(new THREE.CylinderGeometry(0.3, 0.26, 0.85, 10), '#d8c08a', dx, top + 1.28, dz);
    b.add(new THREE.SphereGeometry(0.21, 10, 8), '#d8c08a', dx, top + 1.92, dz);
    b.box(1.15, 0.09, 0.09, '#6b4426', dx, top + 1.5, dz);
    b.add(new THREE.CircleGeometry(0.16, 14), '#c8352c', dx, top + 1.3, dz + 0.285);
    b.add(new THREE.CircleGeometry(0.08, 12), '#f4efe4', dx, top + 1.3, dz + 0.29);
    obstacles.push({ x: dx, z: dz, r: 0.45 });

    // sabre rack on the west edge, facing east
    const rx = p.x0 + 0.35;
    const rz = zm + 0.4;
    for (const s of [-1, 1]) b.box(0.1, 1.5, 0.1, '#5a3a22', rx, top + 0.75, rz + s * 0.7);
    b.box(0.1, 0.1, 1.6, '#6b4426', rx, top + 1.45, rz);
    b.box(0.3, 0.06, 1.5, '#6b4426', rx + 0.05, top + 0.3, rz);
    this.group.add(b.build());
    for (const s of [-1, 0, 1]) {
      const sabre = makeSabre(0.85);
      // hanging point down from the rail, the knuckle bow towards the pontoon
      sabre.rotation.set(0, Math.PI / 2, Math.PI);
      sabre.position.set(rx + 0.07, top + 1.38, rz + s * 0.42);
      this.group.add(sabre);
    }
    obstacles.push({ x: rx, z: rz, r: 0.55 });

    const sp = L(20.2, -6.55);
    const sign = makeSign(loc('Fechtschule Espadon', 'Espadon’s Fencing School'), 2.9);
    sign.position.set(sp.x, PAVE_Y, sp.z);
    sign.rotation.y = -0.25;
    this.group.add(sign);
    obstacles.push({ ...sp, r: 0.3 });
  }

  /** "The plank": numbered boards from −3 to 4 over the water, like a number line, with a tall pile at its end. */
  private buildPlank(): void {
    const k = PLANK;
    const b = new Batch();
    const th = 0.1;
    const y = k.y - th / 2;
    b.box(k.lead - 0.04, th, k.w, '#9a6a3c', k.x0 + k.lead / 2, y, k.z);
    for (let n = k.first; n <= k.last; n++) {
      const col = n === 0 ? '#e0b04a' : n % 2 === 0 ? '#b98149' : '#c48d55';
      b.box(k.step - 0.05, th, k.w, col, plankX(n), y + Math.sin(n * 1.7) * 0.006, k.z);
    }
    for (const s of [-1, 1]) b.box(PLANK_END - k.x0, 0.16, 0.12, '#5a3a22', (k.x0 + PLANK_END) / 2, k.y - th - 0.08, k.z + s * (k.w / 2 - 0.18));
    const pile = new THREE.CylinderGeometry(0.12, 0.14, 1, 7);
    for (let x = k.x0 + 1.9; x < PLANK_END - 0.5; x += 2.6) {
      for (const s of [-1, 1]) b.add(pile, '#5a3a22', x, (k.y - 0.12 - 3.2) / 2, k.z + s * (k.w / 2 + 0.06), { sy: k.y - 0.12 + 3.2 });
    }
    // the end pile, a little taller than the rest: Ip's last perch
    const endH = k.y + 1.35 + 3.2;
    b.add(pile, '#5a3a22', PLANK_END + 0.05, k.y + 1.35 - endH / 2, k.z - k.w / 2 - 0.12, { sx: 1.3, sz: 1.3, sy: endH });
    b.add(pile, '#5a3a22', PLANK_END + 0.05, (k.y - 0.12 - 3.2) / 2, k.z + k.w / 2 + 0.06, { sy: k.y - 0.12 + 3.2 });
    // a number line along the plank's south edge: ticks under every number, an arrow towards the plus side
    const ly = k.y + 0.008;
    const lz = k.z + k.w / 2 - 0.12;
    b.box(PLANK_END - k.x0 - k.lead - 0.15, 0.012, 0.04, '#2a1d12', (k.x0 + k.lead + PLANK_END) / 2 - 0.08, ly, lz);
    for (let n = k.first; n <= k.last; n++) b.box(0.035, 0.012, 0.2, '#2a1d12', plankX(n), ly, lz - 0.06);
    b.add(new THREE.CircleGeometry(0.13, 3), '#2a1d12', PLANK_END - 0.12, ly, lz, { rx: -Math.PI / 2 });
    const mesh = b.build();
    mesh.name = 'plank';
    this.group.add(mesh);
    // numbers readable from the south, where the duel is watched
    for (let n = k.first; n <= k.last; n++) {
      const color = n < 0 ? '#7d1414' : n > 0 ? '#14306e' : '#1b1b1b';
      const label = textPlane(fmt(n), 0.95, 0.62, { width: 256, height: 168, font: 'bold 120px Nunito, sans-serif', color, stroke: 'rgba(255,240,210,0.85)', strokeWidth: 10 });
      label.rotation.x = -Math.PI / 2;
      // clear of the boards' slight unevenness (±0.006)
      label.position.set(plankX(n), k.y + 0.016, k.z - 0.1);
      label.name = 'plank-label';
      this.group.add(label);
    }
  }

  /** Minusbart's ship at anchor in the basin, bow to the west, her name on the stern facing ships sailing in. */
  private buildMinusDrei(): void {
    const s = HAFEN_SPOTS.minusDrei;
    const g = this.minusDrei;
    g.name = 'minus-drei';
    g.position.set(s.x, SHIP_FLOAT, s.z);
    g.rotation.set(0, -Math.PI / 2, 0, 'YXZ');
    const hull = cloneModel(model('ship-pirate-medium'), { x: 0, z: 0, scale: SHIP_SCALE, parent: g });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.44), this.mdName);
    // redrawn on a language change, so the fading must not work on a copy
    this.mdName.userData.fadeInPlace = true;
    board.position.set(0, 2.7, -5.36);
    board.rotation.y = Math.PI;
    hull.add(board);
    const name: Loc = loc('Minus Drei', 'Minus Three');
    const draw = () => {
      this.mdName.map?.dispose();
      this.mdName.map = textTexture(tr(name), { width: 512, height: 96, font: 'bold 70px "Pirata One", serif', color: '#f3e2b4', bg: '#3d2714' });
      this.mdName.needsUpdate = true;
    };
    draw();
    onLangChange(draw);
    void document.fonts?.ready.then(draw);
    this.group.add(g);
  }

  /** The fort on the hill across the basin: a tall tower flying the pirate flag, a small one, walls and cannons. Returns the flag's top. */
  private buildFort(): THREE.Vector3 {
    const f = HAFEN_SPOTS.fort;
    const s = 1.25;
    const ground = (x: number, z: number) => terrainHeight(x, z);
    const ty = ground(f.x, f.z) - 0.35;
    cloneModel(model('tower-complete-large'), { x: f.x, z: f.z, y: ty, rotY: 0.3, scale: s, parent: this.group });
    const small = L(-1.2, -40.4);
    cloneModel(model('tower-complete-small'), { x: small.x, z: small.z, y: ground(small.x, small.z) - 0.35, rotY: -0.2, scale: 1.15, parent: this.group });
    // a wall with the gate between the towers, facing the basin
    const walls: [string, number, number][] = [
      ['castle-wall', -5.3, -40.9],
      ['castle-gate', -3.0, -40.6],
    ];
    for (const [name, lx, lz] of walls) {
      const p = L(lx, lz);
      cloneModel(model(name), { x: p.x, z: p.z, y: ground(p.x, p.z) - 0.5, rotY: 0.05, scale: 1.1, parent: this.group });
    }
    for (const [lx, lz, r] of [[-10.6, -38.4, -0.25], [-6.4, -38.1, 0.1]] as const) {
      const p = L(lx, lz);
      cloneModel(model('cannon'), { x: p.x, z: p.z, y: ground(p.x, p.z) - 0.05, rotY: r, scale: 1, parent: this.group });
    }
    const top = ty + 10.0 * s;
    cloneModel(model('flag-pirate-high'), { x: f.x, z: f.z, y: top - 0.1, rotY: 0.3, scale: 1.2, parent: this.group });
    return new THREE.Vector3(f.x, top - 0.1 + 3.6 * 1.2, f.z);
  }

  /** Height of walkable planks (the pontoon, its gangway, the plank) at a point, if any. */
  deckAt(x: number, z: number): number | null {
    return hafenDeckAt(x, z);
  }

  /** Height of the paving (square and quay) at a point, if any. */
  pavedAt(x: number, z: number): number | null {
    return hafenPavedAt(x, z);
  }

  /** The Plus Zwei alongside the quay with her lines out and Egon at the cannons – or not (she is sailing). */
  setMoored(on: boolean): void {
    this.moored = on;
    for (const r of this.lines) r.mesh.visible = on;
    if (on) {
      const ship = this.riff.ship;
      ship.visible = true;
      ship.position.set(MOORING.x, SHIP_FLOAT, MOORING.z);
      ship.rotation.set(0, MOORING.yaw, 0, 'YXZ');
      this.riff.shipBob = true;
    }
    this.setChained(on && this.chained);
  }

  /** Penny's chain from the bow to the bollard, with a padlock. */
  setChained(on: boolean): void {
    this.chained = on;
    this.chain.mesh.visible = on && this.moored;
    this.padlock.visible = on && this.moored;
  }

  /** World position of plank board n's centre (on its surface). */
  plankPoint(n: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(plankX(n), PLANK.y, PLANK.z);
  }

  update(dt: number, t: number): void {
    this.minusbart.update(dt, t);
    this.ip.update(dt, t);
    this.penny.update(dt, t);
    this.espadon.update(dt, t);
    const md = this.minusDrei;
    md.position.y = SHIP_FLOAT + waveHeight(md.position.x, md.position.z, t) * 0.5;
    md.rotation.z = Math.sin(t * 0.6 + 2) * 0.018;
    md.rotation.x = Math.sin(t * 0.5) * 0.01;
    if (!this.moored) return;
    const riff = this.riff;
    LINES.forEach((l, i) => {
      riff.shipPoint(l.hull.x, l.hull.y, l.hull.z, this.tmpA);
      this.tmpB.set(l.quay.x, PAVE_Y + BOLLARD_TIE, l.quay.z);
      this.lines[i].set(this.tmpA, this.tmpB, l.sag);
    });
    if (this.chain.mesh.visible) {
      riff.shipPoint(CHAIN_HULL.x, CHAIN_HULL.y, CHAIN_HULL.z, this.tmpA);
      const cb = HAFEN_SPOTS.bollard;
      this.tmpB.set(cb.x, PAVE_Y + 0.3, cb.z);
      this.chain.set(this.tmpA, this.tmpB, 0.55);
    }
    riff.shipPoint(SHIP_GUNNER.x, SHIP_GUNNER.y, SHIP_GUNNER.z, riff.egon.root.position);
    riff.egon.homeYaw = riff.ship.rotation.y + Math.PI / 2;
  }
}

/** A heavy padlock (hangs on the chain at the bollard). */
function makePadlock(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'padlock';
  const brass = mat('#b8862f', { metalness: 0.6, roughness: 0.35 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.09), brass);
  g.add(body);
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 6, 12, Math.PI), mat('#8d9096', { metalness: 0.7, roughness: 0.3 }));
  shackle.position.y = 0.1;
  g.add(shackle);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.025, 8), mat('#2a1d12'));
  hole.position.set(0, -0.02, 0.047);
  g.add(hole);
  // a loop of chain round the bollard
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.035, 5, 14), mat('#3a3633', { metalness: 0.6, roughness: 0.45 }));
  loop.rotation.x = Math.PI / 2;
  loop.position.set(0, 0.1, -0.24);
  g.add(loop);
  return g;
}
