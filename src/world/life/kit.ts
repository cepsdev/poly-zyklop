import * as THREE from 'three';
import type { Batch } from '../batch';
import { waveHeight } from '../ocean';

/** Shared clock of all creature shaders (set once per frame). */
export const lifeTime = { value: 0 };

/** The water surface as drawn: the ocean shader flattens its waves 110–185 m from the camera. */
export function seaLevel(x: number, z: number, t: number, cam: THREE.Vector3): number {
  const d = Math.hypot(x - cam.x, z - cam.z);
  return d <= 110 ? waveHeight(x, z, t) : d >= 185 ? 0 : waveHeight(x, z, t) * (1 - THREE.MathUtils.smoothstep(d, 110, 185));
}

/** Cross-section of a lofted body: an ellipse hx × hy around (0, y, z). */
export interface Section {
  z: number;
  y?: number;
  hx: number;
  hy: number;
}

/**
 * A streamlined body along z (fish, dolphin, bird): `n`-sided rings joined from the `front` tip through the sections
 * (front to back) to the `back` tip. `color` gets how much a triangle faces up (−1 belly … 1 back).
 */
export function loft(b: Batch, front: THREE.Vector3Like, sections: Section[], back: THREE.Vector3Like, color: (up: number) => THREE.ColorRepresentation, n = 6): void {
  type P = { x: number; y: number; z: number; up: number };
  const rings: P[][] = sections.map((s) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return { x: Math.sin(a) * s.hx, y: (s.y ?? 0) + Math.cos(a) * s.hy, z: s.z, up: Math.cos(a) };
    }),
  );
  const f: P = { ...front, up: 0 };
  const k: P = { ...back, up: 0 };
  const tri = (p: P, q: P, r: P) => b.tri(p, q, r, color((p.up + q.up + r.up) / 3));
  const last = rings[rings.length - 1];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(f, rings[0][j], rings[0][i]);
    for (let r = 0; r + 1 < rings.length; r++) {
      tri(rings[r][i], rings[r][j], rings[r + 1][j]);
      tri(rings[r][i], rings[r + 1][j], rings[r + 1][i]);
    }
    tri(k, last[i], last[j]);
  }
}

/**
 * Flat-shaded, vertex-coloured material whose vertex shader moves tagged parts (wings, tails, legs). `body` runs after
 * `#include <begin_vertex>` and may change `transformed` (model space), knowing `aTag` (per vertex, see Batch.tag),
 * `aAnim` (per instance) and `uTime`. Normals come from screen-space derivatives, so bent parts stay lit right.
 */
export function animMaterial(key: string, body: string, params: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, ...params });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = lifeTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aTag;\nattribute float aAnim;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + body);
  };
  // the same onBeforeCompile source for every creature would otherwise share one program
  m.customProgramCacheKey = () => 'life-' + key;
  return m;
}

/** Unlit see-through material with a per-instance opacity (`aAlpha`), e.g. fish seen through the water, foam rings; `body` as in `animMaterial`. */
export function alphaMaterial(key: string, color: THREE.ColorRepresentation, body = ''): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = lifeTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aTag;\nattribute float aAnim;\nattribute float aAlpha;\nvarying float vAlpha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;\n' + body);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAlpha;');
  };
  m.customProgramCacheKey = () => 'life-alpha-' + key;
  return m;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const WHITE = new THREE.Color(1, 1, 1);

/**
 * An instanced mesh refilled every frame with whatever is out and about: `begin`, one `push` per creature, `end`.
 * Models look along +z; yaw turns them (0 = south, +z), pitch > 0 lifts the nose, roll banks them.
 */
export class Herd {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private readonly anim: THREE.InstancedBufferAttribute;
  private readonly alpha: THREE.InstancedBufferAttribute;

  constructor(geo: THREE.BufferGeometry, material: THREE.Material, readonly max: number, name: string, colored = false) {
    if (!geo.getAttribute('aTag')) geo.setAttribute('aTag', new THREE.Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count), 1));
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    this.anim.setUsage(THREE.DynamicDrawUsage);
    this.alpha.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAnim', this.anim);
    geo.setAttribute('aAlpha', this.alpha);
    this.mesh = new THREE.InstancedMesh(geo, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colored) for (let i = 0; i < max; i++) this.mesh.setColorAt(i, WHITE);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  begin(): void {
    this.n = 0;
  }

  /** Adds one; returns its index (for `color`) or -1 when the herd is full. `sx` stretches it sideways. */
  push(x: number, y: number, z: number, yaw: number, pitch: number, roll: number, scale: number, anim = 0, alpha = 1, sx = 1): number {
    if (this.n >= this.max) return -1;
    _e.set(-pitch, yaw, roll, 'YXZ');
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(scale * sx, scale, scale));
    const i = this.n++;
    this.mesh.setMatrixAt(i, _m);
    this.anim.setX(i, anim);
    this.alpha.setX(i, alpha);
    return i;
  }

  color(i: number, c: THREE.Color): void {
    if (i >= 0) this.mesh.setColorAt(i, c);
  }

  end(): void {
    const m = this.mesh;
    m.count = this.n;
    m.visible = this.n > 0;
    if (this.n === 0) return;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    this.anim.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }
}

/** Random number in [a, b). */
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
