import * as THREE from 'three';
import { audio } from '../../audio';
import { Batch } from '../batch';
import { Herd, animMaterial, loft, rnd, seaLevel } from './kit';
import type { LifeContext } from './life';

/** One fish's jump out of the water and back in. */
interface Arc {
  /** Seconds until it starts (counts down, then below zero while in the air). */
  start: number;
  dur: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Height above the surface at the top. */
  h: number;
  size: number;
  color: THREE.Color;
  /** A flying fish: long flat glide, wing fins spread. */
  flyer: boolean;
  roll: number;
  began: boolean;
  done: boolean;
}

const COLORS = {
  leap: ['#dfe7ee', '#d4dccb', '#efe0c4'].map((c) => new THREE.Color(c)),
  mullet: ['#c3ced6', '#b8c4c9'].map((c) => new THREE.Color(c)),
  flyer: ['#7ea6e6', '#8cc0e8'].map((c) => new THREE.Color(c)),
};

const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

/** Tail wag (tag 1) and the flying fish's wing fins (tag 2) that spread with aAnim (0–1). */
const FISH_VS = /* glsl */ `
if (aTag > 0.5 && aTag < 1.5) {
  float k = clamp((-0.26 - transformed.z) * 4.0, 0.0, 1.0);
  transformed.x += sin(uTime * 21.0 + float(gl_InstanceID) * 2.1) * 0.12 * k;
} else if (aTag > 1.5) {
  float spread = clamp(aAnim, 0.0, 1.0);
  float side = transformed.x < 0.0 ? -1.0 : 1.0;
  transformed.x = side * (0.06 + (abs(transformed.x) - 0.06) * mix(0.1, 1.0, spread));
  transformed.y -= (1.0 - spread) * 0.03;
}
`;

/** A fish one unit long, nose along +z: dark back, pale belly, forked tail, and wing fins that fold away. */
function fishGeometry(): THREE.BufferGeometry {
  const b = new Batch();
  const fin = '#7d8995';
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const sections = [
    { z: 0.28, hx: 0.055, hy: 0.085 },
    { z: 0.03, hx: 0.075, hy: 0.12 },
    { z: -0.19, hx: 0.045, hy: 0.07 },
  ];
  loft(b, V(0, 0.005, 0.5), sections, V(0, 0.01, -0.33), (up) => (up > 0.05 ? '#55616c' : '#f2f5f6'));
  for (const s of [-1, 1]) b.tri(V(s * 0.048, 0.045, 0.36), V(s * 0.056, 0.065, 0.31), V(s * 0.056, 0.025, 0.31), '#151515');
  b.tri(V(0, 0.11, 0.12), V(0, 0.19, -0.04), V(0, 0.09, -0.13), fin);
  b.tag = 1;
  b.tri(V(0, 0.01, -0.29), V(0, 0.17, -0.52), V(0, 0.02, -0.43), fin);
  b.tri(V(0, 0.01, -0.29), V(0, 0, -0.43), V(0, -0.15, -0.5), fin);
  b.tag = 2;
  for (const s of [-1, 1]) b.tri(V(s * 0.06, -0.02, 0.2), V(s * 0.47, 0.03, -0.02), V(s * 0.06, -0.02, -0.07), '#9cc4ee');
  return b.geometry();
}

/**
 * Fish jumping out of the sea somewhere in view: a big one leaping a few times, a school of mullets hopping, or flying
 * fish gliding over deep water. Splashes and a plop when close.
 */
export class Fish {
  private readonly herd: Herd;
  private arcs: Arc[] = [];
  private next = 2;
  private readonly tmp = new THREE.Vector3();

  constructor(private readonly ctx: LifeContext) {
    this.herd = new Herd(fishGeometry(), animMaterial('fish', FISH_VS, { side: THREE.DoubleSide, roughness: 0.45 }), 24, 'fish', true);
  }

  get mesh(): THREE.InstancedMesh {
    return this.herd.mesh;
  }

  update(dt: number, t: number): void {
    this.next -= dt * (this.ctx.calm ? 0.35 : 1);
    if (this.next <= 0) {
      this.next = rnd(2.5, 6);
      if (this.arcs.length < 12) this.spawn();
    }
    const herd = this.herd;
    herd.begin();
    for (const a of this.arcs) {
      a.start -= dt;
      if (a.start > 0) continue;
      const u = -a.start / a.dur;
      if (!a.began) {
        a.began = true;
        this.splash(a.x0, a.z0, a, false);
      }
      if (u >= 1) {
        a.done = true;
        this.splash(a.x1, a.z1, a, true);
        continue;
      }
      const x = a.x0 + (a.x1 - a.x0) * u;
      const z = a.z0 + (a.z1 - a.z0) * u;
      const len = Math.hypot(a.x1 - a.x0, a.z1 - a.z0);
      const d = 0.35 * a.size;
      let y: number;
      let slope: number;
      if (a.flyer) {
        const v = 2 * u - 1;
        y = -d + (a.h + d) * (1 - v ** 4);
        slope = (-(a.h + d) * 8 * v ** 3) / len;
      } else {
        y = -d + 4 * (a.h + d) * u * (1 - u);
        slope = (4 * (a.h + d) * (1 - 2 * u)) / len;
      }
      const pitch = THREE.MathUtils.clamp(Math.atan(slope), -1.25, 1.25);
      const fins = a.flyer ? THREE.MathUtils.smoothstep(u, 0, 0.12) * (1 - THREE.MathUtils.smoothstep(u, 0.88, 1)) : 0;
      const yaw = Math.atan2(a.x1 - a.x0, a.z1 - a.z0);
      herd.color(herd.push(x, seaLevel(x, z, t, this.ctx.cam) + y, z, yaw, pitch, Math.sin(u * Math.PI) * a.roll, a.size, fins), a.color);
    }
    this.arcs = this.arcs.filter((a) => !a.done);
    herd.end();
  }

  private splash(x: number, z: number, a: Arc, entry: boolean): void {
    const big = a.size > 0.6;
    this.ctx.splashes.splash(x, z, a.size * (entry ? 1.3 : 1.05), a.flyer ? 5 : big ? 10 : 6);
    const cam = this.ctx.cam;
    const near = 1 - Math.hypot(x - cam.x, z - cam.z) / 28;
    if (entry && near > 0) audio.plop(near, big);
  }

  /** Starts a jumping fish, school or flying fish where the camera can see it (if it finds open water). */
  spawn(kind = Math.random()): boolean {
    if (kind > 0.8) return this.flyers() || this.leaper();
    if (kind > 0.45) return this.mullets() || this.leaper();
    return this.leaper();
  }

  private arc(start: number, x0: number, z0: number, x1: number, z1: number, h: number, dur: number, size: number, color: THREE.Color, flyer = false): void {
    this.arcs.push({ start, dur, x0, z0, x1, z1, h, size, color, flyer, roll: flyer ? 0 : rnd(-0.5, 0.5), began: false, done: false });
  }

  /** A big fish leaping one to three times in a row. */
  private leaper(): boolean {
    const n = 1 + Math.floor(Math.random() * 3);
    const size = rnd(0.7, 0.95);
    const legs = Array.from({ length: n }, () => ({ L: rnd(1.3, 2.5) * size, h: rnd(0.5, 1.1), swim: rnd(0.4, 1) }));
    const total = legs.reduce((s, l) => s + l.L + l.swim, 0);
    const at = this.findWater(total, 1.2);
    if (!at) return false;
    const color = pick(COLORS.leap);
    let s = 0;
    let start = 0;
    for (const l of legs) {
      const dur = Math.sqrt((8 * l.h) / 9.8);
      this.arc(start, at.x + at.dx * s, at.z + at.dz * s, at.x + at.dx * (s + l.L), at.z + at.dz * (s + l.L), l.h, dur, size, color);
      s += l.L + l.swim;
      start += dur + l.swim / 2.2;
    }
    return true;
  }

  /** A school of mullets hopping out one after another. */
  private mullets(): boolean {
    const at = this.findWater(4, 1.2);
    if (!at) return false;
    const n = 3 + Math.floor(Math.random() * 4);
    const color = pick(COLORS.mullet);
    for (let i = 0; i < n; i++) {
      const side = rnd(-1.5, 1.5);
      let along = rnd(-0.5, 1.5);
      let start = rnd(0, 1.8);
      const size = rnd(0.4, 0.55);
      const yaw = Math.atan2(at.dx, at.dz) + rnd(-0.3, 0.3);
      const dx = Math.sin(yaw);
      const dz = Math.cos(yaw);
      const hops = 1 + Math.floor(Math.random() * 2);
      for (let k = 0; k < hops; k++) {
        const L = rnd(0.7, 1.3);
        const h = rnd(0.3, 0.6);
        const dur = Math.sqrt((8 * h) / 9.8);
        const x0 = at.x + at.dx * along - at.dz * side;
        const z0 = at.z + at.dz * along + at.dx * side;
        this.arc(start, x0, z0, x0 + dx * L, z0 + dz * L, h, dur, size, color);
        along += L + rnd(0.5, 1);
        start += dur + rnd(0.4, 1);
      }
    }
    return true;
  }

  /** Flying fish gliding side by side over deep water. */
  private flyers(): boolean {
    const len = rnd(8, 16);
    const at = this.findWater(len, 3);
    if (!at) return false;
    const n = 1 + Math.floor(Math.random() * 4);
    const color = pick(COLORS.flyer);
    for (let i = 0; i < n; i++) {
      const side = (i - (n - 1) / 2) * rnd(0.9, 1.5);
      const along = rnd(-0.8, 0.8);
      const L = len * rnd(0.8, 1);
      const x0 = at.x + at.dx * along - at.dz * side;
      const z0 = at.z + at.dz * along + at.dx * side;
      this.arc(rnd(0, 0.5), x0, z0, x0 + at.dx * L, z0 + at.dz * L, rnd(0.35, 0.7), L / rnd(9, 12), rnd(0.45, 0.55), color, true);
    }
    return true;
  }

  /**
   * A stretch of open water `len` long, deeper than `depth`, that the camera looks at (6–55 m away) and that is clear
   * of Poly, ships, piers and decks.
   */
  private findWater(len: number, depth: number): { x: number; z: number; dx: number; dz: number } | null {
    const cam = this.ctx.camera;
    if (!cam) return null;
    const o = cam.position;
    if (o.y < 0.5) return null;
    const v = this.tmp;
    for (let i = 0; i < 14; i++) {
      v.set(rnd(-0.85, 0.85), rnd(-0.8, 0.3), 0.5).unproject(cam).sub(o);
      if (v.y > -0.03) continue;
      const k = -o.y / v.y;
      const x = o.x + v.x * k;
      const z = o.z + v.z * k;
      const dist = Math.hypot(x - o.x, z - o.z);
      if (dist < 6 || dist > 55) continue;
      const yaw = Math.random() * Math.PI * 2;
      const dx = Math.sin(yaw);
      const dz = Math.cos(yaw);
      const ok = [0, 0.5, 1].every((f) => this.ctx.openWater(x + dx * len * f, z + dz * len * f, depth, 2.5));
      if (ok) return { x, z, dx, dz };
    }
    return null;
  }
}
