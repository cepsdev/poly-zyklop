import * as THREE from 'three';
import { Herd, alphaMaterial, rnd, seaLevel } from './kit';

interface Drop {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  size: number;
}

interface Ring {
  x: number;
  z: number;
  age: number;
  dur: number;
  size: number;
}

const MAX_DROPS = 120;
const MAX_RINGS = 32;
const GRAVITY = 12;

/** Spray and spreading foam rings where fish and dolphins break the surface (two instanced draw calls at most). */
export class Splashes {
  readonly group = new THREE.Group();
  private drops: Drop[] = [];
  private rings: Ring[] = [];
  private readonly spray: Herd;
  private readonly foam: Herd;
  private t = 0;
  private readonly cam = new THREE.Vector3();

  constructor() {
    this.group.name = 'splashes';
    this.spray = new Herd(new THREE.IcosahedronGeometry(0.07, 0), new THREE.MeshBasicMaterial({ color: '#eef8fc' }), MAX_DROPS, 'spray');
    this.foam = new Herd(new THREE.RingGeometry(0.72, 1, 22).rotateX(-Math.PI / 2), alphaMaterial('foam', '#f4fbff'), MAX_RINGS, 'foam-rings');
    this.group.add(this.spray.mesh, this.foam.mesh);
  }

  /** Spray and a ring at (x, z): size 1 for a fish, about 2.5 for a dolphin. */
  splash(x: number, z: number, size = 1, count = 10): void {
    const y = seaLevel(x, z, this.t, this.cam);
    const s = Math.sqrt(size);
    for (let i = 0; i < count && this.drops.length < MAX_DROPS; i++) {
      const a = Math.random() * Math.PI * 2;
      const h = rnd(0.3, 1.2) * s;
      this.drops.push({
        x: x + Math.cos(a) * 0.12 * size,
        y: y + 0.02,
        z: z + Math.sin(a) * 0.12 * size,
        vx: Math.cos(a) * h,
        vy: rnd(2, 3.8) * s,
        vz: Math.sin(a) * h,
        age: 0,
        size: rnd(0.7, 1.3) * s,
      });
    }
    if (this.rings.length < MAX_RINGS) this.rings.push({ x, z, age: 0, dur: rnd(0.9, 1.3) * s, size });
  }

  update(dt: number, t: number, cam: THREE.Vector3): void {
    this.t = t;
    this.cam.copy(cam);
    this.spray.begin();
    this.drops = this.drops.filter((d) => {
      d.age += dt;
      d.vy -= GRAVITY * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.age > 1.6 || (d.vy < 0 && d.y < seaLevel(d.x, d.z, t, cam) - 0.08)) return false;
      this.spray.push(d.x, d.y, d.z, 0, 0, 0, d.size * (1 - d.age * 0.35));
      return true;
    });
    this.spray.end();

    this.foam.begin();
    this.rings = this.rings.filter((r) => {
      r.age += dt;
      const k = r.age / r.dur;
      if (k >= 1) return false;
      const radius = r.size * (0.25 + 1.1 * Math.sqrt(k));
      this.foam.push(r.x, seaLevel(r.x, r.z, t, cam) + 0.07, r.z, 0, 0, 0, radius, 0, 0.7 * (1 - k) * (1 - k));
      return true;
    });
    this.foam.end();
  }
}
