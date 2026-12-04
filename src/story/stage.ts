import * as THREE from 'three';
import type { Game } from '../engine/game';
import type { Shot } from '../engine/camera';
import type { UI } from '../ui/ui';
import type { Speaker } from '../ui/dialog';
import { loc, type Loc } from '../loc';

export interface P {
  x: number;
  z: number;
}

export interface ShotOpts {
  /** Direction from the subjects to the camera: 0 = camera south of them, π/2 = east, π = north. */
  yaw?: number;
  dist?: number;
  /** Camera height above the look point. */
  height?: number;
  /** Look point height above the highest subject's ground. */
  lookY?: number;
  /** Width (world units, centred on the subjects) that must stay in frame: on narrow screens the camera backs off. */
  width?: number;
}

/** Facing from `from` towards `to`, turned up to 0.6 rad towards a camera at `yaw`, like actors "cheating out" on a stage. */
export function cheatOut(from: P, to: P, yaw: number): number {
  const a = Math.atan2(to.x - from.x, to.z - from.z);
  const d = Math.atan2(Math.sin(yaw - a), Math.cos(yaw - a));
  return a + Math.sign(d) * Math.min(Math.abs(d), 0.6);
}

/** Shared helpers for story scenes: talking, camera framing and fades. */
export class Stage {
  constructor(
    readonly game: Game,
    readonly ui: UI,
  ) {}

  async say(who: Speaker, de: string, en: string): Promise<void> {
    await this.ui.dialog.say(who, loc(de, en));
  }

  ask(who: Speaker, de: string, en: string, choices: Loc[]): Promise<number> {
    return this.ui.dialog.say(who, loc(de, en), { choices });
  }

  /** Camera framing the given points from direction `yaw` (further away on upright screens). */
  shotOf(pts: P[], o: ShotOpts = {}): Shot {
    const { world, cam } = this.game;
    const n = pts.length;
    const c = pts.reduce((a, p) => ({ x: a.x + p.x / n, z: a.z + p.z / n }), { x: 0, z: 0 });
    const spread = Math.max(0, ...pts.map((p) => Math.hypot(p.x - c.x, p.z - c.z)));
    const portrait = cam.aspect < 1 ? 1.35 : 1;
    const yaw = o.yaw ?? 0;
    const base = ((o.dist ?? 6.5) + spread * 1.3) * portrait;
    const halfTan = Math.tan(THREE.MathUtils.degToRad(cam.camera.fov / 2)) * cam.aspect;
    const fit = o.width ? Math.max(1, o.width / 2 / halfTan / base) : 1;
    const dist = base * fit;
    const ground = Math.max(...pts.map((p) => world.groundHeight(p.x, p.z)));
    const look = new THREE.Vector3(c.x, ground + (o.lookY ?? 0.8), c.z);
    const pos = new THREE.Vector3(c.x + Math.sin(yaw) * dist, look.y + (o.height ?? 2.6) * portrait * fit, c.z + Math.cos(yaw) * dist);
    return { pos, look };
  }

  shot(pts: P[], o: ShotOpts = {}, snap = false, lambda = 2.2): void {
    this.game.cam.setShot(this.shotOf(pts, o), snap, lambda);
  }

  /**
   * Side-on two-shot of Poly and `other`, from the southern side (where the follow camera is).
   * Poly cheats out towards the camera so his face stays visible. Returns the camera yaw.
   */
  sideShot(other: P, o: ShotOpts = {}): number {
    const { player } = this.game;
    const p = { x: player.pos.x, z: player.pos.z };
    let nx = p.z - other.z;
    let nz = other.x - p.x;
    if (nz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const yaw = Math.atan2(nx, nz);
    player.faceAngle(cheatOut(p, other, yaw));
    this.shot([p, other], { yaw, ...o });
    return yaw;
  }

  /** Back to the follow camera. */
  follow(snap = false): void {
    this.game.cam.setShot(null);
    this.game.cam.follow(this.game.player.pos, snap);
  }

  /** Fade to black, run `fn`, fade back in. */
  async cut(fn: () => void | Promise<void>, out = 0.45, back = 0.5): Promise<void> {
    await this.ui.fade.to(1, out);
    await fn();
    await this.ui.fade.to(0, back);
  }

  /** Poly (and optionally Tortuga) look at each other or at a point; null releases the gaze. */
  gaze(poly: THREE.Vector3 | null, tortuga: THREE.Vector3 | null = null): void {
    this.game.poly.lookTarget = poly;
    this.game.world.tortuga.lookTarget = tortuga;
    if (!tortuga) this.game.world.tortuga.faceYaw = null;
  }

  /** World position of Poly's eye height (for gazes). */
  polyHead(): THREE.Vector3 {
    const p = this.game.player.pos;
    return new THREE.Vector3(p.x, p.y + 1.7, p.z);
  }
}
