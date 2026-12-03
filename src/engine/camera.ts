import * as THREE from 'three';
import { clamp } from './tween';

export interface Shot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
}

const FOLLOW_OFFSET = new THREE.Vector3(0, 9, 11);

/** Third-person follow camera with smooth blends to scripted shots. */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  zoom = 1;
  private pos = new THREE.Vector3(0, 30, 60);
  private look = new THREE.Vector3();
  private target: THREE.Vector3 | null = null;
  private shotFn: (() => Shot) | null = null;
  private lambda = 3.5;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.3, 4000);
  }

  get aspect(): number {
    return this.camera.aspect;
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Larger distance in portrait so the scene stays readable on an upright iPad. */
  private portraitFactor(): number {
    return this.camera.aspect < 1 ? clamp(1.15 / this.camera.aspect, 1, 1.6) : 1;
  }

  follow(target: THREE.Vector3, snap = false): void {
    this.target = target;
    this.shotFn = null;
    this.lambda = 3.5;
    if (snap) this.snapNow();
  }

  /** Static or dynamic shot; pass null to go back to following. */
  setShot(shot: Shot | (() => Shot) | null, snap = false, lambda = 2.2): void {
    this.shotFn = shot === null ? null : typeof shot === 'function' ? shot : () => shot;
    this.lambda = shot === null ? 3.5 : lambda;
    if (snap) this.snapNow();
  }

  get inShot(): boolean {
    return this.shotFn !== null;
  }

  private desired(): Shot {
    if (this.shotFn) return this.shotFn();
    const t = this.target ?? new THREE.Vector3();
    const off = FOLLOW_OFFSET.clone().multiplyScalar(this.zoom * this.portraitFactor());
    return { pos: t.clone().add(off), look: t.clone().add(new THREE.Vector3(0, 1.1, 0)) };
  }

  snapNow(): void {
    const d = this.desired();
    this.pos.copy(d.pos);
    this.look.copy(d.look);
    this.apply();
  }

  update(dt: number): void {
    const d = this.desired();
    const k = 1 - Math.exp(-this.lambda * dt);
    this.pos.lerp(d.pos, k);
    this.look.lerp(d.look, k);
    this.apply();
  }

  private apply(): void {
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  addZoom(factor: number): void {
    this.zoom = clamp(this.zoom * factor, 0.55, 1.7);
  }

  /** Horizontal viewing direction (for WASD movement relative to the camera). */
  yaw(): number {
    return Math.atan2(this.look.x - this.pos.x, this.look.z - this.pos.z);
  }

  /** Shot from the south looking at `center`, far enough away that `width` units fit on screen. */
  fitWidth(center: THREE.Vector3, width: number, pitchDeg = 34, minDist = 10): Shot {
    const half = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const dist = Math.max(minDist, width / 2 / (Math.tan(half) * Math.min(this.camera.aspect, 2.2)));
    const p = THREE.MathUtils.degToRad(pitchDeg);
    const pos = center.clone().add(new THREE.Vector3(0, Math.sin(p) * dist, Math.cos(p) * dist));
    return { pos, look: center.clone() };
  }
}
