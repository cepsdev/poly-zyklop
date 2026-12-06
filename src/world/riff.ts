import * as THREE from 'three';
import type { NavGrid } from '../engine/nav';
import { cloneModel, model } from '../engine/assets';
import { textTexture } from '../engine/textures';
import { mat } from '../characters/parts';
import { onLangChange, tr } from '../i18n';
import { loc, type Loc } from '../loc';
import { noise2 } from './noise';
import { waveHeight } from './ocean';
import type { Occluders } from './palms';
import { makeSign, shadow } from './props';
import { Egon } from '../characters/egon';
import { Oktavia } from '../characters/oktavia';
import { CRANE, DOCK, RIFF_SPOTS, dockDeckAt, riffDecor, riffNav } from './riffLayout';
import { riffLocal, terrainHeight } from './terrain';

/** Kenney's small pirate ship, scaled to Poly's size (bow = model +z, main deck at model height 2.1). */
export const SHIP_SCALE = 1.4;
export const SHIP_DECK = 2.1;
/** World y of the ship when floating (the hull sits a little deeper than Kenney's waterline). */
export const SHIP_FLOAT = -0.35;
export const SHIP_SUNK = -16;

/**
 * Lets a ship (hull along its group's z, `half` = distance of the end centres from the middle) fade while the turned
 * camera looks at Poly across her – not while he stands on her deck.
 */
export function shipOccluder(occluders: Occluders, ship: THREE.Object3D, half: number): void {
  const pts = [-half, -half / 3, half / 3, half].map((z) => ({ x: 0, z }));
  occluders.add(ship, pts[0].x, pts[0].z, SHIP_FLOAT + 14.2, { at: ship, points: pts.slice(1), radius: 2.2, orbitOnly: true, deck: true, fadeTo: 0.12, when: () => ship.visible });
}
/** Deck spots in hull space: Poly at the helm on the quarterdeck, Egon between the two cannons (seen from the port side). */
export const SHIP_HELM = new THREE.Vector3(0, 3.5, -3.2);
export const SHIP_GUNNER = new THREE.Vector3(0.5, 2.1, 0.1);

/** Height of the diving bell (world units) and how deep it sits when floating empty. */
export const BELL_H = 2.4;
export const BELL_FLOAT = -0.8;
/** Out of the raised ship's way: the boom swung north, the bell standing in the shallows. */
const BOOM_PARK = -1.98;
const BELL_PARK_Y = -0.45;

const ROCK = '#9d9586';

/** Lumpy low-poly rock; vertices beyond `faceX` (local x) are pressed into a rough, steep face. */
export function boulder(sx: number, sy: number, sz: number, seed: number, color = ROCK, faceX?: number): THREE.Mesh {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = 1 + 0.16 * noise2(x * 2.3 + seed, z * 2.3 + y * 1.9 - seed) + 0.06 * noise2(y * 5 + seed, x * 5 - z * 3);
    let X = x * k * sx;
    const Y = y * k * sy;
    const Z = z * k * sz;
    if (faceX !== undefined) {
      const f = faceX + 0.1 * sy * noise2((Y * 2) / sy + seed, (Z * 2) / sy - seed);
      if (X > f) X = f + (X - f) * 0.15;
    }
    pos.setXYZ(i, X, Y, Z);
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat(color, { flatShading: true, roughness: 1 }));
}

/** Trunnion of Kenney's cannon (model space): the barrel turns about the model x axis through this point. */
const TRUNNION = new THREE.Vector3(0, 0.65, -0.066);
/** Distance from the trunnion to the muzzle face along the barrel (model units). */
const BARREL_LEN = 1.057;

function texels(tex: THREE.Texture | null | undefined): ImageData | null {
  const img = tex?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!img?.width) return null;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** The triangles of a non-indexed geometry for which `keep` is true. */
function pickTris(g: THREE.BufferGeometry, keep: boolean[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const vals: number[] = [];
    keep.forEach((k, t) => {
      if (k) for (let i = t * 3; i < t * 3 + 3; i++) for (let c = 0; c < a.itemSize; c++) vals.push(a.getComponent(i, c));
    });
    out.setAttribute(name, new THREE.Float32BufferAttribute(vals, a.itemSize));
  }
  return out;
}

const barrelGeos = new Map<THREE.BufferGeometry, { iron: THREE.BufferGeometry; wood: THREE.BufferGeometry }>();

/** Splits the iron barrel (grey texels of the colour map) from the wooden carriage. */
function splitCannonGeo(geo: THREE.BufferGeometry, map: THREE.Texture | null): { iron: THREE.BufferGeometry; wood: THREE.BufferGeometry } {
  let parts = barrelGeos.get(geo);
  if (parts) return parts;
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const px = texels(map);
  const iron: boolean[] = [];
  for (let t = 0; t < pos.count / 3; t++) {
    let u = 0;
    let v = 0;
    let y = 0;
    for (let i = t * 3; i < t * 3 + 3; i++) {
      u += uv.getX(i) / 3;
      v += uv.getY(i) / 3;
      y += pos.getY(i) / 3;
    }
    if (!px || !map) {
      iron.push(y > 0.3);
      continue;
    }
    const col = Math.min(px.width - 1, Math.floor((((u % 1) + 1) % 1) * px.width));
    const row = Math.min(px.height - 1, Math.floor((((map.flipY ? 1 - v : v) % 1) + 1) % 1 * px.height));
    const o = (row * px.width + col) * 4;
    const [r, gr, b] = [px.data[o], px.data[o + 1], px.data[o + 2]];
    iron.push(Math.max(r, gr, b) - Math.min(r, gr, b) < 40);
  }
  parts = { iron: pickTris(g, iron), wood: pickTris(g, iron.map((k) => !k)) };
  barrelGeos.set(geo, parts);
  return parts;
}

/** Gives a cloned Kenney cannon a barrel that can be raised; returns the pivot (rotation.x < 0 raises the muzzle). */
function raisableBarrel(cannon: THREE.Group): THREE.Group {
  let body: THREE.Mesh | null = null;
  cannon.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && (!body || m.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = m;
  });
  const pivot = new THREE.Group();
  pivot.name = 'barrel';
  pivot.position.copy(TRUNNION);
  cannon.add(pivot);
  if (!body) return pivot;
  const src = body as THREE.Mesh;
  const material = src.material as THREE.MeshStandardMaterial;
  const { iron, wood } = splitCannonGeo(src.geometry, material.map);
  src.geometry = wood;
  const barrel = new THREE.Mesh(iron, material);
  barrel.position.copy(src.position).sub(TRUNNION);
  barrel.castShadow = barrel.receiveShadow = true;
  pivot.add(barrel);
  return pivot;
}

/** Round-topped arch outline, `r` wide on each side, straight up to `h`, from `y0`. */
function archShape(r: number, h: number, y0 = 0, dx = 0): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(dx - r, y0);
  s.lineTo(dx + r, y0);
  s.lineTo(dx + r, h);
  s.absarc(dx, h, r, 0, Math.PI, false);
  s.lineTo(dx - r, y0);
  return s;
}

/** Egon's brass diving bell (open at the bottom, portholes all around). */
function makeBell(): THREE.Group {
  const g = new THREE.Group();
  const s = BELL_H / 1.9;
  const brass = mat('#c99a3c', { metalness: 0.3, roughness: 0.42, flatShading: true, side: THREE.DoubleSide });
  const dark = mat('#8a6424', { metalness: 0.3, roughness: 0.5 });
  const profile = [
    [1.0, 0],
    [1.04, 0.06],
    [0.97, 0.14],
    [0.92, 0.5],
    [0.83, 1.0],
    [0.7, 1.42],
    [0.5, 1.72],
    [0.27, 1.86],
    [0.001, 1.9],
  ].map(([r, y]) => new THREE.Vector2(r * s, y * s));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 18), brass));
  for (const [r, y, tube] of [
    [1.0, 0.07, 0.05],
    [0.87, 0.78, 0.035],
  ]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(r * s, tube * s, 6, 24), dark);
    band.rotation.x = Math.PI / 2;
    band.position.y = y * s;
    g.add(band);
  }
  const glass = mat('#24434d', { roughness: 0.15, metalness: 0.2, emissive: '#0c2a33', emissiveIntensity: 0.4 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const p = new THREE.Group();
    p.position.set(Math.sin(a) * 0.89 * s, 0.98 * s, Math.cos(a) * 0.89 * s);
    p.rotation.set(0, a, 0);
    const win = new THREE.Mesh(new THREE.CircleGeometry(0.19 * s, 14), glass);
    win.position.z = 0.02;
    win.rotation.x = -0.22;
    p.add(win);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2 * s, 0.035 * s, 6, 16), dark);
    rim.position.z = 0.025;
    rim.rotation.x = -0.22;
    p.add(rim);
    g.add(p);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16 * s, 0.045 * s, 6, 14), dark);
  ring.position.y = 1.98 * s;
  g.add(ring);
  return shadow(g);
}

/** Coral head in the lagoon, just breaking the surface: a rock with branching coral and round brain corals. */
function makeCoral(): THREE.Group {
  const g = new THREE.Group();
  g.add(boulder(1.4, 0.9, 1.2, 3.3, '#b9a98a'));
  const colors = ['#ff7f6e', '#ffb347', '#e8609e', '#ff9a5c', '#c86bd6'];
  const branch = (parent: THREE.Object3D, len: number, r: number, m: THREE.Material, depth: number) => {
    const geo = new THREE.CylinderGeometry(r * 0.7, r, len, 5);
    geo.translate(0, len / 2, 0);
    const b = new THREE.Mesh(geo, m);
    parent.add(b);
    if (depth > 0)
      for (const s of [-1, 1]) {
        const sub = branch(b, len * 0.6, r * 0.75, m, depth - 1);
        sub.position.y = len * (s < 0 ? 0.55 : 0.8);
        sub.rotation.set(0.15 * s, s * 1.3, 0.7 * s);
      }
    else {
      const tip = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 1.05, 0), m);
      tip.position.y = len;
      b.add(tip);
    }
    return b;
  };
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const r = 0.2 + (i % 3) * 0.32;
    const m = mat(colors[i % colors.length], { flatShading: true });
    const b = branch(g, 0.55 + ((i * 37) % 5) * 0.07, 0.085, m, 1);
    b.position.set(Math.cos(a) * r, 0.62 - r * 0.25, Math.sin(a) * r);
    b.rotation.set(Math.sin(a) * 0.45, a, Math.cos(a) * 0.45);
  }
  for (const [x, z, s, c] of [
    [0.75, -0.45, 0.32, '#d98fb0'],
    [-0.7, 0.5, 0.26, '#e5c35b'],
    [-0.35, -0.75, 0.22, '#a3d977'],
  ] as const) {
    const brain = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat(c, { flatShading: true }));
    brain.scale.set(s, s * 0.7, s);
    brain.position.set(x, 0.8, z);
    g.add(brain);
  }
  return shadow(g);
}

/**
 * Reef Island (chapter 2): Egon's dock with crane and diving bell, the sunken ship in the Blue Hole,
 * Minusbart's powder room, the rock in the reef gate and Madame Oktavia's magic square.
 */
export class RiffWorld {
  readonly group = new THREE.Group();
  readonly nav: NavGrid;
  /** The ship's container (position, yaw, bobbing); the Kenney hull inside works in model space. */
  readonly ship = new THREE.Group();
  readonly hull: THREE.Group;
  readonly cannons: THREE.Group[] = [];
  /** Barrel pivots of the cannons (see aimCannon). */
  readonly barrels: THREE.Group[] = [];
  readonly bell: THREE.Group;
  readonly boom = new THREE.Group();
  readonly gateRock = new THREE.Group();
  readonly rubble = new THREE.Group();
  readonly powderDoor: THREE.Group;
  readonly powderLeaf = new THREE.Group();
  readonly magic = new THREE.Group();
  readonly magicTiles: THREE.Mesh[] = [];
  readonly coral: THREE.Group;
  readonly egon = new Egon();
  readonly oktavia = new Oktavia();
  /** The floating ship bobs on the waves (off while a script moves it). */
  shipBob = false;
  /** The bell bobs at the surface below the crane (off while a script moves it). */
  bellFloating = true;
  private rope: THREE.Mesh;
  private ropeTop = 0;
  private nameMat = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false });
  private shipName: Loc = loc('Minus Zwei', 'Minus Two');
  private tileMats: THREE.MeshBasicMaterial[] = [];

  constructor(occluders: Occluders) {
    this.group.name = 'riff';
    const obstacles: { x: number; z: number; r: number }[] = [];

    for (const d of riffDecor()) {
      const g = cloneModel(model(d.model), { x: d.x, z: d.z, y: terrainHeight(d.x, d.z) + d.yOff, rotY: d.rotY, scale: d.scale, parent: this.group });
      if (d.palm) occluders.add(g, d.x, d.z, 4.3 * d.scale);
    }

    this.buildDock();
    this.rope = this.buildCrane();
    this.bell = makeBell();
    this.bell.position.set(RIFF_SPOTS.bell.x, BELL_FLOAT, RIFF_SPOTS.bell.z);
    this.group.add(this.bell);

    // Egon's corner at the root of the dock
    const place = (name: string, lx: number, lz: number, rotY: number, scale: number, r: number) => {
      const p = riffLocal(lx, lz);
      cloneModel(model(name), { x: p.x, z: p.z, y: terrainHeight(p.x, p.z) - 0.05, rotY, scale, parent: this.group });
      if (r) obstacles.push({ ...p, r });
    };
    place('barrel', 14.6, -2.4, 0.4, 0.8, 0.6);
    place('barrel', 15.5, -2.9, 1.3, 0.8, 0.6);
    place('crate', 16.6, -2.3, 0.3, 0.9, 0.7);
    const sp = riffLocal(16.7, 1.5);
    const sign = makeSign(loc('Tauchstation', 'Diving Station'), 2.2);
    sign.position.set(sp.x, terrainHeight(sp.x, sp.z), sp.z);
    // readable for Poly coming up from the beach where he wades ashore
    sign.rotation.y = -0.65;
    this.group.add(sign);
    obstacles.push({ ...sp, r: 0.3 });
    obstacles.push({ ...RIFF_SPOTS.egon, r: 1.0 });

    this.coral = makeCoral();
    this.coral.position.set(RIFF_SPOTS.coral.x, -0.85, RIFF_SPOTS.coral.z);
    this.group.add(this.coral);

    this.hull = this.buildShip();
    shipOccluder(occluders, this.ship, 4.5);
    this.buildGate();
    this.powderDoor = this.buildPowderRoom(obstacles);
    // the rock in the gate (until it is blasted) and the powder room's rock, should the turned camera look across them
    const gc = RIFF_SPOTS.gateRock;
    const gatePts = [-3.6, 0, 3.6].map((dz) => ({ x: gc.x - 0.4, z: gc.z + dz }));
    occluders.add(this.gateRock, gatePts[0].x, gatePts[0].z, 12.5, { points: gatePts.slice(1), radius: 2.9, orbitOnly: true, when: () => this.gateRock.visible });
    const pd = RIFF_SPOTS.powderDoor;
    const powderPts = [-2, 0, 2].map((dx) => ({ x: pd.x + dx, z: pd.z - 2.9 }));
    occluders.add(this.powderDoor, powderPts[0].x, powderPts[0].z, 6.4, { points: powderPts.slice(1), radius: 2.2, orbitOnly: true });
    this.buildMagicSquare(obstacles);
    shadow(this.group);

    // the characters bring their own shadow settings
    const e = RIFF_SPOTS.egon;
    this.egon.root.position.set(e.x, terrainHeight(e.x, e.z), e.z);
    this.egon.homeYaw = this.egon.root.rotation.y = -1.1;
    this.group.add(this.egon.root);
    // she sits on the centre tile, facing east like the numbers; she only turns up once the reef gate is open
    const o = RIFF_SPOTS.oktavia;
    this.oktavia.root.position.set(o.x, this.magic.position.y + 0.5, o.z);
    this.oktavia.root.rotation.y = Math.PI / 2;
    this.oktavia.root.visible = false;
    this.group.add(this.oktavia.root);
    this.nav = riffNav(obstacles);
  }

  private buildDock(): void {
    const d = DOCK;
    const g = new THREE.Group();
    g.name = 'egon-dock';
    const post = new THREE.CylinderGeometry(0.11, 0.13, 3.6, 7);
    const postMat = mat('#6b4426', { flatShading: true });
    const addPost = (x: number, z: number) => {
      const p = new THREE.Mesh(post, postMat);
      p.position.set(x, d.deckY - 1.7, z);
      g.add(p);
    };
    const plank = (x0: number, x1: number, w: number, i: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 0.05, 0.12, w), mat(i % 2 ? '#b07a45' : '#a87141', { flatShading: true }));
      m.position.set((x0 + x1) / 2, d.deckY - 0.06, d.z + Math.sin(i * 2.7) * 0.02);
      m.rotation.y = Math.sin(i * 1.9) * 0.012;
      g.add(m);
    };
    const stem = d.root - d.head;
    const n = Math.round(stem / 0.5);
    for (let i = 0; i < n; i++) plank(d.head + (i * stem) / n, d.head + ((i + 1) * stem) / n, d.w, i);
    const head = d.head - d.end;
    const m = Math.round(head / 0.5);
    for (let i = 0; i < m; i++) plank(d.end + (i * head) / m, d.end + ((i + 1) * head) / m, d.headW, i + 1);
    for (let x = d.root - 1.2; x > d.head; x -= 2.2) {
      addPost(x, d.z - d.w / 2 - 0.05);
      addPost(x, d.z + d.w / 2 + 0.05);
    }
    for (const x of [d.end + 0.1, d.head - 0.1]) for (const s of [-1, 1]) addPost(x, d.z + s * (d.headW / 2 + 0.05));
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 8), postMat);
    bollard.position.set(d.end + 0.35, d.deckY + 0.25, d.z + d.headW / 2 - 0.35);
    g.add(bollard);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.08, 6, 16), mat('#d8c08a'));
    coil.rotation.x = Math.PI / 2;
    coil.position.set(d.head - 0.5, d.deckY + 0.08, d.z + d.headW / 2 - 0.45);
    g.add(coil);
    this.group.add(g);
  }

  /** Crane with a swivelling boom; returns the rope that carries the bell. */
  private buildCrane(): THREE.Mesh {
    const wood = mat('#7a5230', { flatShading: true });
    const g = new THREE.Group();
    g.name = 'crane';
    g.position.set(CRANE.x, DOCK.deckY, CRANE.z);
    g.userData.perches = [[0, CRANE.height, 0]];
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, CRANE.height, 8), wood);
    post.position.y = CRANE.height / 2;
    g.add(post);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.6, 10), mat('#8a6a44'));
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0.32, 1.0, 0);
    g.add(drum);
    const crank = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), mat('#3b3b3b'));
    crank.position.set(0.32, 1.12, 0.36);
    g.add(crank);

    const b = this.boom;
    b.position.y = CRANE.height - 0.3;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(CRANE.boom + 0.4, 0.2, 0.2), wood);
    beam.position.x = -CRANE.boom / 2 + 0.2;
    b.add(beam);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(1.4, 1.3), 0.13, 0.13), wood);
    brace.position.set(-0.7, -0.65, 0);
    brace.rotation.z = -Math.atan2(1.3, 1.4);
    b.add(brace);
    const pulley = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 10), mat('#3b3b3b'));
    pulley.rotation.x = Math.PI / 2;
    pulley.position.set(-CRANE.boom, -0.18, 0);
    b.add(pulley);
    const ropeGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 5);
    ropeGeo.translate(0, -0.5, 0);
    const rope = new THREE.Mesh(ropeGeo, mat('#d8c08a'));
    rope.position.set(-CRANE.boom, -0.3, 0);
    b.add(rope);
    g.add(b);
    this.ropeTop = DOCK.deckY + CRANE.height - 0.6;
    this.aimBoom(RIFF_SPOTS.bell.x, RIFF_SPOTS.bell.z);
    this.group.add(g);
    return rope;
  }

  /** Swivel the crane's boom towards (x, z). */
  aimBoom(x: number, z: number): void {
    this.boom.rotation.y = Math.atan2(z - CRANE.z, -(x - CRANE.x));
  }

  /** Swing the boom round and set the bell down in the shallows north of the dock, out of the raised ship's way. */
  parkBell(): void {
    this.boom.rotation.y = BOOM_PARK;
    const tip = this.boomTip();
    this.bellFloating = false;
    this.bell.position.set(tip.x, BELL_PARK_Y, tip.z);
    this.bell.rotation.set(0, 0, 0);
  }

  /** World position of the boom tip (where the rope comes down). */
  boomTip(out = new THREE.Vector3()): THREE.Vector3 {
    const a = this.boom.rotation.y;
    return out.set(CRANE.x - Math.cos(a) * CRANE.boom, this.ropeTop, CRANE.z + Math.sin(a) * CRANE.boom);
  }

  private buildShip(): THREE.Group {
    const s = RIFF_SPOTS.ship;
    this.ship.name = 'ship';
    this.ship.position.set(s.x, SHIP_SUNK, s.z);
    this.ship.rotation.y = Math.PI;
    const hull = cloneModel(model('ship-pirate-small'), { x: 0, z: 0, scale: SHIP_SCALE, parent: this.ship });
    // the port side faces west; [0] stands towards the stern, [1] towards the bow
    for (const z of [-0.95, 1.15]) {
      const c = cloneModel(model('cannon'), { x: 1.2, z, y: SHIP_DECK, rotY: Math.PI / 2, parent: hull });
      this.cannons.push(c);
      this.barrels.push(raisableBarrel(c));
    }
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.42), this.nameMat);
    // redrawn with a new texture on renaming, so the fading must not work on a copy
    this.nameMat.userData.fadeInPlace = true;
    board.position.set(0, 2.75, -4.27);
    board.rotation.y = Math.PI;
    hull.add(board);
    this.drawName();
    onLangChange(() => this.drawName());
    this.ship.visible = false;
    this.group.add(this.ship);
    return hull;
  }

  private drawName(): void {
    this.nameMat.map?.dispose();
    this.nameMat.map = textTexture(tr(this.shipName), { width: 512, height: 96, font: 'bold 70px "Pirata One", serif', color: '#f3e2b4', bg: '#3d2714' });
    this.nameMat.needsUpdate = true;
  }

  setShipName(name: Loc): void {
    this.shipName = name;
    this.drawName();
  }

  /** Sunk in the Blue Hole (hidden) or floating at its mooring. */
  setShipAfloat(on: boolean): void {
    const s = RIFF_SPOTS.ship;
    this.ship.visible = on;
    this.shipBob = on;
    this.ship.position.set(s.x, on ? SHIP_FLOAT : SHIP_SUNK, s.z);
    this.ship.rotation.set(0, Math.PI, 0);
  }

  /** Raises the barrel of cannon i to `elevation` (radians above the horizontal). */
  aimCannon(i: number, elevation: number): void {
    this.barrels[i].rotation.x = -elevation;
  }

  /** World position of cannon i's trunnion (where the barrel turns) and of its muzzle. */
  cannonPoints(i: number): { pivot: THREE.Vector3; muzzle: THREE.Vector3 } {
    const b = this.barrels[i];
    b.updateWorldMatrix(true, false);
    return { pivot: b.localToWorld(new THREE.Vector3()), muzzle: b.localToWorld(new THREE.Vector3(0, 0, BARREL_LEN)) };
  }

  /** World position of a point given in hull (model) space, e.g. on the deck. */
  shipPoint(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    this.hull.updateWorldMatrix(true, false);
    return this.hull.localToWorld(out.set(x, y, z));
  }

  private buildGate(): void {
    const c = RIFF_SPOTS.gateRock;
    const rock = boulder(3.7, 8.2, 6.3, 7.1, ROCK, 2.9);
    rock.position.set(c.x, 2.4, c.z);
    this.gateRock.add(rock);
    const cap = boulder(2.2, 1.4, 2.6, 2.2, '#a69e90');
    cap.position.set(c.x - 0.8, 10.2, c.z + 0.6);
    this.gateRock.add(cap);
    this.gateRock.name = 'gate-rock';
    this.group.add(this.gateRock);
    // stones on the banks either side of the gate stay
    for (const [dx, dz, s, seed] of [
      [-2.6, -6.2, 1.1, 21],
      [-0.6, 6.1, 1.6, 23],
      [2.6, 6.6, 0.9, 25],
    ]) {
      const b = boulder(s, s * 0.75, s * 1.1, seed);
      b.position.set(c.x + dx, -0.2, c.z + dz);
      this.group.add(b);
    }
    // what is left after the blast, out of the ship's way and off Oktavia's platform
    const bits: [number, number, number, number][] = [
      [1.2, -4.9, 0.9, 0.1],
      [-1.6, 5.4, 1.5, 0.1],
      [3.4, 5.2, 1.1, 0],
      [-2.4, -5.0, 1.2, 0.1],
      [3.6, -4.8, 0.8, -0.1],
    ];
    bits.forEach(([dx, dz, r, y], i) => {
      const b = boulder(r, r * 0.8, r * 1.1, 11 + i * 3.7);
      b.position.set(c.x + dx, y - 0.3, c.z + dz);
      this.rubble.add(b);
    });
    this.rubble.visible = false;
    this.group.add(this.rubble);
  }

  /** The rock in the reef gate is blasted away. */
  setGateOpen(open: boolean): void {
    this.gateRock.visible = !open;
    this.rubble.visible = open;
  }

  /** Minusbart's powder room: a heavy door in a rock on the hill, locked with a number wall. */
  private buildPowderRoom(obstacles: { x: number; z: number; r: number }[]): THREE.Group {
    const p = RIFF_SPOTS.powderDoor;
    const g = new THREE.Group();
    g.name = 'powder-room';
    // threshold between the ground in front of the door (1.39) and below it (1.58)
    g.position.set(p.x, 1.42, p.z);
    // the door faces south; the rock's flat face (local +x) is turned towards it
    const rock = boulder(2.7, 3.0, 3.6, 5.3, ROCK, 1.67);
    rock.rotation.y = -Math.PI / 2;
    rock.position.set(0, 1.2, -2.45);
    g.add(rock);
    for (const [x, z, s, seed] of [
      [-3.3, 0.2, 1.2, 31],
      [3.0, -0.1, 0.95, 37],
    ]) {
      const b = boulder(s, s * 0.62, s * 1.15, seed);
      b.position.set(x, -0.05, z);
      g.add(b);
      obstacles.push({ x: p.x + x, z: p.z + z, r: s * 0.9 });
    }
    const stone = mat('#b2a999', { flatShading: true, roughness: 1 });
    const frameShape = archShape(1.45, 2.3, -0.5);
    frameShape.holes.push(archShape(0.95, 2.3, 0));
    // deep enough to reach back into the rough rock face
    const frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth: 1.5, bevelEnabled: false, curveSegments: 10 });
    frameGeo.translate(0, 0, -1.15);
    g.add(new THREE.Mesh(frameGeo, stone));
    const dark = new THREE.Mesh(new THREE.ShapeGeometry(archShape(0.95, 2.3), 10), new THREE.MeshBasicMaterial({ color: '#0d0a08' }));
    dark.position.z = -0.25;
    g.add(dark);

    // the door leaf turns on its left edge
    const leaf = this.powderLeaf;
    leaf.position.set(-0.92, 0, -0.15);
    const wood = mat('#6e4424', { flatShading: true });
    const groove = mat('#43281a');
    const iron = mat('#3a3633', { metalness: 0.4, roughness: 0.55 });
    leaf.add(new THREE.Mesh(new THREE.ExtrudeGeometry(archShape(0.92, 2.3, 0.04, 0.92), { depth: 0.12, bevelEnabled: false, curveSegments: 10 }), wood));
    for (const dx of [-0.55, -0.18, 0.18, 0.55]) {
      const top = 2.3 + Math.sqrt(0.92 ** 2 - dx * dx) - 0.08;
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.03, top - 0.1, 0.02), groove);
      line.position.set(0.92 + dx, 0.1 + (top - 0.1) / 2, 0.125);
      leaf.add(line);
    }
    for (const y of [0.6, 2.05]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.1, 0.04), iron);
      band.position.set(0.92, y, 0.14);
      leaf.add(band);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 14), iron);
    ring.position.set(1.55, 1.3, 0.16);
    leaf.add(ring);
    // the lock: a little wall of bricks on an iron plate
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.56, 0.04), iron);
    plate.position.set(0.92, 1.42, 0.15);
    leaf.add(plate);
    const brick = new THREE.BoxGeometry(0.22, 0.13, 0.05);
    const brickMats = [mat('#d9b77e'), mat('#cfa86c')];
    [3, 2, 1].forEach((n, row) => {
      for (let i = 0; i < n; i++) {
        const b = new THREE.Mesh(brick, brickMats[(row + i) % 2]);
        b.position.set(0.92 + (i - (n - 1) / 2) * 0.24, 1.27 + row * 0.15, 0.19);
        leaf.add(b);
      }
    });
    g.add(leaf);
    this.group.add(g);

    obstacles.push({ x: p.x, z: p.z - 0.5, r: 1 });
    for (const s of [-1, 1]) {
      obstacles.push({ x: p.x + s * 1.9, z: p.z - 0.6, r: 1 });
      obstacles.push({ x: p.x + s * 3, z: p.z - 1.8, r: 1.1 });
    }
    const sp = { x: p.x + 3.4, z: p.z + 2.2 };
    const sign = makeSign(loc('Pulverkammer', 'Powder Room'), 2.4);
    sign.position.set(sp.x, terrainHeight(sp.x, sp.z), sp.z);
    sign.rotation.y = -0.3;
    this.group.add(sign);
    obstacles.push({ ...sp, r: 0.3 });
    return g;
  }

  /** Swing the powder room door: 0 = shut, 1 = wide open (outwards). */
  setPowderDoor(open: number): void {
    this.powderLeaf.rotation.y = -1.55 * open;
  }

  private buildMagicSquare(obstacles: { x: number; z: number; r: number }[]): void {
    const c = RIFF_SPOTS.oktavia;
    const g = this.magic;
    g.name = 'magic-square';
    g.position.set(c.x, terrainHeight(c.x, c.z) - 0.1, c.z);
    // local −z points west (towards the reef gate), so the square reads correctly from the east
    g.rotation.y = Math.PI / 2;
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.45, 3.9), mat('#a39b8c', { flatShading: true }));
    base.position.y = 0.12;
    g.add(base);
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const tile = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.16, 1.08), mat((i + j) % 2 ? '#d9c9a3' : '#cdb88c', { flatShading: true }));
        tile.position.set((i - 1) * 1.18, 0.42, (j - 1) * 1.18);
        g.add(tile);
        this.magicTiles.push(tile);
        const lm = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
        const label = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), lm);
        label.rotation.x = -Math.PI / 2;
        label.position.y = 0.085;
        label.visible = false;
        label.renderOrder = 2;
        tile.add(label);
        this.tileMats.push(lm);
      }
    this.group.add(g);
    obstacles.push({ ...c, r: 2.4 });
  }

  /** Numbers on the 3×3 tiles, row by row as seen from the east (null = blank). */
  setMagicNumbers(nums: readonly (number | null)[]): void {
    nums.forEach((n, i) => {
      const lm = this.tileMats[i];
      const label = this.magicTiles[i].children[0];
      label.visible = n !== null;
      if (n === null) return;
      lm.map?.dispose();
      const color = n < 0 ? '#7d1414' : n > 0 ? '#14306e' : '#1b1b1b';
      lm.map = textTexture(n < 0 ? `\u2212${-n}` : `${n}`, { width: 128, height: 128, font: 'bold 76px Nunito, sans-serif', color });
      lm.needsUpdate = true;
    });
  }

  /** Height of walkable planks (Egon's dock) at a point, if any. */
  deckAt(x: number, z: number): number | null {
    return dockDeckAt(x, z);
  }

  update(dt: number, t: number): void {
    this.egon.update(dt, t);
    if (this.oktavia.root.visible) this.oktavia.update(dt, t);
    if (this.shipBob) {
      const p = this.ship.position;
      p.y = SHIP_FLOAT + waveHeight(p.x, p.z, t) * 0.5;
      this.ship.rotation.z = Math.sin(t * 0.7) * 0.02;
      this.ship.rotation.x = Math.sin(t * 0.55 + 1) * 0.012;
    }
    const b = this.bell.position;
    if (this.bellFloating) {
      b.y = BELL_FLOAT + waveHeight(b.x, b.z, t) * 0.7;
      this.bell.rotation.z = Math.sin(t * 1.2) * 0.03;
    }
    this.rope.scale.y = Math.max(0.05, this.ropeTop - (b.y + BELL_H + 0.05));
    this.rope.visible = this.bell.visible;
  }
}
