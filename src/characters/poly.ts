import * as THREE from 'three';
import type { CharacterRig } from '../engine/player';
import { tween, ease } from '../engine/tween';
import { aimEye, ball, capsule, mat, mesh, pivot } from './parts';
import { makeSabre } from './sabre';

const SKIN = '#6dbb7b';
const BELLY = '#bde6a6';
const DARK = '#3d7a4a';

type Action = { kind: 'celebrate' | 'headshake' | 'scared' | 'nod' | 'shrug' | 'throw' | 'lunge' | 'parry' | 'wobble' | 'hit'; t: number; dur: number };

/** Where Poly's sabre is: not yet won, tucked into his belt, or drawn. */
export type SabreAt = 'none' | 'belt' | 'hand';

/** Poly, the one-eyed hero (procedural low-poly model with procedural animation). */
export class Poly implements CharacterRig {
  readonly root = new THREE.Group();
  /** Point on the right shoulder where Pi sits. */
  readonly shoulder: THREE.Object3D;
  readonly head: THREE.Object3D;
  talking = false;
  lookTarget: THREE.Vector3 | null = null;
  /** En garde: the drawn sabre raised towards the opponent (the plank duel). */
  guard = false;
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
  /** His right hand: holds the sabre when drawn, or a dart before a throw. */
  readonly grip: THREE.Group;
  readonly sabre = makeSabre(0.85);
  private belt: THREE.Group;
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
    // the sabre's +y leaves the fist WRIST radians ahead of the arm (set per frame in update)
    this.grip = pivot(0, -0.68, 0.06);
    this.armR.add(this.grip);
    // tucked into the belt on his left hip, hilt forward, point down and back
    this.belt = pivot(-0.6, 0.86, 0.22);
    this.belt.rotation.set(Math.PI + 0.75, 0, -0.2);
    this.torso.add(this.belt);
    this.setSabre('none');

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

  setSabre(at: SabreAt): void {
    this.sabre.visible = at !== 'none';
    (at === 'hand' ? this.grip : this.belt).add(this.sabre);
  }

  /** World position of his right hand (where a thrown dart leaves). */
  handPos(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.grip.getWorldPosition(out);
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

  /** Dart throw: wind up past the eye, snap forward; the dart leaves at about 0.36 s. */
  throw(): Promise<void> {
    return this.play('throw', 0.75);
  }

  lunge(): Promise<void> {
    return this.play('lunge', 0.7);
  }

  parry(): Promise<void> {
    return this.play('parry', 0.6);
  }

  /** Arms flailing, losing his balance (on the plank). */
  wobble(): Promise<void> {
    return this.play('wobble', 1.6);
  }

  hit(): Promise<void> {
    return this.play('hit', 0.8);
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
    let roll = 0;
    let step = 0;
    let legLx: number | null = null;
    let legRx: number | null = null;
    let wrist = 1.0;
    if (this.guard) {
      armRx = -1.0 + Math.sin(time * 2.3) * 0.04;
      armRz = 0.35;
      wrist = 0.9;
      armLx = 0.35;
      armLz = -0.75;
    }
    const L = THREE.MathUtils.lerp;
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
        case 'throw': {
          // aim (0…0.3), wind up (…0.45), snap forward (…0.55), follow through and back
          const aim = THREE.MathUtils.smoothstep(k, 0, 0.3);
          const wind = THREE.MathUtils.smoothstep(k, 0.3, 0.45);
          const snap = THREE.MathUtils.smoothstep(k, 0.45, 0.55);
          const back = THREE.MathUtils.smoothstep(k, 0.7, 1);
          armRx = (-1.5 * aim - 0.9 * wind + 1.4 * snap) * (1 - back);
          armRz = 0.28 - 0.18 * aim * (1 - back);
          wrist = L(wrist, 0, aim * (1 - back));
          lean += (0.12 * snap - 0.05 * wind) * (1 - back);
          browY = 0.44;
          browRot = Math.PI / 2 + 0.12 * aim * (1 - back);
          break;
        }
        case 'lunge': {
          const thrust = k < 0.35 ? ease.out(k / 0.35) : 1 - ease.inOut((k - 0.35) / 0.65);
          armRx = L(armRx, -1.5, thrust);
          armRz = L(armRz, 0.15, thrust);
          wrist = L(wrist, 0, thrust);
          armLx = L(armLx, 0.6, thrust);
          armLz = L(armLz, -1.3, thrust);
          lean += 0.3 * thrust;
          step = 0.4 * thrust;
          legRx = -0.55 * thrust;
          legLx = 0.4 * thrust;
          browY = 0.44;
          break;
        }
        case 'parry': {
          // snap the blade upright and sweep it across the body
          const up = Math.min(1, k * 5, (1 - k) * 4);
          const sweep = THREE.MathUtils.smoothstep(k, 0.1, 0.45);
          armRx = L(armRx, -1.15, up);
          armRz = L(armRz, 0.55 - 0.9 * sweep, up);
          wrist = L(wrist, 1.25, up);
          turn = -0.25 * sweep * up;
          break;
        }
        case 'wobble': {
          const fade = Math.min(1, (1 - k) * 4);
          const sway = Math.sin(a.t * 9) * fade;
          roll = 0.28 * sway;
          armLz = -0.28 - 1.3 * fade - 0.35 * Math.sin(a.t * 14);
          armRz = 0.28 + 1.3 * fade + 0.35 * Math.sin(a.t * 14 + 1);
          armLx = armRx = -0.3 * fade;
          browY = 0.57;
          break;
        }
        case 'hit': {
          const h = Math.sin(k * Math.PI);
          lean -= 0.35 * h;
          step = -0.3 * h;
          armLz = -0.28 - 0.6 * h;
          armRz = 0.28 + 0.6 * h;
          browY = 0.57;
          break;
        }
      }
    }

    this.armL.rotation.set(armLx, 0, armLz);
    this.armR.rotation.set(armRx, 0, armRz);
    this.grip.rotation.x = Math.PI - wrist;
    if (legLx !== null) this.legL.rotation.x = legLx;
    if (legRx !== null) this.legR.rotation.x = legRx;
    this.inner.position.y = lift;
    this.inner.position.z = step;
    this.torso.rotation.set(lean, turn, roll);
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
