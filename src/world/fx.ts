import * as THREE from 'three';
import { ease, lerp, tasks } from '../engine/tween';
import { mat } from '../characters/parts';

const PUFF = new THREE.IcosahedronGeometry(1, 1);
const CHUNK = new THREE.IcosahedronGeometry(1, 0);
const DROP = new THREE.IcosahedronGeometry(1, 0);
const RING = new THREE.RingGeometry(0.72, 1, 28).rotateX(-Math.PI / 2);
const FOAM = '#f4fbff';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** A random direction, `up` = 1 only upwards, 0 any way. */
function randomDir(up: number, out = new THREE.Vector3()): THREE.Vector3 {
  const a = Math.random() * Math.PI * 2;
  const y = rnd(-1 + up, 1);
  const r = Math.sqrt(1 - y * y);
  return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
}

interface Part {
  obj: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
  life: number;
  /** Scale at birth and at the end of its life. */
  s0: number;
  s1: number;
  gravity: number;
  drag: number;
  /** Starting opacity of its own material (0 = shared material, no fading). */
  fade: number;
  /** It ends when it falls below this height (the sea), optionally with a little splash. */
  floor: number;
  plop: boolean;
}

export interface SmokeOpts {
  n?: number;
  color?: string;
  /** Final radius of a puff. */
  size?: number;
  /** Spawn radius around the point. */
  spread?: number;
  /** Main direction and speed (e.g. out of the muzzle). */
  vel?: THREE.Vector3;
  /** Random speed in all directions. */
  burst?: number;
  rise?: number;
  life?: number;
  opacity?: number;
}

export interface DebrisOpts {
  n?: number;
  colors?: string[];
  size?: number;
  speed?: number;
  /** 1 = only upwards, 0 = all directions. */
  up?: number;
  /** Extra velocity of the whole burst (e.g. the ball's direction). */
  push?: THREE.Vector3;
  life?: number;
  gravity?: number;
}

export interface SparkOpts {
  n?: number;
  colors?: string[];
  size?: number;
  speed?: number;
  life?: number;
  gravity?: number;
}

/** Small particle effects (smoke, splinters, spray, foam rings, flashes, sparks) running on game time. */
export class Fx {
  readonly group = new THREE.Group();
  private parts: Part[] = [];
  private running = false;
  /** Height of the sea surface for splinters and spray. */
  sea = 0;

  constructor(parent: THREE.Object3D) {
    this.group.name = 'fx';
    parent.add(this.group);
  }

  private add(p: Omit<Part, 'age'>, pos: THREE.Vector3): void {
    p.obj.position.copy(pos);
    p.obj.scale.setScalar(p.s0);
    this.group.add(p.obj);
    this.parts.push({ ...p, age: 0 });
    if (this.running) return;
    this.running = true;
    tasks.add((dt) => this.step(dt));
  }

  private step(dt: number): boolean {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.age += dt;
      const k = Math.min(1, p.age / p.life);
      p.vel.y -= p.gravity * dt;
      if (p.drag) p.vel.multiplyScalar(Math.exp(-p.drag * dt));
      const o = p.obj;
      o.position.addScaledVector(p.vel, dt);
      o.rotation.x += p.spin.x * dt;
      o.rotation.y += p.spin.y * dt;
      o.rotation.z += p.spin.z * dt;
      o.scale.setScalar(lerp(p.s0, p.s1, ease.out(k)));
      if (p.fade) (o.material as THREE.MeshStandardMaterial).opacity = p.fade * (1 - k) * (1 - k);
      const sunk = o.position.y < p.floor && p.vel.y < 0;
      if (k >= 1 || sunk) {
        if (sunk && p.plop) this.ring(new THREE.Vector3(o.position.x, this.sea + 0.02, o.position.z), 0.25 + p.s0 * 1.5, 0.6);
        this.kill(i);
      }
    }
    if (this.parts.length) return false;
    this.running = false;
    return true;
  }

  private kill(i: number): void {
    const p = this.parts[i];
    this.group.remove(p.obj);
    if (p.fade) (p.obj.material as THREE.Material).dispose();
    this.parts.splice(i, 1);
  }

  /** Soft puffs that grow, drift and fade (gunsmoke, dust). */
  smoke(at: THREE.Vector3, o: SmokeOpts = {}): void {
    const { n = 8, color = '#e9e6df', size = 0.6, spread = 0.2, burst = 0.6, rise = 0.5, life = 1.6, opacity = 0.85 } = o;
    for (let i = 0; i < n; i++) {
      const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 1, flatShading: true, transparent: true, opacity, depthWrite: false });
      const vel = randomDir(0).multiplyScalar(burst * rnd(0.3, 1));
      if (o.vel) vel.addScaledVector(o.vel, rnd(0.4, 1));
      vel.y += rise;
      const pos = randomDir(0).multiplyScalar(spread * Math.random()).add(at);
      this.add(
        { obj: new THREE.Mesh(PUFF, m), vel, spin: randomDir(0), life: life * rnd(0.7, 1.2), s0: size * 0.25, s1: size * rnd(0.7, 1.15), gravity: 0, drag: 1.8, fade: opacity, floor: -Infinity, plop: false },
        pos,
      );
    }
  }

  /** Splinters or rock chunks flying out and falling into the sea. */
  debris(at: THREE.Vector3, o: DebrisOpts = {}): void {
    const { n = 12, colors = ['#7a4f27'], size = 0.12, speed = 5, up = 0.3, life = 2.5, gravity = 14 } = o;
    for (let i = 0; i < n; i++) {
      const vel = randomDir(up).multiplyScalar(speed * rnd(0.4, 1));
      if (o.push) vel.add(o.push);
      const m = new THREE.Mesh(CHUNK, mat(colors[i % colors.length], { flatShading: true, roughness: 1 }));
      m.castShadow = true;
      const s = size * rnd(0.6, 1.4);
      this.add({ obj: m, vel, spin: randomDir(0).multiplyScalar(rnd(4, 12)), life, s0: s, s1: s * 0.8, gravity, drag: 0.3, fade: 0, floor: this.sea, plop: true }, at);
    }
  }

  /** White water shooting up and falling back. */
  spray(at: THREE.Vector3, n = 16, speed = 4.5, size = 0.09): void {
    const m = mat(FOAM, { roughness: 0.4, flatShading: true });
    for (let i = 0; i < n; i++) {
      const vel = randomDir(0.85).multiplyScalar(speed * rnd(0.45, 1));
      vel.y *= 1.4;
      const s = size * rnd(0.6, 1.5);
      this.add({ obj: new THREE.Mesh(DROP, m), vel, spin: new THREE.Vector3(), life: 2, s0: s, s1: s * 0.5, gravity: 12, drag: 0.2, fade: 0, floor: this.sea - 0.05, plop: false }, at);
    }
  }

  /** A foam ring spreading on the water. */
  ring(at: THREE.Vector3, radius: number, life = 1.1): void {
    const m = new THREE.MeshStandardMaterial({ color: FOAM, roughness: 0.6, transparent: true, opacity: 0.9, depthWrite: false });
    this.add({ obj: new THREE.Mesh(RING, m), vel: new THREE.Vector3(), spin: new THREE.Vector3(), life, s0: radius * 0.3, s1: radius, gravity: 0, drag: 0, fade: 0.9, floor: -Infinity, plop: false }, at);
  }

  /** Splash of something falling into the water. */
  splash(at: THREE.Vector3, size = 1): void {
    const p = new THREE.Vector3(at.x, this.sea + 0.03, at.z);
    this.spray(p, Math.round(10 + 10 * size), 3 + 2.5 * size, 0.06 + 0.05 * size);
    this.ring(p, 0.8 * size + 0.3, 1.2);
    this.ring(p, 0.45 * size + 0.2, 0.8);
  }

  /** Glowing sparks bursting out in all directions, slowly sinking and fading (fireworks). */
  sparks(at: THREE.Vector3, o: SparkOpts = {}): void {
    const { n = 40, colors = ['#fff1b8'], size = 0.12, speed = 8, life = 1.6, gravity = 2.5 } = o;
    for (let i = 0; i < n; i++) {
      const m = new THREE.MeshBasicMaterial({ color: colors[i % colors.length], transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const vel = randomDir(0).multiplyScalar(speed * rnd(0.75, 1));
      const s = size * rnd(0.7, 1.3);
      this.add({ obj: new THREE.Mesh(DROP, m), vel, spin: new THREE.Vector3(), life: life * rnd(0.8, 1.2), s0: s, s1: s * 0.5, gravity, drag: 1.2, fade: 1, floor: -Infinity, plop: false }, at);
    }
  }

  /** Bright flash of a shot or an explosion. */
  flash(at: THREE.Vector3, size: number, color = '#fff1b8', life = 0.22): void {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.add({ obj: new THREE.Mesh(PUFF, m), vel: new THREE.Vector3(), spin: new THREE.Vector3(), life, s0: size * 0.35, s1: size, gravity: 0, drag: 0, fade: 1, floor: -Infinity, plop: false }, at);
  }

  clear(): void {
    for (let i = this.parts.length - 1; i >= 0; i--) this.kill(i);
  }
}
