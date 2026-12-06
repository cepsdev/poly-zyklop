import * as THREE from 'three';
import type { World } from '../world';
import { terrainHeight } from '../terrain';
import { lifeTime } from './kit';
import { Splashes } from './splashes';
import { Fish } from './fish';
import { Gulls } from './gulls';
import { Crabs } from './crabs';
import { Lagoon } from './lagoon';
import { Dolphins } from './dolphins';

/** A raft or ship whose speed and heading the creatures follow (dolphins race it, gulls ride along). */
export interface Vessel {
  readonly obj: THREE.Object3D;
  /** Length compared with the raft: escort positions scale with it. */
  readonly size: number;
  /** Fish don't jump closer than this. */
  readonly radius: number;
  readonly pos: THREE.Vector3;
  /** Smoothed velocity (horizontal). */
  readonly vel: THREE.Vector3;
  /** Bow direction (horizontal, unit). */
  readonly fwd: THREE.Vector3;
  speed: number;
  /** Shown and afloat. */
  shown: boolean;
  /** Sailing, or stopped only for a while (a puzzle on the way); escorts stay with it. */
  underway: boolean;
  /** Seconds it has been (nearly) still. */
  still: number;
  readonly prev: THREE.Vector3;
  primed: boolean;
}

/** What the creatures know about the world around them. */
export interface LifeContext {
  readonly world: World;
  readonly camera: THREE.PerspectiveCamera | null;
  /** Camera position. */
  readonly cam: THREE.Vector3;
  readonly poly: THREE.Vector3 | null;
  /** Parrots flying about (gulls keep away from them). */
  readonly birds: THREE.Object3D[];
  /** A conversation or cut-scene is running: fewer surprises. */
  readonly calm: boolean;
  readonly splashes: Splashes;
  readonly vessels: Vessel[];
  /** The vessel under way nearest the camera (within 120 m), escorted by gulls and dolphins. */
  readonly voyager: Vessel | null;
  /** Clear water at (x, z): deeper than `depth`, no deck or pier, `clear` metres from Poly and off ships. */
  openWater(x: number, z: number, depth: number, clear: number): boolean;
  vesselOf(obj: THREE.Object3D): Vessel | null;
}

function shown(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/**
 * Sea and sky life on and around the islands: jumping fish, gulls, crabs, the reef lagoon's fish and ray, and dolphins
 * racing the ships. Nothing here can be clicked or stands in the way; all of it is instanced (about ten draw calls).
 */
export class Life implements LifeContext {
  readonly group = new THREE.Group();
  camera: THREE.PerspectiveCamera | null = null;
  readonly cam = new THREE.Vector3();
  poly: THREE.Vector3 | null = null;
  birds: THREE.Object3D[] = [];
  calm = false;
  readonly splashes = new Splashes();
  readonly vessels: Vessel[];
  voyager: Vessel | null = null;
  readonly fish: Fish;
  readonly gulls: Gulls;
  readonly crabs: Crabs;
  readonly lagoon: Lagoon;
  readonly dolphins: Dolphins;
  private readonly tmp = new THREE.Vector3();

  constructor(readonly world: World) {
    this.group.name = 'life';
    const vessel = (obj: THREE.Object3D, size: number, radius: number): Vessel => ({
      obj,
      size,
      radius,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      fwd: new THREE.Vector3(0, 0, 1),
      speed: 0,
      shown: false,
      underway: false,
      still: 0,
      prev: new THREE.Vector3(),
      primed: false,
    });
    this.vessels = [vessel(world.raft.group, 1, 3), vessel(world.riff.ship, 1.8, 7), vessel(world.hafen.minusDrei, 2, 7), vessel(world.ship, 2.4, 9)];
    this.fish = new Fish(this);
    this.gulls = new Gulls(this);
    this.crabs = new Crabs(this);
    this.lagoon = new Lagoon(this);
    this.dolphins = new Dolphins(this);
    this.group.add(this.splashes.group, this.fish.mesh, this.gulls.group, this.crabs.group, this.lagoon.group, this.dolphins.mesh);
    world.group.add(this.group);
  }

  vesselOf(obj: THREE.Object3D): Vessel | null {
    return this.vessels.find((v) => v.obj === obj) ?? null;
  }

  openWater(x: number, z: number, depth: number, clear: number): boolean {
    if (terrainHeight(x, z) > -depth || this.world.groundHeight(x, z) > -0.8) return false;
    const p = this.poly;
    if (p && (x - p.x) ** 2 + (z - p.z) ** 2 < clear * clear) return false;
    for (const v of this.vessels) if (v.shown && (x - v.pos.x) ** 2 + (z - v.pos.z) ** 2 < v.radius * v.radius) return false;
    const { riff, hafen } = this.world;
    for (const [o, r] of [[hafen.espadon.root, 3], [riff.bell, 1.5]] as const) {
      if (!shown(o)) continue;
      o.getWorldPosition(this.tmp);
      if ((x - this.tmp.x) ** 2 + (z - this.tmp.z) ** 2 < r * r) return false;
    }
    return true;
  }

  update(dt: number, t: number, cam: THREE.Vector3): void {
    lifeTime.value = t;
    this.cam.copy(cam);
    this.trackVessels(dt);
    this.splashes.update(dt, t, cam);
    this.fish.update(dt, t);
    this.gulls.update(dt, t);
    this.crabs.update(dt, t);
    this.lagoon.update(dt, t);
    this.dolphins.update(dt, t);
  }

  private trackVessels(dt: number): void {
    let best: Vessel | null = null;
    let bestD = 120;
    for (const v of this.vessels) {
      v.obj.updateWorldMatrix(true, false);
      const p = v.obj.getWorldPosition(this.tmp);
      v.shown = shown(v.obj) && p.y > -3;
      // first sighting, or moved in a jump (the passing ship starts over in the west)
      if (!v.shown || !v.primed || p.distanceTo(v.prev) > 30 || dt <= 0) {
        v.primed = v.shown;
        v.prev.copy(p);
        v.pos.copy(p);
        v.vel.set(0, 0, 0);
        v.speed = 0;
        v.still = 0;
        if (!v.shown) v.underway = false;
        continue;
      }
      const k = 1 - Math.exp(-dt * 3);
      v.vel.x += ((p.x - v.prev.x) / dt - v.vel.x) * k;
      v.vel.z += ((p.z - v.prev.z) / dt - v.vel.z) * k;
      v.speed = Math.hypot(v.vel.x, v.vel.z);
      v.prev.copy(p);
      v.pos.copy(p);
      v.obj.getWorldDirection(v.fwd);
      v.fwd.y = 0;
      if (v.fwd.lengthSq() < 1e-6) v.fwd.set(0, 0, 1);
      v.fwd.normalize();
      v.still = v.speed < 0.5 ? v.still + dt : 0;
      if (v.speed > 1.5) v.underway = true;
      else if (v.still > 25) v.underway = false;
      const d = Math.hypot(p.x - this.cam.x, p.z - this.cam.z);
      if (v.underway && d < bestD) {
        best = v;
        bestD = d;
      }
    }
    this.voyager = best;
  }
}
