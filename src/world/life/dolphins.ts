import * as THREE from 'three';
import { audio } from '../../audio';
import { Batch } from '../batch';
import { terrainHeight } from '../terrain';
import { Herd, animMaterial, loft, rnd, seaLevel, type Section } from './kit';
import type { LifeContext, Vessel } from './life';

const G = 9.8;
/** Height of the body's centre below the surface while gliding: out of sight under the opaque sea. */
const GLIDE = -0.9;
const TAU = Math.PI * 2;

/** The tail and flukes beat up and down (aAnim), the more the further back. */
const DOLPHIN_VS = /* glsl */ `
float w = smoothstep(0.15, 1.15, -transformed.z);
transformed.y += aAnim * 0.22 * w * w;
`;

/** A bottlenose dolphin 2.2 m long, beak along +z: grey back, pale belly, curved dorsal fin, flukes. */
function dolphinGeometry(): THREE.BufferGeometry {
  const b = new Batch();
  const V = (x: number, y: number, z: number) => ({ x, y, z });
  const back = '#5d7284';
  const flank = '#8fa3b2';
  const belly = '#e3e9ec';
  const sections: Section[] = [
    { z: 0.98, y: -0.04, hx: 0.05, hy: 0.04 },
    { z: 0.86, y: 0.0, hx: 0.1, hy: 0.1 },
    { z: 0.68, y: 0.03, hx: 0.18, hy: 0.19 },
    { z: 0.35, y: 0.03, hx: 0.24, hy: 0.26 },
    { z: 0.0, y: 0.02, hx: 0.23, hy: 0.25 },
    { z: -0.35, y: 0.02, hx: 0.16, hy: 0.19 },
    { z: -0.68, y: 0.02, hx: 0.08, hy: 0.12 },
    { z: -0.9, y: 0.01, hx: 0.04, hy: 0.06 },
  ];
  loft(b, V(0, -0.04, 1.1), sections, V(0, 0.01, -1.0), (up) => (up > 0.4 ? back : up > -0.35 ? flank : belly), 8);
  // dorsal fin, swept back
  b.tri(V(0, 0.26, 0.12), V(0, 0.25, -0.22), V(0, 0.42, -0.2), back);
  b.tri(V(0, 0.26, 0.12), V(0, 0.42, -0.2), V(0, 0.57, -0.33), back);
  for (const s of [-1, 1]) {
    b.tri(V(s * 0.2, -0.12, 0.5), V(s * 0.42, -0.3, 0.22), V(s * 0.19, -0.15, 0.3), flank);
    b.tri(V(s * 0.02, 0.01, -0.88), V(s * 0.34, 0.01, -1.1), V(s * 0.12, 0.01, -1.08), back);
    b.tri(V(s * 0.02, 0.01, -0.88), V(s * 0.12, 0.01, -1.08), V(s * 0.02, 0.01, -1.02), back);
    b.tri(V(s * 0.175, 0.07, 0.74), V(s * 0.175, 0.03, 0.74), V(s * 0.17, 0.05, 0.69), '#1a1f24');
  }
  return b.geometry();
}

/** Escort positions (starboard +, ahead +) beside a raft; ships get theirs on the starboard side, where the camera is. */
const RAFT_SLOTS: [number, number][] = [
  [2.4, 4.6],
  [-2.4, 3.2],
  [3.6, 1.6],
];
const SHIP_SLOTS: [number, number][] = [
  [2.4, 4.6],
  [3.6, 2.8],
  [2.6, 1.0],
];

interface Dolphin {
  on: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  roll: number;
  /** Height of the body's centre above the surface. */
  y: number;
  vy: number;
  arc: 'none' | 'breath' | 'leap';
  /** Seconds into the arc. */
  at: number;
  dur: number;
  peak: number;
  /** Leap: speed out of the water. */
  v0: number;
  /** Seconds until the next arc. */
  glide: number;
  beat: number;
}

/** A pod of three dolphins racing a raft or ship over deep water: surfacing to breathe and, at speed, leaping. */
export class Dolphins {
  private readonly herd: Herd;
  readonly pod: Dolphin[] = [];
  private vessel: Vessel | null = null;
  /** Seconds since the vessel was lost (off they go after a while). */
  private lost = 0;
  /** Seconds before they may come again. */
  private rest = 0;
  private readonly target = new THREE.Vector3();
  private readonly tvel = new THREE.Vector3();

  constructor(private readonly ctx: LifeContext) {
    this.herd = new Herd(dolphinGeometry(), animMaterial('dolphin', DOLPHIN_VS, { side: THREE.DoubleSide, roughness: 0.35 }), 3, 'dolphins');
    for (let i = 0; i < 3; i++) {
      this.pod.push({ on: false, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, roll: 0, y: GLIDE, vy: 0, arc: 'none', at: 0, dur: 1, peak: 0, v0: 0, glide: 0, beat: i * 2 });
    }
  }

  get mesh(): THREE.InstancedMesh {
    return this.herd.mesh;
  }

  private static deep(v: Vessel, depth: number): boolean {
    return v.shown && terrainHeight(v.pos.x, v.pos.z) <= -depth;
  }

  update(dt: number, t: number): void {
    const voyager = this.ctx.voyager;
    this.rest = Math.max(0, this.rest - dt);
    if (this.vessel) {
      const keep = voyager === this.vessel && this.vessel.underway && Dolphins.deep(this.vessel, 4);
      this.lost = keep ? 0 : this.lost + dt;
      if (this.pod.every((d) => !d.on)) {
        this.vessel = null;
        this.lost = 0;
        this.rest = 10;
      }
    } else if (voyager && this.rest <= 0 && voyager.speed > 1.5 && Dolphins.deep(voyager, 5.5)) {
      this.engage(voyager);
    }
    this.herd.begin();
    this.pod.forEach((d, i) => {
      if (!d.on) return;
      this.swim(d, i, dt, t);
      this.dive(d, dt);
      if (d.arc !== 'none' || d.y > -0.6) {
        const anim = (d.arc === 'leap' && d.y > 0 ? 0.2 : 0.6) * Math.sin(d.beat);
        const pitch = Math.atan2(d.vy, Math.max(Math.hypot(d.vx, d.vz), 3));
        this.herd.push(d.x, seaLevel(d.x, d.z, t, this.ctx.cam) + d.y, d.z, d.yaw, pitch, d.roll, 1, anim);
      }
    });
    this.herd.end();
  }

  /** The pod turns up out of sight behind and beside the vessel and catches up. */
  private engage(v: Vessel): void {
    this.vessel = v;
    this.lost = 0;
    const dir = this.heading(v);
    const right = { x: -dir.z, z: dir.x };
    const slots = v.size > 1.5 ? SHIP_SLOTS : RAFT_SLOTS;
    this.pod.forEach((d, i) => {
      const side = Math.sign(slots[i][0]) * (14 + i * 4);
      const back = 12 + i * 5;
      let x = v.pos.x + right.x * side - dir.x * back;
      let z = v.pos.z + right.z * side - dir.z * back;
      if (terrainHeight(x, z) > -3) {
        x = v.pos.x + right.x * slots[i][0] * v.size - dir.x * 8;
        z = v.pos.z + right.z * slots[i][0] * v.size - dir.z * 8;
      }
      Object.assign(d, { on: true, x, z, vx: v.vel.x, vz: v.vel.z, yaw: Math.atan2(dir.x, dir.z), roll: 0, y: GLIDE, vy: 0, arc: 'none', glide: rnd(0.5, 2.5) + i });
    });
  }

  /** Where the vessel is going: its course when moving, else where its bow points. */
  private heading(v: Vessel): { x: number; z: number } {
    return v.speed > 1 ? { x: v.vel.x / v.speed, z: v.vel.z / v.speed } : { x: v.fwd.x, z: v.fwd.z };
  }

  /** Follows its place beside the vessel (or circles off its starboard side while it waits). */
  private swim(d: Dolphin, i: number, dt: number, t: number): void {
    const v = this.vessel;
    const target = this.target;
    const tvel = this.tvel;
    if (v && v.shown) {
      const dir = this.heading(v);
      const right = { x: -dir.z, z: dir.x };
      if (v.speed >= 1.5) {
        const [side, ahead] = (v.size > 1.5 ? SHIP_SLOTS : RAFT_SLOTS)[i];
        const s = side * v.size + 0.8 * Math.sin(t * 0.7 + i * 2);
        const a = ahead * v.size + 1.2 * Math.sin(t * 0.45 + i * 1.3);
        target.set(v.pos.x + right.x * s + dir.x * a, 0, v.pos.z + right.z * s + dir.z * a);
        tvel.set(v.vel.x, 0, v.vel.z);
      } else {
        const th = t * (2.5 / 4) + i * 2.1;
        target.set(v.pos.x + right.x * 10 * v.size + Math.cos(th) * 4, 0, v.pos.z + right.z * 10 * v.size + Math.sin(th) * 4);
        tvel.set(-Math.sin(th) * 2.5, 0, Math.cos(th) * 2.5);
      }
    } else {
      target.set(d.x + d.vx, 0, d.z + d.vz);
      tvel.set(d.vx, 0, d.vz);
    }
    let wx = tvel.x + (target.x - d.x) * 0.8;
    let wz = tvel.z + (target.z - d.z) * 0.8;
    const max = Math.max(8, (v ? v.speed : 0) + 5);
    const ws = Math.hypot(wx, wz);
    if (ws > max) {
      wx *= max / ws;
      wz *= max / ws;
    }
    const k = 1 - Math.exp(-dt * 2.5);
    d.vx += (wx - d.vx) * k;
    d.vz += (wz - d.vz) * k;
    d.x += d.vx * dt;
    d.z += d.vz * dt;
    const hs = Math.hypot(d.vx, d.vz);
    let turn = 0;
    if (hs > 0.5 && dt > 0) {
      const da = wrap(Math.atan2(d.vx, d.vz) - d.yaw) * Math.min(1, dt * 3);
      d.yaw += da;
      turn = da / dt;
    }
    d.roll += (THREE.MathUtils.clamp(-turn * 0.3, -0.5, 0.5) - d.roll) * Math.min(1, dt * 3);
    d.beat = (d.beat + dt * (5 + hs * 0.3)) % TAU;
  }

  /** Glides below the surface, now and then coming up to breathe or (at speed) leaping clear of the water. */
  private dive(d: Dolphin, dt: number): void {
    const before = d.y;
    if (d.arc === 'none') {
      d.y = GLIDE;
      d.vy = 0;
      d.glide -= dt;
      if (this.lost > 4) {
        d.on = false;
        return;
      }
      if (d.glide > 0 || this.lost > 0 || terrainHeight(d.x, d.z) > -3) return;
      const v = this.vessel;
      const leap = !!v && v.speed > 4 && Math.random() < (this.ctx.calm ? 0.12 : 0.25);
      d.arc = leap ? 'leap' : 'breath';
      d.at = 0;
      d.peak = leap ? rnd(1.4, 2.2) : rnd(0.15, 0.3);
      d.v0 = Math.sqrt(2 * G * (d.peak - GLIDE));
      d.dur = leap ? (2 * d.v0) / G : rnd(0.9, 1.3);
      return;
    }
    d.at += dt;
    if (d.at >= d.dur) {
      d.arc = 'none';
      d.y = GLIDE;
      d.vy = 0;
      d.glide = rnd(1.5, 4);
    } else if (d.arc === 'leap') {
      d.y = GLIDE + d.v0 * d.at - 0.5 * G * d.at * d.at;
      d.vy = d.v0 - G * d.at;
    } else {
      const k = Math.PI / d.dur;
      d.y = GLIDE + (d.peak - GLIDE) * Math.sin(d.at * k);
      d.vy = (d.peak - GLIDE) * k * Math.cos(d.at * k);
    }
    const out = before <= 0 && d.y > 0;
    const into = before > 0 && d.y <= 0;
    if (!out && !into) return;
    const leap = d.arc === 'leap' || (into && d.peak > 1);
    const near = THREE.MathUtils.clamp(1 - Math.hypot(d.x - this.ctx.cam.x, d.z - this.ctx.cam.z) / 40, 0, 1);
    if (out) {
      this.ctx.splashes.splash(d.x, d.z, leap ? 1 : 0.45, leap ? 12 : 5);
      if (leap && Math.random() < 0.6) audio.dolphin(near);
    } else {
      this.ctx.splashes.splash(d.x, d.z, leap ? 1.3 : 0.35, leap ? 14 : 3);
      if (leap) audio.plop(near, true);
    }
  }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
