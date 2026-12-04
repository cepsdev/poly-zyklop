import * as THREE from 'three';
import type { CharacterRig } from '../engine/player';
import { tween, ease } from '../engine/tween';
import { aimEye, ball, capsule, mat, mesh, pivot } from './parts';

const SKIN = '#6dbb7b';
const BELLY = '#bde6a6';
const DARK = '#3d7a4a';

type Action = { kind: 'celebrate' | 'headshake' | 'scared' | 'nod' | 'shrug'; t: number; dur: number };

/** Poly, the one-eyed hero (procedural low-poly model with procedural animation). */
export class Poly implements CharacterRig {
  readonly root = new THREE.Group();
  /** Point on the right shoulder where Pi sits. */
  readonly shoulder: THREE.Object3D;
  readonly head: THREE.Object3D;
  talking = false;
  lookTarget: THREE.Vector3 | null = null;
  private inner = new THREE.Group();
  private torso: THREE.Group;
  private eye: THREE.Group;
  private lid: THREE.Mesh;
  private brow: THREE.Mesh;
  private mouth: THREE.Mesh;
  private armL: THREE.Group;
  private armR: THREE.Group;
  private legL: THREE.Group;
  private legR: THREE.Group;
  readonly hat: THREE.Group;
  private walk = 0;
  private phase = 0;
  private blinkIn = 2;
  private blinkT = -1;
  private action: Action | null = null;
  private idleLook = { x: 0, y: 0, t: 0 };

  constructor() {
    const skin = mat(SKIN);
    const dark = mat(DARK);
    this.root.name = 'poly';
    this.root.add(this.inner);

    // legs
    const leg = () => {
      const p = pivot(0, 0.56, 0);
      p.add(capsule(0.15, 0.26, skin, 0, -0.24, 0));
      p.add(ball(0.2, skin, 0, -0.5, 0.08, 1, 0.55, 1.35, 14));
      return p;
    };
    this.legL = leg();
    this.legR = leg();
    this.legL.position.x = -0.28;
    this.legR.position.x = 0.28;
    this.inner.add(this.legL, this.legR);

    this.torso = new THREE.Group();
    this.inner.add(this.torso);
    this.torso.add(ball(0.72, skin, 0, 1.22, 0, 1, 1.22, 0.92, 28));
    this.torso.add(ball(0.5, mat(BELLY), 0, 0.84, 0.3, 1, 0.9, 0.72, 20));

    // loincloth
    const cloth = mesh(new THREE.CylinderGeometry(0.6, 0.72, 0.36, 9, 1, true), mat('#8b5a2b', { side: THREE.DoubleSide, flatShading: true }), 0, 0.6, 0);
    this.torso.add(cloth);
    this.torso.add(mesh(new THREE.TorusGeometry(0.6, 0.05, 6, 18), mat('#5b3a1a'), 0, 0.77, 0)).rotation.x = Math.PI / 2;

    // eye
    this.head = pivot(0, 1.62, 0.5);
    this.torso.add(this.head);
    const sclera = ball(0.34, mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.12, roughness: 0.4 }), 0, 0, 0, 1, 1, 1, 24);
    this.head.add(sclera);
    this.eye = pivot(0, 0, 0);
    this.eye.add(ball(0.19, mat('#3f8fe0', { roughness: 0.4 }), 0, 0, 0.27, 1, 1, 0.5, 18));
    this.eye.add(ball(0.1, mat('#101018', { roughness: 0.3 }), 0, 0, 0.33, 1, 1, 0.45, 14));
    this.eye.add(ball(0.04, mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.8 }), 0.06, 0.07, 0.36, 1, 1, 1, 8));
    this.head.add(this.eye);
    this.lid = mesh(new THREE.SphereGeometry(0.41, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    this.lid.rotation.x = -0.7;
    this.head.add(this.lid);
    this.brow = capsule(0.065, 0.42, dark, 0, 0.48, 0.06);
    this.brow.rotation.z = Math.PI / 2;
    this.head.add(this.brow);

    // horn and ears
    const horn = mesh(new THREE.ConeGeometry(0.12, 0.42, 10), mat('#f3e9cf'), 0, 2.33, 0.02);
    horn.rotation.x = -0.12;
    this.torso.add(horn);
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.ConeGeometry(0.12, 0.36, 8), skin, s * 0.76, 1.62, -0.05);
      ear.rotation.z = -s * (Math.PI / 2 + 0.35);
      this.torso.add(ear);
    }

    // mouth with one tooth
    this.mouth = ball(0.5, mat('#5a1f24', { roughness: 0.6 }), 0, 1.13, 0.6, 0.34, 0.12, 0.12, 16);
    this.torso.add(this.mouth);
    this.torso.add(mesh(new THREE.BoxGeometry(0.08, 0.1, 0.05), mat('#fffbea'), 0.09, 1.17, 0.67));

    // arms
    const arm = (s: number) => {
      const p = pivot(s * 0.66, 1.45, 0);
      const a = capsule(0.12, 0.48, skin, 0, -0.33, 0);
      p.add(a);
      p.add(ball(0.16, skin, 0, -0.68, 0.02, 1, 1, 1, 14));
      p.rotation.z = s * 0.28;
      return p;
    };
    this.armL = arm(-1);
    this.armR = arm(1);
    this.torso.add(this.armL, this.armR);

    // tricorn hat (worn after the chest is opened)
    this.hat = pivot(0, 2.06, -0.04);
    const hatMat = mat('#2a2019', { flatShading: true });
    const brim = mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.07, 3), hatMat);
    this.hat.add(brim);
    this.hat.add(mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.34, 12), hatMat, 0, 0.19, 0));
    this.hat.add(mesh(new THREE.CylinderGeometry(0.425, 0.425, 0.06, 12), mat('#d9a93a', { metalness: 0.3, roughness: 0.4 }), 0, 0.06, 0));
    this.hat.add(ball(0.08, mat('#ffffff'), 0, 0.2, 0.38, 1, 1, 0.6, 10));
    this.hat.rotation.x = -0.1;
    this.hat.visible = false;
    this.torso.add(this.hat);

    this.shoulder = pivot(0.5, 1.78, -0.05);
    this.torso.add(this.shoulder);
  }

  setHat(on: boolean): void {
    this.hat.visible = on;
  }

  setWalk(amount: number): void {
    this.walk = amount;
  }

  private play(kind: Action['kind'], dur: number): Promise<void> {
    this.action = { kind, t: 0, dur };
    return tween(dur, () => {}, ease.linear).then(() => {
      if (this.action?.kind === kind) this.action = null;
    });
  }

  celebrate(): Promise<void> {
    return this.play('celebrate', 1.1);
  }

  headshake(): Promise<void> {
    return this.play('headshake', 0.9);
  }

  scared(): Promise<void> {
    return this.play('scared', 0.9);
  }

  nod(): Promise<void> {
    return this.play('nod', 0.7);
  }

  shrug(): Promise<void> {
    return this.play('shrug', 1.0);
  }

  update(dt: number, time: number): void {
    this.phase += dt * 9.5 * Math.max(0.35, this.walk);
    const w = this.walk;
    const s = Math.sin(this.phase);
    this.legL.rotation.x = s * 0.75 * w;
    this.legR.rotation.x = -s * 0.75 * w;
    let armLx = -s * 0.6 * w + Math.sin(time * 1.3) * 0.04;
    let armRx = s * 0.6 * w - Math.sin(time * 1.3) * 0.04;
    let armLz = -0.28;
    let armRz = 0.28;
    const breathe = Math.sin(time * 2.1) * 0.012;
    let lift = Math.abs(Math.cos(this.phase)) * 0.08 * w;
    let lean = 0.1 * w;
    let turn = 0;
    let browY = 0.48;
    let browRot = Math.PI / 2;

    const a = this.action;
    if (a) {
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      switch (a.kind) {
        case 'celebrate': {
          const jump = Math.sin(Math.min(1, k * 1.6) * Math.PI);
          lift += jump * 0.7;
          armLz = -0.28 - 2.3 * Math.sin(k * Math.PI);
          armRz = 0.28 + 2.3 * Math.sin(k * Math.PI);
          browY = 0.55;
          break;
        }
        case 'headshake':
          turn = Math.sin(k * Math.PI * 4) * 0.35 * (1 - k);
          browRot = Math.PI / 2 + 0.25 * Math.sin(k * Math.PI);
          browY = 0.44;
          break;
        case 'scared':
          lift += Math.sin(Math.min(1, k * 2) * Math.PI) * 0.5;
          lean = -0.25 * Math.sin(k * Math.PI);
          armLz = -0.28 - 1.4 * Math.sin(k * Math.PI);
          armRz = 0.28 + 1.4 * Math.sin(k * Math.PI);
          browY = 0.57;
          break;
        case 'nod':
          lean += Math.sin(k * Math.PI * 2) * 0.15;
          break;
        case 'shrug':
          armLz = -0.28 - 0.9 * Math.sin(k * Math.PI);
          armRz = 0.28 + 0.9 * Math.sin(k * Math.PI);
          armLx = armRx = -0.5 * Math.sin(k * Math.PI);
          break;
      }
    }

    this.armL.rotation.set(armLx, 0, armLz);
    this.armR.rotation.set(armRx, 0, armRz);
    this.inner.position.y = lift;
    this.torso.rotation.set(lean, turn, 0);
    this.torso.scale.set(1 - breathe * 0.5, 1 + breathe, 1 - breathe * 0.5);
    this.brow.position.y += (browY - this.brow.position.y) * Math.min(1, dt * 12);
    this.brow.rotation.z = browRot;

    // mouth
    const open = this.talking ? 0.1 + Math.abs(Math.sin(time * 13)) * 0.16 : 0.12;
    this.mouth.scale.y += (open - this.mouth.scale.y) * Math.min(1, dt * 20);

    // blinking
    this.blinkIn -= dt;
    if (this.blinkIn <= 0 && this.blinkT < 0) {
      this.blinkT = 0;
      this.blinkIn = 2 + Math.random() * 3.5;
    }
    let lidRot = -0.7;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const k = this.blinkT / 0.16;
      lidRot = -0.7 + (1.65 + 0.7) * Math.sin(Math.min(1, k) * Math.PI);
      if (k >= 1) this.blinkT = -1;
    }
    this.lid.rotation.x = lidRot;

    // looking around
    this.idleLook.t -= dt;
    if (this.idleLook.t <= 0) {
      this.idleLook = { x: (Math.random() - 0.5) * 0.4, y: (Math.random() - 0.5) * 0.9, t: 1.5 + Math.random() * 2.5 };
    }
    aimEye(this.eye, this.lookTarget, 0.55, 0.4, dt, this.walk > 0.3 ? { x: 0.1, y: 0 } : this.idleLook);
  }
}
