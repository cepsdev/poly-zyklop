import * as THREE from 'three';
import { clamp, wrapAngle } from './tween';

export interface Shot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
}

/** The follow camera starts 9 up and 11 back (south) from Poly: about 14.2 away at a 39° tilt. */
const FOLLOW_DIST = Math.hypot(9, 11);
const FOLLOW_PITCH = Math.atan2(9, 11);
const PITCH_MIN = 0.38;
const PITCH_MAX = 1.05;

/** Third-person follow camera with smooth blends to scripted shots. The player can turn it around Poly. */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  zoom = 1;
  /** Where the follow camera stands around Poly: 0 = south of him looking north, π/2 = east of him looking west. */
  orbitYaw = 0;
  orbitPitch = FOLLOW_PITCH;
  /** Ground height, so the follow camera stays out of hills and keeps Poly in sight over a ridge. */
  ground: ((x: number, z: number) => number) | null = null;
  private pos = new THREE.Vector3(0, 30, 60);
  private look = new THREE.Vector3();
  private target: THREE.Vector3 | null = null;
  private shotFn: (() => Shot) | null = null;
  private lambda = 3.5;
  /** Seconds left of the way from the follow view into a shot (until the camera has got there). */
  private entering = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly sph = new THREE.Spherical();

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
    this.entering = 0;
    if (snap) this.snapNow();
  }

  /** Static or dynamic shot; pass null to go back to following. */
  setShot(shot: Shot | (() => Shot) | null, snap = false, lambda = 2.2): void {
    this.entering = shot !== null && !snap && (!this.shotFn || this.entering > 0) ? 2.5 : 0;
    this.shotFn = shot === null ? null : typeof shot === 'function' ? shot : () => shot;
    this.lambda = shot === null ? 3.5 : lambda;
    if (snap) this.snapNow();
  }

  get inShot(): boolean {
    return this.shotFn !== null;
  }

  /** A scripted shot has the camera and it has arrived there (not merely on its way from wherever Poly was watched from). */
  get framed(): boolean {
    return this.shotFn !== null && this.entering <= 0;
  }

  private desired(): Shot {
    if (this.shotFn) return this.shotFn();
    const t = this.target ?? new THREE.Vector3();
    const dist = FOLLOW_DIST * this.zoom * this.portraitFactor();
    const h = Math.cos(this.orbitPitch) * dist;
    const look = new THREE.Vector3(t.x, t.y + 1.1, t.z);
    const pos = new THREE.Vector3(t.x + Math.sin(this.orbitYaw) * h, t.y + Math.sin(this.orbitPitch) * dist, t.z + Math.cos(this.orbitYaw) * h);
    this.keepAboveGround(pos, look);
    return { pos, look };
  }

  snapNow(): void {
    const d = this.desired();
    this.pos.copy(d.pos);
    this.look.copy(d.look);
    this.entering = 0;
    this.apply();
  }

  update(dt: number): void {
    const d = this.desired();
    const k = 1 - Math.exp(-this.lambda * dt);
    // a big change of direction swings round the look point instead of cutting across it (or over Poly's head)
    const cx = this.pos.x - d.look.x;
    const cz = this.pos.z - d.look.z;
    const tx = d.pos.x - d.look.x;
    const tz = d.pos.z - d.look.z;
    const hc = Math.hypot(cx, cz);
    const ht = Math.hypot(tx, tz);
    const a0 = Math.atan2(cx, cz);
    const da = wrapAngle(Math.atan2(tx, tz) - a0);
    const w =
      THREE.MathUtils.smoothstep(Math.abs(da), 0.9, 1.75) *
      clamp(Math.min(hc, ht) / 2, 0, 1) *
      clamp((45 - Math.max(hc, ht)) / 15, 0, 1);
    this.pos.lerp(d.pos, k);
    if (w > 0) {
      const a = a0 + da * k;
      const h = hc + (ht - hc) * k;
      this.tmp.set(d.look.x + Math.sin(a) * h, this.pos.y, d.look.z + Math.cos(a) * h);
      this.pos.lerp(this.tmp, w);
    }
    this.look.lerp(d.look, k);
    if (!this.shotFn) this.keepAboveGround(this.pos, this.look);
    if (this.entering > 0) this.entering = this.pos.distanceToSquared(d.pos) < 0.36 ? 0 : this.entering - dt;
    this.apply();
  }

  private apply(): void {
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  addZoom(factor: number): void {
    this.zoom = clamp(this.zoom * factor, 0.55, 1.7);
  }

  /** Turns the follow camera round Poly (drag or keys); the camera moves at once, so the view turns under the finger. */
  orbit(dYaw: number, dPitch: number): void {
    const pitch = clamp(this.orbitPitch + dPitch, PITCH_MIN, PITCH_MAX);
    const dp = pitch - this.orbitPitch;
    this.orbitPitch = pitch;
    this.orbitYaw = wrapAngle(this.orbitYaw + dYaw);
    if (this.shotFn) return;
    this.sph.setFromVector3(this.tmp.subVectors(this.pos, this.look));
    this.sph.theta += dYaw;
    this.sph.phi = clamp(this.sph.phi - dp, 0.1, Math.PI / 2 - 0.05);
    this.pos.copy(this.look).add(this.tmp.setFromSpherical(this.sph));
  }

  /** Lifts a follow-camera position out of the ground and over any ridge between it and Poly. */
  private keepAboveGround(p: THREE.Vector3, look: THREE.Vector3): void {
    const g = this.ground;
    if (!g) return;
    let min = Math.max(0, g(p.x, p.z)) + 1.5;
    for (const s of [0.3, 0.55, 0.8]) {
      const gy = Math.max(0, g(look.x + (p.x - look.x) * s, look.z + (p.z - look.z) * s)) + 0.4;
      if (gy > look.y) min = Math.max(min, look.y + (gy - look.y) / s);
    }
    if (p.y < min) p.y = min;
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
