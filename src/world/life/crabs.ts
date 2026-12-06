import * as THREE from 'three';
import { Batch } from '../batch';
import { rand01 } from '../noise';
import { terrainHeight } from '../terrain';
import type { IslandId } from '../../state';
import { Herd, animMaterial, rnd } from './kit';
import { islandCentre } from './perches';
import type { LifeContext } from './life';

const RED = '#e2522f';

/** Legs (tags 10–17) lift in turn as the gait phase (aAnim) runs on. */
const CRAB_VS = /* glsl */ `
if (aTag > 9.5) {
  float reach = clamp((abs(transformed.x) - 0.2) / 0.16, 0.0, 1.0);
  float ph = aAnim + (aTag - 10.0) * 1.7;
  transformed.y += max(0.0, sin(ph)) * 0.06 * reach;
  transformed.x += cos(ph) * 0.03 * reach;
}
`;

/** Everything but the shell (tags 40+) walks with the gait phase (aAnim ≥ 0) or pulls back into the shell (aAnim < 0). */
const HERMIT_VS = /* glsl */ `
if (aTag > 39.5) {
  if (aAnim < 0.0) {
    transformed = mix(transformed, vec3(0.0, 0.12, 0.03), clamp(-aAnim, 0.0, 1.0));
  } else {
    float reach = clamp((transformed.z - 0.06) / 0.12, 0.0, 1.0);
    float ph = aAnim + (aTag - 40.0) * 2.1;
    transformed.y += max(0.0, sin(ph)) * 0.04 * reach;
    transformed.z += cos(ph) * 0.03 * reach;
  }
}
`;

const ball = new THREE.IcosahedronGeometry(1, 1);
const bead = new THREE.IcosahedronGeometry(1, 0);

/** A red beach crab like the one on Zero Island (moves along its x axis). */
function crabGeometry(): THREE.BufferGeometry {
  const b = new Batch();
  b.add(ball, RED, 0, 0.16, 0, { sx: 0.24, sy: 0.11, sz: 0.2 });
  for (const s of [-1, 1]) {
    b.box(0.03, 0.12, 0.03, RED, s * 0.07, 0.27, 0.1);
    b.add(bead, '#ffffff', s * 0.07, 0.35, 0.1, { sx: 0.04, sy: 0.04, sz: 0.04 });
    b.add(bead, '#111111', s * 0.07, 0.355, 0.133, { sx: 0.02, sy: 0.02, sz: 0.02 });
    b.add(bead, RED, s * 0.25, 0.17, 0.2, { sx: 0.08, sy: 0.056, sz: 0.096 });
  }
  for (let i = 0; i < 8; i++) {
    const s = i < 4 ? -1 : 1;
    b.tag = 10 + i;
    b.box(0.2, 0.03, 0.03, RED, s * 0.276, 0.065, -0.12 + (i % 4) * 0.075, 0, 0, -0.7 * s);
  }
  return b.geometry();
}

/** A hermit crab in a spiral shell (walks forwards, +z); its soft parts are tagged 40+. */
function hermitGeometry(): THREE.BufferGeometry {
  const b = new Batch();
  const shell = '#d8b07c';
  b.add(new THREE.ConeGeometry(0.16, 0.34, 7), shell, 0, 0.17, -0.06, { rx: -1.1 });
  b.add(new THREE.ConeGeometry(0.1, 0.17, 6), '#b98a5c', 0.03, 0.27, 0.0, { rx: -0.5, rz: 0.6 });
  b.add(bead, '#3a2a22', 0, 0.12, 0.08, { sx: 0.09, sy: 0.08, sz: 0.03 });
  const soft = '#d9652f';
  for (let i = 0; i < 6; i++) {
    const s = i < 3 ? -1 : 1;
    b.tag = 40 + i;
    b.box(0.022, 0.022, 0.15, soft, s * (0.07 + (i % 3) * 0.02), 0.05, 0.12 - (i % 3) * 0.03, s * 0.7, 0.45);
  }
  b.tag = 46;
  b.add(bead, soft, -0.05, 0.11, 0.17, { sx: 0.05, sy: 0.04, sz: 0.06 });
  b.add(bead, soft, 0.06, 0.1, 0.16, { sx: 0.035, sy: 0.03, sz: 0.045 });
  b.tag = 47;
  for (const s of [-1, 1]) {
    b.box(0.016, 0.09, 0.016, soft, s * 0.025, 0.19, 0.13);
    b.add(bead, '#111111', s * 0.025, 0.24, 0.13, { sx: 0.018, sy: 0.018, sz: 0.018 });
  }
  return b.geometry();
}

interface Crab {
  hermit: boolean;
  island: IslandId;
  home: { x: number; z: number };
  x: number;
  z: number;
  yaw: number;
  tx: number;
  tz: number;
  speed: number;
  wait: number;
  gait: number;
  /** Hermit crab: 0 out … 1 inside its shell. */
  hide: number;
  hiding: boolean;
  /** Seconds Poly has kept away (the hermit crab comes out again after a while). */
  safe: number;
  scale: number;
}

const COUNTS: [IslandId, number, number][] = [
  ['null', 4, 2],
  ['riff', 2, 4],
  ['hafen', 2, 2],
];

/** Crabs scuttling sideways over the beaches and hermit crabs (Egon's cousins) that hide when Poly comes close. */
export class Crabs {
  readonly group = new THREE.Group();
  readonly crabs: Crab[] = [];
  private readonly red: Herd;
  private readonly hermits: Herd;

  constructor(private readonly ctx: LifeContext) {
    this.group.name = 'crabs';
    this.red = new Herd(crabGeometry(), animMaterial('crab', CRAB_VS), 12, 'crabs');
    this.hermits = new Herd(hermitGeometry(), animMaterial('hermit', HERMIT_VS), 12, 'hermit-crabs');
    this.group.add(this.red.mesh, this.hermits.mesh);
    let seed = 0;
    for (const [island, reds, hermits] of COUNTS) {
      const c = islandCentre(island);
      const homes: { x: number; z: number }[] = [];
      for (let i = 0; i < 4000 && homes.length < reds + hermits; i++) {
        const x = c.x + (rand01(9000 + seed * 2) - 0.5) * 170;
        const z = c.z + (rand01(9001 + seed * 2) - 0.5) * 170;
        seed++;
        if (this.beach(island, x, z) && homes.every((h) => Math.hypot(h.x - x, h.z - z) > 9)) homes.push({ x, z });
      }
      homes.forEach((h, i) => {
        const hermit = i >= reds;
        this.crabs.push({
          hermit,
          island,
          home: h,
          x: h.x,
          z: h.z,
          yaw: rnd(0, 6.3),
          tx: h.x,
          tz: h.z,
          speed: 0,
          wait: rnd(0, 3),
          gait: 0,
          hide: 0,
          hiding: false,
          safe: 0,
          scale: hermit ? rnd(1.25, 1.5) : rnd(1.0, 1.25),
        });
      });
    }
  }

  /** Dry sand by the water (where the waves don't reach), walkable and not on or under planks, stones or paving. */
  beach(island: IslandId, x: number, z: number): boolean {
    const h = terrainHeight(x, z);
    if (h < 0.3 || h > 1.0) return false;
    const w = this.ctx.world;
    if (!w.navOf(island).isWalkable(x, z)) return false;
    // the harbour's paving lies flush with the ground, so the height alone doesn't tell
    if (w.isWood(x, z) || w.hafen.pavedAt(x, z) !== null) return false;
    return w.groundHeight(x, z) < h + 0.05;
  }

  update(dt: number, _t: number): void {
    const { cam, poly } = this.ctx;
    this.red.begin();
    this.hermits.begin();
    for (const c of this.crabs) {
      if ((c.x - cam.x) ** 2 + (c.z - cam.z) ** 2 > 70 * 70) continue;
      const pd = poly ? Math.hypot(poly.x - c.x, poly.z - c.z) : 99;
      if (c.hermit) this.hermitStep(c, dt, pd);
      else this.crabStep(c, dt, pd);
      const y = terrainHeight(c.x, c.z);
      if (c.hermit) this.hermits.push(c.x, y, c.z, c.yaw, 0, 0, c.scale, c.hide > 0.001 ? -c.hide : c.gait);
      else this.red.push(c.x, y, c.z, c.yaw, 0, 0, c.scale, c.gait);
    }
    this.red.end();
    this.hermits.end();
  }

  /** A new spot to walk to: near home (or away from Poly, fleeing), reachable in a straight line over sand. */
  private retarget(c: Crab, away: THREE.Vector2Like | null): boolean {
    for (let i = 0; i < 8; i++) {
      let x: number;
      let z: number;
      if (away) {
        const a = Math.atan2(c.x - away.x, c.z - away.y) + (i % 2 ? 1 : -1) * Math.floor((i + 1) / 2) * 0.45;
        x = c.x + Math.sin(a) * 2.5;
        z = c.z + Math.cos(a) * 2.5;
      } else {
        const a = rnd(0, Math.PI * 2);
        const r = rnd(0.8, 3.5);
        x = c.home.x + Math.sin(a) * r;
        z = c.home.z + Math.cos(a) * r;
      }
      if (this.beach(c.island, x, z) && this.beach(c.island, (x + c.x) / 2, (z + c.z) / 2)) {
        c.tx = x;
        c.tz = z;
        return true;
      }
    }
    return false;
  }

  /** Walks (towards tx, tz) at `speed`; returns true on arrival. */
  private walk(c: Crab, dt: number, sideways: boolean): boolean {
    const dx = c.tx - c.x;
    const dz = c.tz - c.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return true;
    const step = Math.min(d, c.speed * dt);
    const nx = c.x + (dx / d) * step;
    const nz = c.z + (dz / d) * step;
    if (!this.beach(c.island, nx, nz)) return true;
    c.x = nx;
    c.z = nz;
    const heading = Math.atan2(dx, dz);
    // sideways walkers go either way, whichever needs less turning
    let want = heading;
    if (sideways) {
      const a = heading - Math.PI / 2;
      const b = heading + Math.PI / 2;
      want = Math.abs(wrap(a - c.yaw)) < Math.abs(wrap(b - c.yaw)) ? a : b;
    }
    c.yaw += wrap(want - c.yaw) * Math.min(1, dt * 8);
    c.gait = (c.gait + dt * c.speed * (sideways ? 20 : 30)) % (Math.PI * 2);
    return false;
  }

  private crabStep(c: Crab, dt: number, polyDist: number): void {
    const poly = this.ctx.poly;
    if (poly && polyDist < 2.2 && c.speed < 1.9) {
      if (this.retarget(c, { x: poly.x, y: poly.z })) {
        c.speed = 2;
        c.wait = 0;
      }
    }
    if (c.wait > 0) {
      c.wait -= dt;
      if (c.wait <= 0 && !this.retarget(c, null)) c.wait = 1;
      c.speed = rnd(0.6, 0.9);
      return;
    }
    if (this.walk(c, dt, true)) {
      c.wait = rnd(1, 5);
      c.speed = 0;
    }
  }

  private hermitStep(c: Crab, dt: number, polyDist: number): void {
    if (polyDist < 2.5) {
      c.hiding = true;
      c.safe = 0;
    } else if (c.hiding) {
      c.safe = polyDist > 3.5 ? c.safe + dt : 0;
      if (c.safe > 2) c.hiding = false;
    }
    c.hide = c.hiding ? Math.min(1, c.hide + dt * 4) : Math.max(0, c.hide - dt / 0.6);
    if (c.hide > 0) return;
    if (c.wait > 0) {
      c.wait -= dt;
      if (c.wait <= 0 && !this.retarget(c, null)) c.wait = 1;
      c.speed = 0.25;
      return;
    }
    if (this.walk(c, dt, false)) c.wait = rnd(2, 6);
  }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
