import * as THREE from 'three';
import type { NavGrid, Vec2 } from './nav';
import { damp, dampAngle, wrapAngle } from './tween';
import { audio } from '../audio';

/** Visual character driven by a controller. Models face +z at rotation 0. */
export interface CharacterRig {
  root: THREE.Group;
  /** 0 = standing, 1 = full walking speed. */
  setWalk(amount: number): void;
  update(dt: number, time: number): void;
}

export interface Ground {
  nav: NavGrid;
  groundHeight(x: number, z: number): number;
  isWood(x: number, z: number): boolean;
}

export class Player {
  readonly pos = new THREE.Vector3();
  heading = Math.PI;
  speed = 4.8;
  controls = true;
  private path: Vec2[] = [];
  private walkDone: ((ok: boolean) => void) | null = null;
  private faceTarget: number | null = null;
  private stepTimer = 0;
  private walkAmount = 0;
  private pathSpeed = 4.8;

  constructor(
    readonly rig: CharacterRig,
    private ground: Ground,
  ) {}

  get moving(): boolean {
    return this.walkAmount > 0.15;
  }

  get busyWalking(): boolean {
    return this.path.length > 0;
  }

  teleport(x: number, z: number, heading?: number): void {
    this.cancel();
    this.pos.set(x, this.ground.groundHeight(x, z), z);
    if (heading !== undefined) this.heading = heading;
    this.syncRig();
  }

  /** Walk along the nav grid. Resolves true on arrival, false if interrupted or unreachable. */
  walkTo(x: number, z: number, speed = this.speed): Promise<boolean> {
    const path = this.ground.nav.findPath({ x: this.pos.x, z: this.pos.z }, { x, z });
    if (!path) return Promise.resolve(false);
    return this.walkPath(path, speed);
  }

  /** Follow waypoints directly (scripted moves, e.g. along the pier). */
  walkPath(points: Vec2[], speed = this.speed): Promise<boolean> {
    this.cancel();
    this.path = points.map((p) => ({ ...p }));
    this.pathSpeed = speed;
    this.faceTarget = null;
    return new Promise((resolve) => {
      this.walkDone = resolve;
      if (!this.path.length) this.finish(true);
    });
  }

  cancel(): void {
    this.path = [];
    this.finish(false);
  }

  private finish(ok: boolean): void {
    const done = this.walkDone;
    this.walkDone = null;
    done?.(ok);
  }

  face(x: number, z: number): void {
    const dx = x - this.pos.x;
    const dz = z - this.pos.z;
    if (dx * dx + dz * dz < 1e-4) return;
    this.faceTarget = Math.atan2(dx, dz);
  }

  faceAngle(a: number): void {
    this.faceTarget = a;
  }

  update(dt: number, axis: { x: number; y: number }, camYaw: number): void {
    let moved = 0;
    const manual = this.controls && (axis.x !== 0 || axis.y !== 0);
    if (manual) {
      if (this.path.length) this.cancel();
      const fx = Math.sin(camYaw);
      const fz = Math.cos(camYaw);
      const mx = fx * axis.y - fz * axis.x;
      const mz = fz * axis.y + fx * axis.x;
      const step = this.speed * dt;
      const nx = this.pos.x + mx * step;
      const nz = this.pos.z + mz * step;
      const nav = this.ground.nav;
      if (nav.isWalkable(nx, nz)) {
        this.pos.x = nx;
        this.pos.z = nz;
      } else if (nav.isWalkable(nx, this.pos.z)) {
        this.pos.x = nx;
      } else if (nav.isWalkable(this.pos.x, nz)) {
        this.pos.z = nz;
      }
      this.heading = dampAngle(this.heading, Math.atan2(mx, mz), 12, dt);
      this.faceTarget = null;
      moved = 1;
    } else if (this.path.length) {
      let remaining = this.pathSpeed * dt;
      while (remaining > 0 && this.path.length) {
        const wp = this.path[0];
        const dx = wp.x - this.pos.x;
        const dz = wp.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        if (d <= remaining) {
          this.pos.x = wp.x;
          this.pos.z = wp.z;
          remaining -= d;
          this.path.shift();
        } else {
          this.pos.x += (dx / d) * remaining;
          this.pos.z += (dz / d) * remaining;
          remaining = 0;
        }
        if (d > 0.05) this.heading = dampAngle(this.heading, Math.atan2(dx, dz), 12, dt);
      }
      moved = this.pathSpeed / this.speed;
      if (!this.path.length) this.finish(true);
    }

    if (this.faceTarget !== null) {
      this.heading = dampAngle(this.heading, this.faceTarget, 9, dt);
      if (Math.abs(wrapAngle(this.faceTarget - this.heading)) < 0.01) this.faceTarget = null;
    }

    this.walkAmount = damp(this.walkAmount, moved, 14, dt);
    const gy = this.ground.groundHeight(this.pos.x, this.pos.z);
    this.pos.y = damp(this.pos.y, gy, 14, dt);

    if (moved > 0) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.34 / Math.max(0.6, moved);
        if (this.ground.isWood(this.pos.x, this.pos.z)) audio.plank();
        else audio.step();
      }
    } else this.stepTimer = 0.1;

    this.syncRig();
  }

  private syncRig(): void {
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.heading;
    this.rig.setWalk(Math.min(1, this.walkAmount));
  }
}
