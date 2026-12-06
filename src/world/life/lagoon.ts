import * as THREE from 'three';
import { Batch } from '../batch';
import { RIFF_C, terrainHeight } from '../terrain';
import { Herd, alphaMaterial, seaLevel } from './kit';
import type { LifeContext } from './life';

const TAU = Math.PI * 2;
const SHADOW = '#123446';

/** The rear of the body sways with the swimming phase (aAnim), more and more towards the tail. */
const SWIM_VS = /* glsl */ `
float w = 1.0 - smoothstep(-0.55, 0.15, transformed.z);
transformed.x += sin(aAnim + transformed.z * 5.0) * 0.07 * w;
`;

/** The ray's thin tail (tag 1) trails in a slow wave. */
const RAY_VS = /* glsl */ `
if (aTag > 0.5) transformed.x += sin(aAnim * 0.5 + transformed.z * 4.0) * 0.06 * clamp(-0.3 - transformed.z, 0.0, 1.0);
`;

type P = [number, number];

/** A flat outline around (0, 0): a fan of triangles in the water plane, facing up. */
function fan(b: Batch, outline: P[]): void {
  const c = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[(i + 1) % outline.length];
    b.tri(c, { x: ax, y: 0, z: az }, { x: bx, y: 0, z: bz }, SHADOW);
  }
}

/** The whole outline from its right half (nose first, tail last, x ≥ 0). */
function mirror(right: P[]): P[] {
  const left = right.slice(1, -1).reverse().map(([x, z]): P => [-x, z]);
  return [...right, ...left];
}

/** A triangle of the right half (x ≥ 0) and its mirror image, both facing up. */
function pair(b: Batch, a: P, c: P, d: P): void {
  for (const s of [1, -1]) {
    const [p, q, r] = [a, c, d].map(([x, z]) => ({ x: s * x, y: 0, z }));
    if (s > 0) b.tri(p, q, r, SHADOW);
    else b.tri(p, r, q, SHADOW);
  }
}

/** A fish's shadowy shape seen from above, one unit long, nose along +z. */
function fishShape(): THREE.BufferGeometry {
  const b = new Batch();
  fan(b, mirror([[0, 0.5], [0.07, 0.38], [0.1, 0.2], [0.095, 0], [0.065, -0.18], [0.03, -0.3], [0, -0.3]]));
  pair(b, [0.03, -0.29], [0.14, -0.52], [0, -0.42]);
  b.tri({ x: -0.03, y: 0, z: -0.29 }, { x: 0.03, y: 0, z: -0.29 }, { x: 0, y: 0, z: -0.42 }, SHADOW);
  pair(b, [0.09, 0.16], [0.17, 0.03], [0.085, 0.05]);
  return b.geometry();
}

/** A ray seen from above, one unit wide: a broad diamond with a whip of a tail (tag 1). */
function rayShape(): THREE.BufferGeometry {
  const b = new Batch();
  fan(b, mirror([[0, 0.34], [0.12, 0.3], [0.28, 0.17], [0.5, -0.03], [0.32, -0.17], [0.12, -0.28], [0, -0.3]]));
  b.tag = 1;
  for (let i = 0; i < 6; i++) {
    const z0 = -0.28 - i * 0.12;
    const w0 = 0.022 * (1 - i / 6);
    const w1 = 0.022 * (1 - (i + 1) / 6);
    b.quad({ x: -w0, y: 0, z: z0 }, { x: w0, y: 0, z: z0 }, { x: w1, y: 0, z: z0 - 0.12 }, { x: -w1, y: 0, z: z0 - 0.12 }, SHADOW);
  }
  return b.geometry();
}

/** A shoal following a Lissajous loop around (cx, cz) in the lagoon (coordinates relative to its centre). */
interface School {
  cx: number;
  cz: number;
  ax: number;
  az: number;
  /** Angular speed along the loop. */
  w: number;
  ph: number;
  n: number;
  size: number;
}

const SCHOOLS: School[] = [
  { cx: -5, cz: -3, ax: 3.2, az: 2.4, w: 0.16, ph: 0, n: 7, size: 0.42 },
  { cx: -4, cz: 4.5, ax: 2.6, az: 2.8, w: -0.19, ph: 2, n: 6, size: 0.36 },
  { cx: -1.5, cz: -6.5, ax: 2.4, az: 1.8, w: 0.14, ph: 4, n: 8, size: 0.3 },
];

/** Where on its loop a school is at time t (lagoon coordinates) and which way it is heading. */
function loop(s: School, t: number, out: { x: number; z: number; dx: number; dz: number }): void {
  const a = s.w * t + s.ph;
  out.x = s.cx + s.ax * Math.sin(a);
  out.z = s.cz + s.az * Math.sin(1.5 * a + 0.7);
  out.dx = s.ax * Math.cos(a) * s.w;
  out.dz = s.az * Math.cos(1.5 * a + 0.7) * 1.5 * s.w;
}

/**
 * Reef Island's lagoon is clear and shallow: shoals of fish and a ray glide about below the surface. The ocean is
 * opaque, so they are see-through shadows just above it, fading where the water gets too shallow or too deep.
 */
export class Lagoon {
  readonly group = new THREE.Group();
  private readonly fish: Herd;
  private readonly ray: Herd;
  private readonly at = { x: 0, z: 0, dx: 0, dz: 0 };
  private readonly p = { x: 0, z: 0 };

  constructor(private readonly ctx: LifeContext) {
    this.group.name = 'lagoon';
    const fishMat = alphaMaterial('lagoon-fish', SHADOW, SWIM_VS);
    const rayMat = alphaMaterial('lagoon-ray', SHADOW, RAY_VS);
    this.fish = new Herd(fishShape(), fishMat, SCHOOLS.reduce((n, s) => n + s.n, 0), 'lagoon-fish');
    this.ray = new Herd(rayShape(), rayMat, 1, 'lagoon-ray');
    this.group.add(this.fish.mesh, this.ray.mesh);
  }

  /** Opacity of a shadow at (x, z): none over sand, none over the Blue Hole. */
  private alpha(x: number, z: number): number {
    const depth = -terrainHeight(x, z);
    return 0.38 * THREE.MathUtils.smoothstep(depth, 0.35, 0.8) * (1 - THREE.MathUtils.smoothstep(depth, 2.5, 4));
  }

  /** Swerve away from Poly wading through the lagoon. */
  private shy(p: { x: number; z: number }): void {
    const poly = this.ctx.poly;
    if (!poly) return;
    const dx = p.x - poly.x;
    const dz = p.z - poly.z;
    const d = Math.hypot(dx, dz);
    if (d > 2.5 || d < 1e-3) return;
    const push = (2.5 - d) * 0.9;
    p.x += (dx / d) * push;
    p.z += (dz / d) * push;
  }

  update(_dt: number, t: number): void {
    const { cam } = this.ctx;
    this.fish.begin();
    this.ray.begin();
    if ((cam.x - RIFF_C.x) ** 2 + (cam.z - RIFF_C.z) ** 2 < 120 * 120) {
      const at = this.at;
      SCHOOLS.forEach((s, si) => {
        for (let i = 0; i < s.n; i++) {
          // each fish follows the loop a little behind the one before, a bit to the side
          loop(s, t - i * 0.9, at);
          const v = Math.hypot(at.dx, at.dz) || 1;
          const side = ((i % 3) - 1) * 0.45 + Math.sin(t * 0.6 + i * 1.7 + si) * 0.18;
          const p = this.p;
          p.x = RIFF_C.x + at.x - (at.dz / v) * side;
          p.z = RIFF_C.z + at.z + (at.dx / v) * side;
          this.shy(p);
          const a = this.alpha(p.x, p.z);
          if (a < 0.01) continue;
          const swim = (t * 9 + i * 1.3 + si * 2) % TAU;
          this.fish.push(p.x, seaLevel(p.x, p.z, t, cam) + 0.08, p.z, Math.atan2(at.dx, at.dz), 0, 0, s.size * (1 + ((i * 7) % 5) * 0.05), swim, a);
        }
      });
      // the ray: a slow wide oval through the west of the lagoon, flapping its wings
      const a = 0.11 * t;
      const rx = RIFF_C.x - 3 + 4.6 * Math.sin(a);
      const rz = RIFF_C.z + 6.5 * Math.sin(a * 2 + 1) * 0.5 + 3 * Math.cos(a);
      const dx = 4.6 * Math.cos(a);
      const dz = 6.5 * Math.cos(a * 2 + 1) - 3 * Math.sin(a);
      const p = this.p;
      p.x = rx;
      p.z = rz;
      this.shy(p);
      const ra = this.alpha(p.x, p.z);
      if (ra >= 0.01) {
        const flap = 1 + 0.12 * Math.sin(t * 2.2);
        this.ray.push(p.x, seaLevel(p.x, p.z, t, cam) + 0.07, p.z, Math.atan2(dx, dz), 0, 0, 1.5, (t * 2.2) % (TAU * 2), ra * 1.1, flap);
      }
    }
    this.fish.end();
    this.ray.end();
  }
}
