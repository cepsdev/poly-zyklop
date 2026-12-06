import * as THREE from 'three';
import { audio } from '../../audio';
import { Batch } from '../batch';
import { Herd, animMaterial, loft, rnd } from './kit';
import { findPerches, islandCentre, perchPos, perchShown, type Home, type Perch } from './perches';
import type { LifeContext, Vessel } from './life';

const SCALE = 1.15;
const WHITE = '#f3f5f6';
const GREY = '#a9b3bf';
const BLACK = '#1d1f22';
const BEAK = '#f0c02c';
const LEGS = '#e2a58b';

/** The sitting gull's head (tag 1) turns about the neck by aAnim. */
const SIT_VS = /* glsl */ `
if (aTag > 0.5) {
  float c = cos(aAnim);
  float s = sin(aAnim);
  float px = transformed.x;
  float pz = transformed.z - 0.12;
  transformed.x = c * px + s * pz;
  transformed.z = 0.12 - s * px + c * pz;
}
`;

/** The flying gull's wings: the inner wing (tag 1) turns about the shoulder by aAnim, the hand (tag 2) bends at the wrist. */
const FLY_VS = /* glsl */ `
if (aTag > 0.5) {
  float a = aAnim;
  float side = transformed.x < 0.0 ? -1.0 : 1.0;
  float ax = abs(transformed.x);
  float y0 = transformed.y - 0.03;
  if (aTag < 1.5) {
    float r = ax - 0.06;
    transformed.x = side * (0.06 + r * cos(a) - y0 * sin(a));
    transformed.y = 0.03 + r * sin(a) + y0 * cos(a);
  } else {
    float b = a * 1.35 - 0.22;
    float r = ax - 0.38;
    transformed.x = side * (0.06 + 0.32 * cos(a) + r * cos(b) - y0 * sin(b));
    transformed.y = 0.03 + 0.32 * sin(a) + r * sin(b) + y0 * cos(b);
  }
}
`;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function beak(b: Batch, y: number, z: number, len: number): void {
  b.add(new THREE.ConeGeometry(0.017, len, 4), BEAK, 0, y, z + len / 2, { rx: Math.PI / 2 });
}

/** Standing on its pink feet (at y 0), wings folded, looking along +z. */
function sittingGeometry(): THREE.BufferGeometry {
  const b = new Batch();
  for (const s of [-1, 1]) {
    b.box(0.018, 0.11, 0.018, LEGS, s * 0.035, 0.055, 0);
    b.box(0.045, 0.012, 0.065, LEGS, s * 0.035, 0.006, 0.02);
  }
  const body = [
    { z: 0.1, y: 0.2, hx: 0.06, hy: 0.075 },
    { z: 0, y: 0.18, hx: 0.075, hy: 0.085 },
    { z: -0.12, y: 0.19, hx: 0.06, hy: 0.06 },
  ];
  loft(b, V(0, 0.22, 0.15), body, V(0, 0.21, -0.27), () => WHITE);
  for (const s of [-1, 1]) {
    b.box(0.024, 0.075, 0.32, GREY, s * 0.068, 0.225, -0.05, 0, -0.1);
    b.box(0.02, 0.045, 0.13, BLACK, s * 0.045, 0.215, -0.27, s * 0.14, -0.12);
  }
  b.tag = 1;
  loft(b, V(0, 0.31, 0.215), [{ z: 0.19, y: 0.31, hx: 0.04, hy: 0.042 }, { z: 0.13, y: 0.305, hx: 0.045, hy: 0.05 }], V(0, 0.27, 0.08), () => WHITE);
  beak(b, 0.3, 0.205, 0.085);
  for (const s of [-1, 1]) b.box(0.012, 0.016, 0.016, '#141414', s * 0.04, 0.322, 0.178);
  return b.geometry();
}

/** In the air: body along +z, wings spread sideways (inner part tag 1, hand with black tips tag 2). */
function flyingGeometry(): THREE.BufferGeometry {
  const b = new Batch();
  const body = [
    { z: 0.2, y: 0.012, hx: 0.032, hy: 0.034 },
    { z: 0.12, hx: 0.04, hy: 0.042 },
    { z: 0, y: -0.005, hx: 0.065, hy: 0.06 },
    { z: -0.14, hx: 0.045, hy: 0.04 },
  ];
  loft(b, V(0, 0.012, 0.235), body, V(0, 0.005, -0.2), () => WHITE);
  beak(b, 0.01, 0.228, 0.07);
  for (const s of [-1, 1]) b.box(0.012, 0.014, 0.014, '#141414', s * 0.031, 0.026, 0.2);
  b.tri(V(0, 0.012, -0.14), V(-0.065, 0.008, -0.28), V(0.065, 0.008, -0.28), WHITE);
  for (const s of [-1, 1]) {
    b.tag = 1;
    b.quad(V(s * 0.06, 0.03, 0.07), V(s * 0.38, 0.03, 0.06), V(s * 0.38, 0.03, -0.09), V(s * 0.06, 0.03, -0.1), GREY);
    b.tag = 2;
    b.quad(V(s * 0.38, 0.03, 0.06), V(s * 0.56, 0.03, 0.01), V(s * 0.56, 0.03, -0.1), V(s * 0.38, 0.03, -0.09), GREY);
    b.tri(V(s * 0.56, 0.03, 0.01), V(s * 0.72, 0.03, -0.14), V(s * 0.56, 0.03, -0.1), BLACK);
    b.tag = 0;
  }
  return b.geometry();
}

type State = 'sit' | 'fly' | 'circle' | 'escort' | 'leave' | 'gone';

class Gull {
  state: State = 'gone';
  perch: Perch | null = null;
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  roll = 0;
  sitYaw = 0;
  head = 0;
  headTo = 0;
  headT = 0;
  /** Seconds until it flies off by itself. */
  restless = rnd(25, 90);
  // a Bézier flight from p0 to p3 (onto `to`, or into a circle)
  readonly p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  u = 0;
  T = 1;
  to: Perch | null = null;
  readonly circle = { x: 0, z: 0, r: 12, y: 15, a: 0, dir: 1, time: 0 };
  wing = 0.1;
  phase = Math.random() * 6.3;
  amp = 0;
  burst = 0;
  nextBurst = rnd(1, 4);
  /** Escort place next to the vessel (side, height, behind) and its wobble. */
  readonly slot = { side: 0, up: 0, back: 0, f1: rnd(0.15, 0.3), f2: rnd(0.2, 0.4), ph: rnd(0, 6.3) };
  stay = 0;
  readonly scale = SCALE * rnd(0.92, 1.08);

  constructor(readonly flock: Flock) {}
}

interface Flock {
  home: Home;
  x: number;
  z: number;
  gulls: Gull[];
  /** Sitting gulls face into the wind. */
  wind: number;
  active: boolean;
  /** Sea flock: the vessel it escorts, and how long it has been without one. */
  vessel: Vessel | null;
  lost: number;
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpC = new THREE.Vector3();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

function bezier(g: Gull, u: number, out: THREE.Vector3): THREE.Vector3 {
  const [a, b, c, d] = g.p;
  const v = 1 - u;
  return out
    .copy(a)
    .multiplyScalar(v * v * v)
    .addScaledVector(b, 3 * v * v * u)
    .addScaledVector(c, 3 * v * u * u)
    .addScaledVector(d, u * u * u);
}

function bezierDir(g: Gull, u: number, out: THREE.Vector3): THREE.Vector3 {
  const [a, b, c, d] = g.p;
  const v = 1 - u;
  out.subVectors(b, a).multiplyScalar(3 * v * v);
  out.addScaledVector(tmpC.subVectors(c, b), 6 * v * u);
  return out.addScaledVector(tmpC.subVectors(d, c), 3 * u * u);
}

/**
 * Gulls on every island: they sit on palm crowns, roofs, lamps, bollards and mastheads facing the wind, fly off when
 * Poly (or the camera, or a parrot) comes close, circle high up and land somewhere else. A few more follow ships and
 * rafts under way, now and then riding on the masthead.
 */
export class Gulls {
  readonly group = new THREE.Group();
  readonly perches: Perch[];
  private readonly flocks: Flock[] = [];
  private readonly sitting: Herd;
  private readonly flying: Herd;
  private cry = 0;

  constructor(private readonly ctx: LifeContext) {
    this.group.name = 'gulls';
    this.sitting = new Herd(sittingGeometry(), animMaterial('gull-sit', SIT_VS, { side: THREE.DoubleSide }), 32, 'gulls-sitting');
    this.flying = new Herd(flyingGeometry(), animMaterial('gull-fly', FLY_VS, { side: THREE.DoubleSide }), 32, 'gulls-flying');
    this.group.add(this.sitting.mesh, this.flying.mesh);
    this.perches = findPerches(ctx.world);
    for (const [home, n] of [['null', 7], ['riff', 6], ['hafen', 8], ['sea', 3]] as const) {
      const c = islandCentre(home);
      const flock: Flock = { home, x: c.x, z: c.z, gulls: [], wind: 2.2 + rnd(-0.3, 0.3), active: false, vessel: null, lost: 0 };
      for (let i = 0; i < n; i++) {
        const g = new Gull(flock);
        g.slot.side = (i - 1) * rnd(3, 5) + rnd(-1, 1);
        g.slot.up = rnd(6, 10);
        g.slot.back = rnd(1, 7);
        flock.gulls.push(g);
      }
      this.flocks.push(flock);
      if (home !== 'sea') this.settle(flock, true);
    }
  }

  /** Debug: how many gulls do what. */
  census(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const f of this.flocks) for (const g of f.gulls) out[`${f.home}:${g.state}`] = (out[`${f.home}:${g.state}`] ?? 0) + 1;
    return out;
  }

  /** Debug: every gull nearby takes off. */
  scare(): void {
    for (const f of this.flocks) for (const g of f.gulls) if (g.state === 'sit' && f.home !== 'sea') this.takeOff(g, null);
  }

  update(dt: number, t: number): void {
    const { cam } = this.ctx;
    this.cry = Math.max(0, this.cry - dt);
    for (const f of this.flocks) {
      if (f.home === 'sea') {
        this.escort(f, dt, t);
        continue;
      }
      const near = Math.hypot(cam.x - f.x, cam.z - f.z) < 150;
      if (!near) {
        if (f.active) this.settle(f, false);
        f.active = false;
        continue;
      }
      f.active = true;
      for (const g of f.gulls) this.step(g, dt, t);
    }
    this.draw(t);
  }

  /** Every gull of the flock straight onto a free perch (when nobody is watching). */
  private settle(f: Flock, all: boolean): void {
    for (const g of f.gulls) {
      if (!all && g.state === 'sit') continue;
      if (g.to) g.to.taken = false;
      g.to = null;
      const free = this.perches.filter((p) => !p.taken && p.home === f.home && !p.vessel && perchShown(p));
      const p = free[Math.floor(Math.random() * free.length)];
      if (p) this.sitOn(g, p);
      else this.startCircle(g, null);
    }
  }

  private sitOn(g: Gull, p: Perch): void {
    if (g.perch && g.perch !== p) g.perch.taken = false;
    g.state = 'sit';
    g.perch = p;
    g.to = null;
    p.taken = true;
    g.pos.copy(perchPos(p));
    g.vel.set(0, 0, 0);
    g.sitYaw = g.flock.wind + rnd(-0.4, 0.4);
    g.head = 0;
    g.headTo = 0;
    g.restless = rnd(40, 90);
    g.pitch = 0;
    g.roll = 0;
  }

  /** Something to flee from: Poly, a parrot or the camera too close, its perch fading out, going or sailing off. */
  private alarmed(g: Gull, p: Perch): THREE.Vector3 | null {
    const { poly, cam } = this.ctx;
    const vessel = p.vessel ? this.ctx.vesselOf(p.vessel) : null;
    const aboard = vessel && poly ? Math.hypot(poly.x - vessel.pos.x, poly.z - vessel.pos.z) < vessel.radius : false;
    if (poly && !aboard && g.pos.distanceToSquared(poly) < 4.5 * 4.5) return poly;
    if (g.pos.distanceToSquared(cam) < 2.5 * 2.5) return cam;
    for (const b of this.ctx.birds) {
      const bp = b.getWorldPosition(tmpA);
      if (g.pos.distanceToSquared(bp) < 9) return tmpB.copy(bp);
    }
    if (p.owner && this.ctx.world.occluders.opacityOf(p.owner) < 0.97) return poly ?? cam;
    if (vessel && vessel.speed > 0.6) return poly ?? cam;
    return null;
  }

  private step(g: Gull, dt: number, t: number): void {
    switch (g.state) {
      case 'sit': {
        const p = g.perch;
        if (!p) {
          this.startCircle(g, null);
          return;
        }
        g.pos.copy(perchPos(p));
        if (!perchShown(p)) {
          this.takeOff(g, null);
          return;
        }
        const threat = this.alarmed(g, p);
        if (threat) {
          this.takeOff(g, threat);
          return;
        }
        if (!this.ctx.calm) g.restless -= dt;
        if (g.restless <= 0) {
          this.takeOff(g, null);
          return;
        }
        this.look(g, dt);
        return;
      }
      case 'fly':
        this.fly(g, dt);
        return;
      case 'circle':
        this.circling(g, dt, t);
        return;
      default:
        return;
    }
  }

  /** The sitting gull looks about, or at Poly when he is near. */
  private look(g: Gull, dt: number): void {
    g.headT -= dt;
    if (g.headT <= 0) {
      g.headT = rnd(0.8, 3.5);
      const poly = this.ctx.poly;
      if (poly && g.pos.distanceToSquared(poly) < 14 * 14 && Math.random() < 0.6) {
        g.headTo = THREE.MathUtils.clamp(wrap(Math.atan2(poly.x - g.pos.x, poly.z - g.pos.z) - g.sitYaw), -1.3, 1.3);
      } else g.headTo = Math.random() < 0.3 ? 0 : rnd(-1.1, 1.1);
    }
    g.head = damp(g.head, g.headTo, 14, dt);
  }

  private takeOff(g: Gull, from: THREE.Vector3 | null): void {
    if (g.perch) g.perch.taken = false;
    g.perch = null;
    const away = tmpA.set(Math.sin(g.sitYaw), 0, Math.cos(g.sitYaw));
    if (from) {
      away.set(g.pos.x - from.x, 0, g.pos.z - from.z);
      if (away.lengthSq() < 0.01) away.set(Math.sin(g.sitYaw), 0, Math.cos(g.sitYaw));
      away.normalize();
    }
    this.startCircle(g, away);
    this.call(g.pos, 1);
  }

  /** Off into a circle high above (flying there from where it is, unless it is nowhere yet). */
  private startCircle(g: Gull, away: THREE.Vector3 | null): void {
    const c = g.circle;
    const f = g.flock;
    const dir = away ?? tmpA.set(rnd(-1, 1), 0, rnd(-1, 1)).normalize();
    const from = g.state === 'gone' ? tmpB.set(f.x, 0, f.z) : g.pos;
    c.x = from.x + dir.x * rnd(8, 14);
    c.z = from.z + dir.z * rnd(8, 14);
    // stay over the island
    const cx = c.x - f.x;
    const cz = c.z - f.z;
    const d = Math.hypot(cx, cz);
    if (d > 45) {
      c.x = f.x + (cx / d) * 45;
      c.z = f.z + (cz / d) * 45;
    }
    c.r = rnd(10, 18);
    c.y = Math.max(g.pos.y + 6, rnd(13, 19));
    c.dir = Math.random() < 0.5 ? -1 : 1;
    c.time = rnd(6, 16);
    c.a = Math.atan2(g.pos.x - c.x, g.pos.z - c.z) + c.dir * 0.7;
    g.to = null;
    if (g.state === 'gone') {
      g.state = 'circle';
      this.circlePos(g, g.pos);
      return;
    }
    const [p0, p1, p2, p3] = g.p;
    p0.copy(g.pos);
    this.circlePos(g, p3);
    const len = p0.distanceTo(p3);
    p1.copy(p0).addScaledVector(dir, 1.8).add(tmpC.set(0, 2.4, 0));
    // arrive along the circle
    p2.set(Math.cos(c.a) * c.dir, 0, -Math.sin(c.a) * c.dir).multiplyScalar(-len * 0.35).add(p3);
    g.u = 0;
    g.T = Math.max(2.2, len / 7);
    g.state = 'fly';
    g.amp = 0.75;
    g.burst = 1.4;
  }

  private circlePos(g: Gull, out: THREE.Vector3): THREE.Vector3 {
    const c = g.circle;
    return out.set(c.x + Math.sin(c.a) * c.r, c.y, c.z + Math.cos(c.a) * c.r);
  }

  private circling(g: Gull, dt: number, t: number): void {
    const c = g.circle;
    const speed = 6.5;
    c.a += (c.dir * speed * dt) / c.r;
    this.circlePos(g, g.pos);
    g.pos.y += Math.sin(t * 0.7 + g.slot.ph) * 0.6;
    g.vel.set(Math.cos(c.a) * c.dir * speed, 0, -Math.sin(c.a) * c.dir * speed);
    this.orient(g, g.vel, dt, (c.dir * speed) / c.r);
    this.flap(g, dt, false);
    if (!this.ctx.calm || c.time > 2) c.time -= dt;
    if (c.time <= 0) {
      const p = this.choosePerch(g);
      if (p) this.landOn(g, p);
      else c.time = rnd(4, 8);
    }
  }

  /** A free, shown perch on the gull's island, away from Poly and the parrots, preferably near Poly (where we look). */
  private choosePerch(g: Gull): Perch | null {
    const { poly, cam } = this.ctx;
    const home = g.flock.home;
    const birds = this.ctx.birds.map((b) => b.getWorldPosition(new THREE.Vector3()));
    let total = 0;
    const options: { p: Perch; w: number }[] = [];
    for (const p of this.perches) {
      if (p.taken) continue;
      const pos = perchPos(p);
      if (p.home !== home || !perchShown(p)) continue;
      if (p.owner && this.ctx.world.occluders.opacityOf(p.owner) < 0.99) continue;
      if (p.vessel && (this.ctx.vesselOf(p.vessel)?.speed ?? 0) > 0.3) continue;
      if (poly && pos.distanceToSquared(poly) < 49) continue;
      if (pos.distanceToSquared(cam) < 16 || pos.distanceToSquared(g.pos) > 70 * 70) continue;
      if (birds.some((b) => b.distanceToSquared(pos) < 16)) continue;
      const d = poly ? pos.distanceTo(poly) : 25;
      const w = 1 / (1 + (d / 25) ** 2);
      options.push({ p, w });
      total += w;
    }
    let r = Math.random() * total;
    for (const o of options) if ((r -= o.w) <= 0) return o.p;
    return options.length ? options[options.length - 1].p : null;
  }

  private landOn(g: Gull, p: Perch): void {
    p.taken = true;
    g.to = p;
    const [p0, p1, , p3] = g.p;
    p0.copy(g.pos);
    p3.copy(perchPos(p));
    const len = p0.distanceTo(p3);
    p1.copy(g.vel).setLength(len * 0.35).add(p0);
    this.approach(g);
    g.u = 0;
    g.T = Math.max(2.2, len / 7);
    g.state = 'fly';
  }

  /** The last stretch comes down from above, along the way it flies. */
  private approach(g: Gull): void {
    const [p0, , p2, p3] = g.p;
    const dir = tmpB.set(p3.x - p0.x, 0, p3.z - p0.z);
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
    dir.normalize();
    p2.copy(p3).addScaledVector(dir, -2).add(tmpC.set(0, 3, 0));
  }

  private fly(g: Gull, dt: number): void {
    const to = g.to;
    if (to) {
      // the perch may ride on a ship, go out of sight or be taken over by Poly
      const pos = perchPos(to);
      const poly = this.ctx.poly;
      if (!perchShown(to) || (poly && pos.distanceToSquared(poly) < 16)) {
        to.taken = false;
        g.to = null;
        this.startCircle(g, null);
        return;
      }
      g.p[3].copy(pos);
      this.approach(g);
    }
    g.u = Math.min(1, g.u + dt / g.T);
    // landings slow down at the end, take-offs speed up at the start
    const s = to ? 1 - (1 - g.u) ** 1.5 : g.u ** 1.3;
    const prev = tmpA.copy(g.pos);
    bezier(g, s, g.pos);
    if (dt > 0) g.vel.subVectors(g.pos, prev).divideScalar(dt);
    const dir = bezierDir(g, Math.min(s, 0.98), tmpB);
    this.orient(g, dir, dt, null);
    if (to && g.u > 0.75) g.pitch = THREE.MathUtils.lerp(g.pitch, 0.45, (g.u - 0.75) * 4);
    this.flap(g, dt, !!to && g.u > 0.7);
    if (g.u >= 1) {
      if (to) this.sitOn(g, to);
      else g.state = 'circle';
    }
  }

  /** Heading and pitch from the flight direction, banking into turns. */
  private orient(g: Gull, dir: THREE.Vector3, dt: number, turnRate: number | null): void {
    const h = Math.hypot(dir.x, dir.z);
    if (h > 1e-4) {
      const yaw = Math.atan2(dir.x, dir.z);
      const rate = turnRate ?? (dt > 0 ? wrap(yaw - g.yaw) / dt : 0);
      g.yaw = yaw;
      g.roll = damp(g.roll, THREE.MathUtils.clamp(-0.8 * rate, -0.6, 0.6), 4, dt);
    }
    g.pitch = damp(g.pitch, THREE.MathUtils.clamp(Math.atan2(dir.y, Math.max(h, 1e-4)), -0.5, 0.55), 6, dt);
  }

  /** Mostly gliding with bursts of flapping; hard flapping when taking off or landing. */
  private flap(g: Gull, dt: number, landing: boolean): void {
    g.nextBurst -= dt;
    if (g.nextBurst <= 0) {
      g.burst = rnd(0.8, 1.6);
      g.nextBurst = rnd(2.5, 6);
    }
    g.burst = Math.max(0, g.burst - dt);
    const target = landing ? 0.6 : g.burst > 0 ? 0.55 : 0;
    g.amp = damp(g.amp, target, 5, dt);
    g.phase += dt * (landing ? 15 : 12.5);
    const base = landing ? 0.35 : 0.1;
    g.wing = base + g.amp * Math.sin(g.phase);
  }

  private call(at: THREE.Vector3, chance: number): void {
    if (this.cry > 0 || Math.random() > chance) return;
    const near = 1 - at.distanceTo(this.ctx.cam) / 35;
    if (near <= 0) return;
    this.cry = rnd(2.5, 5);
    audio.gull(near);
  }

  /** The sea flock follows the vessel under way, rides its masthead now and then, and leaves when it is gone. */
  private escort(f: Flock, dt: number, t: number): void {
    const v = this.ctx.voyager;
    if (v && v !== f.vessel) {
      f.vessel = v;
      f.lost = 0;
      for (const g of f.gulls) {
        if (g.state === 'gone' || g.state === 'leave') {
          // fly in from far behind
          g.state = 'escort';
          g.pos.copy(v.pos).addScaledVector(v.fwd, -45 - rnd(0, 15)).add(tmpA.set(rnd(-15, 15), rnd(10, 16), rnd(-15, 15)));
          g.vel.copy(v.vel);
          g.stay = rnd(8, 20);
        }
      }
    }
    if (!v) f.lost += dt;
    else f.lost = 0;
    if (f.vessel && f.lost > 4) {
      for (const g of f.gulls) if (g.state !== 'gone') this.leave(g);
      f.vessel = null;
    }
    const vessel = f.vessel;
    for (const g of f.gulls) {
      if (g.state === 'gone') continue;
      if (g.state === 'leave') {
        g.vel.y = Math.min(g.vel.y + dt * 1.5, 3);
        g.pos.addScaledVector(g.vel, dt);
        this.orient(g, g.vel, dt, null);
        this.flap(g, dt, false);
        if (g.pos.distanceTo(this.ctx.cam) > 140) g.state = 'gone';
        continue;
      }
      if (!vessel) continue;
      if (g.state === 'sit') {
        const p = g.perch;
        if (!p || p.vessel !== vessel.obj || !perchShown(p) || (g.stay -= dt) <= 0 || g.pos.distanceToSquared(this.ctx.cam) < 6) {
          if (p) p.taken = false;
          g.perch = null;
          g.state = 'escort';
          g.vel.copy(vessel.vel).add(tmpA.set(0, 2.5, 0));
          g.stay = rnd(15, 35);
          g.amp = 0.75;
          g.burst = 1.2;
          this.call(g.pos, 0.6);
        } else {
          g.pos.copy(perchPos(p));
          this.look(g, dt);
        }
        continue;
      }
      // escort: a springy follow of a place beside and above the vessel (circling it while it stands still)
      const target = this.escortSpot(g, vessel, t, tmpA);
      if (!g.to) g.stay -= dt;
      if (!g.to && g.stay <= 0) {
        const mast = this.perches.find((p) => {
          if (p.vessel !== vessel.obj || p.taken) return false;
          perchPos(p);
          return perchShown(p);
        });
        if (mast && Math.random() < 0.5) {
          mast.taken = true;
          g.to = mast;
        }
        g.stay = rnd(15, 35);
      }
      if (g.to) {
        const p = g.to;
        if (!perchShown(p)) {
          p.taken = false;
          g.to = null;
        } else {
          target.copy(perchPos(p));
          if (g.pos.distanceToSquared(target) < 0.3 * 0.3) {
            g.state = 'sit';
            g.perch = p;
            g.to = null;
            g.sitYaw = Math.atan2(vessel.fwd.x, vessel.fwd.z) + rnd(-0.3, 0.3);
            g.stay = rnd(10, 25);
            continue;
          }
        }
      }
      const w = g.to ? 2.2 : 1.1;
      const acc = tmpB.subVectors(target, g.pos).multiplyScalar(w * w);
      acc.addScaledVector(tmpC.copy(vessel.vel).sub(g.vel), 2 * w);
      g.vel.addScaledVector(acc, dt);
      if (g.vel.length() > 20) g.vel.setLength(20);
      g.pos.addScaledVector(g.vel, dt);
      const rel = tmpB.copy(g.vel);
      if (vessel.speed < 1.5 && !g.to) rel.sub(vessel.vel);
      this.orient(g, rel.lengthSq() > 0.25 ? rel : tmpC.copy(vessel.fwd), dt, null);
      this.flap(g, dt, !!g.to && g.pos.distanceToSquared(target) < 9);
    }
  }

  private escortSpot(g: Gull, v: Vessel, t: number, out: THREE.Vector3): THREE.Vector3 {
    const s = g.slot;
    const k = THREE.MathUtils.smoothstep(v.speed, 0.8, 2.5);
    const right = tmpC.set(-v.fwd.z, 0, v.fwd.x);
    // beside and a little behind, swaying
    const side = (s.side + Math.sin(t * s.f1 + s.ph) * 2.5) * v.size;
    const back = (s.back + Math.sin(t * s.f2 + s.ph * 2) * 2) * v.size;
    out.copy(v.pos).addScaledVector(right, side).addScaledVector(v.fwd, -back);
    out.y = v.pos.y + (s.up + Math.sin(t * s.f2 * 1.3 + s.ph) * 1.2) * Math.sqrt(v.size);
    if (k >= 1) return out;
    // ...or round and round while it waits
    const a = t * (6 / (7 * v.size)) + s.ph;
    const cx = v.pos.x + Math.sin(a) * 7 * v.size;
    const cz = v.pos.z + Math.cos(a) * 7 * v.size;
    out.x = cx + (out.x - cx) * k;
    out.z = cz + (out.z - cz) * k;
    return out;
  }

  private leave(g: Gull): void {
    if (g.perch) g.perch.taken = false;
    if (g.to) g.to.taken = false;
    g.perch = null;
    g.to = null;
    g.state = 'leave';
    const a = Math.random() * Math.PI * 2;
    g.vel.set(Math.sin(a) * 9, 1.5, Math.cos(a) * 9);
  }

  private draw(t: number): void {
    const sit = this.sitting;
    const fly = this.flying;
    sit.begin();
    fly.begin();
    const cam = this.ctx.cam;
    for (const f of this.flocks) {
      if (f.home !== 'sea' && !f.active) continue;
      for (const g of f.gulls) {
        if (g.state === 'gone' || g.pos.distanceToSquared(cam) > 200 * 200) continue;
        if (g.state === 'sit') sit.push(g.pos.x, g.pos.y, g.pos.z, g.sitYaw, 0, 0, g.scale, g.head + Math.sin(t * 2 + g.slot.ph) * 0.04);
        else fly.push(g.pos.x, g.pos.y, g.pos.z, g.yaw, g.pitch, g.roll, g.scale, g.wing);
      }
    }
    sit.end();
    fly.end();
  }
}

