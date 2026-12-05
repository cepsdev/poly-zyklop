import * as THREE from 'three';
import { tween, ease } from '../engine/tween';
import { ball, mat, mesh, pivot } from './parts';

/** Feathers and quirks: Pi by default; Ip (Pi backwards) swaps the colours, the patch side and his crest. */
export interface ParrotLook {
  name: string;
  body: string;
  wing: string;
  chest: string;
  /** −1: patch over the left eye (Pi), +1: over the right one. */
  patch: -1 | 1;
  /** The crest leans forward over the beak instead of back. */
  crestForward: boolean;
  /** Flies tail first. */
  backwards: boolean;
}

export const PI_LOOK: ParrotLook = { name: 'pi', body: '#e0322b', wing: '#2f6fd6', chest: '#f6c73b', patch: -1, crestForward: false, backwards: false };
export const IP_LOOK: ParrotLook = { name: 'ip', body: '#2f6fd6', wing: '#e0322b', chest: '#7fd34e', patch: 1, crestForward: true, backwards: true };

/** Pi, the know-it-all parrot with an eye patch (he has two eyes, but style matters). */
export class Parrot {
  readonly root = new THREE.Group();
  /** Things he carries (a stolen hat) hang from here, between his feet. */
  readonly claws = new THREE.Group();
  talking = false;
  private inner = new THREE.Group();
  private head: THREE.Group;
  private beakLow: THREE.Mesh;
  private wingL: THREE.Group;
  private wingR: THREE.Group;
  private flying = false;
  private hop = 0;
  private tiltT = 0;
  private tilt = 0;

  constructor(
    private scene: THREE.Scene,
    private look: ParrotLook = PI_LOOK,
  ) {
    const red = mat(look.body);
    const blue = mat(look.wing);
    const yellow = mat(look.chest);
    const ps = look.patch;
    this.root.name = look.name;
    this.root.add(this.inner);
    this.inner.scale.setScalar(1.25);

    const body = ball(0.15, red, 0, 0.22, 0, 1, 1.3, 1.05, 16);
    body.rotation.x = 0.25;
    this.inner.add(body);
    this.inner.add(ball(0.1, yellow, 0, 0.18, 0.08, 1, 1.4, 0.8, 12));

    for (const [i, c] of [blue, red, yellow].entries()) {
      const f = mesh(new THREE.BoxGeometry(0.06, 0.32, 0.02), c, (i - 1) * 0.045, 0.04, -0.17);
      f.rotation.set(0.7, 0, (i - 1) * 0.15);
      this.inner.add(f);
    }

    const wing = (s: number) => {
      const p = pivot(s * 0.13, 0.3, -0.01);
      const w = ball(0.1, blue, s * 0.02, -0.1, -0.01, 0.4, 1.3, 0.95, 10);
      p.add(w);
      p.add(ball(0.06, yellow, s * 0.02, -0.03, 0.04, 0.45, 0.8, 0.8, 8));
      return p;
    };
    this.wingL = wing(-1);
    this.wingR = wing(1);
    this.inner.add(this.wingL, this.wingR);

    this.head = pivot(0, 0.42, 0.04);
    this.inner.add(this.head);
    this.head.add(ball(0.12, red, 0, 0, 0, 1, 1, 1, 16));
    const beak = mesh(new THREE.ConeGeometry(0.045, 0.13, 8), mat('#3b3b3b'), 0, -0.01, 0.14);
    beak.rotation.x = Math.PI / 2 + 0.6;
    this.head.add(beak);
    this.beakLow = mesh(new THREE.ConeGeometry(0.035, 0.07, 8), mat('#555555'), 0, -0.05, 0.1);
    this.beakLow.rotation.x = Math.PI / 2 + 0.3;
    this.head.add(this.beakLow);
    // the open eye
    this.head.add(ball(0.035, mat('#ffffff'), -ps * 0.075, 0.03, 0.08, 1, 1, 1, 10));
    this.head.add(ball(0.018, mat('#111111'), -ps * 0.085, 0.035, 0.105, 1, 1, 1, 8));
    // eye patch over the other one
    const patch = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.015, 12), mat('#141414'), ps * 0.075, 0.03, 0.085);
    patch.rotation.set(Math.PI / 2, 0, ps * 0.75);
    this.head.add(patch);
    const band = mesh(new THREE.TorusGeometry(0.122, 0.008, 4, 24), mat('#141414'));
    band.rotation.set(0.4, -ps * 0.75, -ps * 0.3);
    this.head.add(band);
    // crest
    const cf = look.crestForward ? -1 : 1;
    for (let i = 0; i < 3; i++) {
      const c = mesh(new THREE.ConeGeometry(0.025, 0.12, 6), i === 1 ? yellow : red, 0, 0.12, cf * (-0.03 - i * 0.04));
      c.rotation.x = cf * (-0.5 - i * 0.25);
      this.head.add(c);
    }
    for (const s of [-1, 1]) this.inner.add(ball(0.03, mat('#f0a030'), s * 0.05, 0.02, 0.02, 1, 0.6, 1.4, 8));
    this.claws.position.set(0, 0, 0.02);
    this.inner.add(this.claws);
  }

  perchOn(anchor: THREE.Object3D, y = 0): void {
    anchor.add(this.root);
    this.root.position.set(0, y, 0);
    this.root.rotation.set(0, 0, 0);
  }

  /** Fly along an arc to a (possibly moving) target; optionally perch on an anchor at the end. */
  async flyTo(target: () => THREE.Vector3, duration = 1.5, perch?: THREE.Object3D): Promise<void> {
    this.scene.attach(this.root);
    const from = this.root.position.clone();
    this.flying = true;
    const prev = new THREE.Vector3().copy(from);
    await tween(
      duration,
      (k) => {
        const to = target();
        const p = from.clone().lerp(to, k);
        p.y += Math.sin(k * Math.PI) * Math.max(2, from.distanceTo(to) * 0.25);
        const dx = p.x - prev.x;
        const dz = p.z - prev.z;
        const b = this.look.backwards ? -1 : 1;
        if (dx * dx + dz * dz > 1e-6) this.root.rotation.y = Math.atan2(b * dx, b * dz);
        this.root.position.copy(p);
        prev.copy(p);
      },
      ease.inOut,
    );
    this.flying = false;
    if (perch) {
      perch.attach(this.root);
      this.root.position.set(0, 0, 0);
      this.root.rotation.set(0, 0, 0);
    }
  }

  update(dt: number, time: number): void {
    if (this.flying) {
      const f = Math.sin(time * 26);
      this.wingL.rotation.set(0, 0, -0.6 - f * 0.9);
      this.wingR.rotation.set(0, 0, 0.6 + f * 0.9);
      this.inner.rotation.x = this.look.backwards ? -0.35 : 0.5;
      this.head.rotation.x = this.look.backwards ? 0.25 : -0.4;
      return;
    }
    this.inner.rotation.x = 0;
    this.tiltT -= dt;
    if (this.tiltT <= 0) {
      this.tilt = (Math.random() - 0.5) * 0.9;
      this.tiltT = 1 + Math.random() * 2.5;
      if (Math.random() < 0.25) this.hop = 1;
    }
    this.hop = Math.max(0, this.hop - dt * 4);
    const ruffle = this.hop > 0 ? Math.sin(this.hop * Math.PI * 3) * 0.5 : 0;
    this.wingL.rotation.set(0, 0, -0.08 - ruffle);
    this.wingR.rotation.set(0, 0, 0.08 + ruffle);
    this.inner.position.y = Math.sin(this.hop * Math.PI) * 0.08;
    const talkBob = this.talking ? Math.sin(time * 16) * 0.12 : 0;
    this.head.rotation.z += (this.tilt * (this.talking ? 0.4 : 1) - this.head.rotation.z) * Math.min(1, dt * 6);
    this.head.rotation.x = talkBob;
    this.beakLow.rotation.x = Math.PI / 2 + 0.3 + (this.talking ? Math.abs(Math.sin(time * 15)) * 0.5 : 0);
  }
}
