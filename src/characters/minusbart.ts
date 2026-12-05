import * as THREE from 'three';
import { dampAngle, tween, ease } from '../engine/tween';
import { aimEye, ball, capsule, limb, mat, mesh, pivot } from './parts';
import { makeSabre, makeScabbard } from './sabre';

const COAT = '#a3262a';
const LINING = '#e8c36a';
const GOLD = '#d9a93a';
const SHIRT = '#f3efe6';
const TROUSERS = '#2f3a56';
const BOOT = '#1f1a18';
const SKIN = '#e7b08a';
const NOSE = '#d9826a';
const BEARD = '#211a16';
const HAT = '#2a2019';
const WOOD = '#8a5a2b';

const HIP_Y = 0.95;
/** The coat's body is flatter than it is wide. */
const DEPTH = 0.85;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const rot = <T extends THREE.Object3D>(o: T, x: number, y = 0, z = 0): T => {
  o.rotation.set(x, y, z);
  return o;
};
/** The coat's radius (before flattening) at height y above the hips. */
const COAT_R = [[0.31, 0], [0.37, 0.15], [0.395, 0.32], [0.385, 0.5], [0.345, 0.64], [0.27, 0.76], [0.15, 0.84], [0.11, 0.87]];
function coatR(y: number): number {
  for (let i = 1; i < COAT_R.length; i++) {
    const [r0, y0] = COAT_R[i - 1];
    const [r1, y1] = COAT_R[i];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return COAT_R[COAT_R.length - 1][0];
}
const SABRE_LEN = 0.9;

/** Standing poses of the arms. */
export type MinusPose = 'rest' | 'akimbo' | 'cross' | 'guard' | 'point' | 'up' | 'shrug';
type ActionKind = 'laugh' | 'lunge' | 'parry' | 'hit' | 'wobble' | 'stomp' | 'bow' | 'fall';
interface Action {
  kind: ActionKind;
  t: number;
  dur: number;
}
interface ArmAngles {
  x: number;
  y: number;
  z: number;
  e: number;
}
interface Arm {
  sh: THREE.Group;
  el: THREE.Group;
  grip: THREE.Group;
  s: number;
  now: ArmAngles;
}

/** Arm angles per pose; `s` = +1 for his sabre arm (+x), −1 for the other. Shoulders turn in the order X, Z, Y (twist last). */
function armPose(pose: MinusPose, s: number): ArmAngles {
  const sword = s > 0;
  switch (pose) {
    case 'akimbo':
      return { x: 0.25, y: -s * 1.25, z: s * 0.85, e: -1.95 };
    case 'cross':
      return { x: -0.5, y: -s * 1.35, z: s * 0.3, e: -1.95 };
    case 'guard':
      return sword ? { x: -0.95, y: 0, z: s * 0.32, e: -0.65 } : { x: 0.35, y: s * 1.5, z: s * 1.45, e: -1.5 };
    case 'point':
      return sword ? { x: -1.45, y: 0, z: s * 0.12, e: -0.08 } : { x: 0.1, y: -s * 1.25, z: s * 0.85, e: -1.95 };
    case 'up':
      return { x: -0.15, y: 0, z: s * 2.65, e: -0.25 };
    case 'shrug':
      return { x: -0.35, y: s * 0.5, z: s * 0.55, e: -1.35 };
    default:
      return { x: 0.05, y: 0, z: s * 0.14, e: -0.28 };
  }
}

/**
 * Captain Minusbeard: a big, friendly pirate who mixes up plus and minus. His beard is a straight black bar
 * (a minus sign), he wears his coat back to front (buttons and lapels behind, the tails' vent in front, the
 * high collar under his chin), stomps about on a peg leg and has a "−" on his tricorn.
 */
export class Minusbart {
  readonly root = new THREE.Group();
  readonly head: THREE.Group;
  /** On his left epaulette, where Ip sits. */
  readonly shoulder: THREE.Object3D;
  /** Where the sabre sits in his hand. */
  readonly grip: THREE.Group;
  readonly sabre = makeSabre(SABRE_LEN);
  talking = false;
  walking = false;
  lookTarget: THREE.Vector3 | null = null;
  /** When set, he turns to face this yaw. */
  faceYaw: number | null = null;
  pose: MinusPose = 'rest';
  /** In the water up to his shoulders (the root sits on the surface), paddling. */
  swimming = false;
  private inner = new THREE.Group();
  private torso = new THREE.Group();
  private jaw: THREE.Group;
  private mouth: THREE.Mesh;
  private irises: THREE.Group[] = [];
  private lids: THREE.Mesh[] = [];
  private brows: THREE.Mesh[] = [];
  private arms: Arm[] = [];
  private legs: THREE.Group[] = [];
  private scabbard: THREE.Group;
  private action: Action | null = null;
  private phase = 0;
  private blinkIn = 2;
  private blinkT = -1;
  private lean = 0;
  private twist = 0;
  private drop = 0;

  constructor() {
    this.root.name = 'minusbart';
    this.root.add(this.inner);
    const coat = mat(COAT, { side: THREE.DoubleSide, flatShading: true });
    const gold = mat(GOLD, { metalness: 0.45, roughness: 0.38 });
    const lining = mat(LINING, { side: THREE.DoubleSide });
    const skin = mat(SKIN);
    const trousers = mat(TROUSERS);
    const dark = mat(BEARD);

    // legs: a boot on his left (−x), a peg on his right
    for (const s of [-1, 1]) {
      const leg = pivot(s * 0.15, HIP_Y - 0.02, 0);
      leg.add(limb(V(0, 0, 0), V(0, -0.42, 0), 0.105, trousers));
      if (s < 0) {
        leg.add(limb(V(0, -0.42, 0), V(0, -0.62, 0), 0.09, trousers));
        const boot = mat(BOOT, { roughness: 0.5 });
        leg.add(mesh(new THREE.CylinderGeometry(0.1, 0.095, 0.34, 10), boot, 0, -0.73, 0));
        leg.add(mesh(new THREE.CylinderGeometry(0.125, 0.11, 0.1, 10), mat('#3a2a1f'), 0, -0.56, 0));
        leg.add(ball(0.1, boot, 0, -0.89, 0.07, 1, 0.45, 1.75, 12));
      } else {
        leg.add(ball(0.11, trousers, 0, -0.44, 0, 1, 0.8, 1, 10));
        leg.add(rot(mesh(new THREE.TorusGeometry(0.075, 0.02, 5, 12), mat('#c0392b'), 0, -0.49, 0), Math.PI / 2));
        leg.add(mesh(new THREE.CylinderGeometry(0.065, 0.035, 0.42, 8), mat(WOOD, { flatShading: true }), 0, -0.7, 0));
        leg.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 8), mat('#3b3b3b', { metalness: 0.4 }), 0, -0.915, 0));
      }
      this.inner.add(leg);
      this.legs.push(leg);
    }

    this.torso.position.y = HIP_Y;
    this.inner.add(this.torso);
    this.shoulder = pivot(-0.38, 0.83, -0.05);
    this.torso.add(this.shoulder);
    const body = new THREE.Group();
    body.scale.z = DEPTH;
    this.torso.add(body);
    const lathe = (pts: number[][], m: THREE.Material, from = 0, len = Math.PI * 2, seg = 20) =>
      mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg, from, len), m);
    // point on the coat at angle a (0 = front) and height y
    const on = (a: number, y: number, r: number) => V(Math.sin(a) * r, y, Math.cos(a) * r);

    // the shirt shows where the coat's front opening now is: on his back
    body.add(lathe([[0.27, 0.04], [0.34, 0.3], [0.33, 0.5], [0.29, 0.64], [0.21, 0.76], [0.1, 0.86]], mat(SHIRT)));
    const GAP = 0.3;
    body.add(lathe(COAT_R, coat, Math.PI + GAP, Math.PI * 2 - GAP * 2, 24));
    for (const s of [-1, 1]) {
      // lapels folded out beside the opening, and the coat's buttons – all behind him
      const lap = mesh(new THREE.BoxGeometry(0.11, 0.3, 0.012), lining);
      lap.position.copy(on(Math.PI + s * (GAP + 0.17), 0.6, 0.37));
      lap.rotation.set(0.25, Math.PI + s * (GAP + 0.17), s * 0.12);
      body.add(lap);
      for (const y of [0.16, 0.3, 0.44, 0.58]) {
        const b = ball(0.024, gold, 0, 0, 0, 1, 1, 1, 8);
        b.position.copy(on(Math.PI + s * (GAP + 0.06), y, coatR(y) + 0.008));
        body.add(b);
      }
      // the two waist buttons from the back of a coat, now in front
      const b = ball(0.026, gold, 0, 0, 0, 1, 1, 1, 8);
      b.position.copy(on(s * 0.28, 0.13, coatR(0.13) + 0.01));
      body.add(b);
    }
    // the coat's tails, split by the back vent – which is now in front; wide open behind
    const skirt = [[0.31, 0.02], [0.35, -0.14], [0.41, -0.38], [0.455, -0.56]];
    const VENT = 0.1;
    const OPEN = 0.55;
    for (const [from, len] of [
      [VENT, Math.PI - VENT - OPEN],
      [Math.PI + OPEN, Math.PI - VENT - OPEN],
    ]) {
      body.add(lathe(skirt, coat, from, len, 12));
      const trim = pivot();
      trim.rotation.y = from - Math.PI / 2;
      trim.add(rot(mesh(new THREE.TorusGeometry(0.455, 0.018, 4, 14, len), gold, 0, -0.56, 0), -Math.PI / 2));
      body.add(trim);
    }
    // the high collar from the back of the neck stands under his chin
    body.add(lathe([[0.15, 0.8], [0.158, 0.88], [0.172, 0.95]], coat, -1.25, 2.5, 10));
    const ctrim = pivot();
    ctrim.rotation.y = -1.25 - Math.PI / 2;
    ctrim.add(rot(mesh(new THREE.TorusGeometry(0.172, 0.012, 4, 12, 2.5), gold, 0, 0.95, 0), -Math.PI / 2));
    body.add(ctrim);
    // belt over the coat
    body.add(mesh(new THREE.CylinderGeometry(0.325, 0.32, 0.08, 20, 1, true), mat('#4a2c1a', { side: THREE.DoubleSide }), 0, 0.03, 0));
    this.torso.add(mesh(new THREE.BoxGeometry(0.1, 0.085, 0.03), gold, 0, 0.03, 0.285));
    for (const s of [-1, 1]) this.torso.add(ball(0.075, gold, s * 0.36, 0.79, 0, 1, 0.35, 1, 10));

    // scabbard on his left hip, the hilt forward
    this.scabbard = pivot(-0.36, 0.06, 0.02);
    this.scabbard.rotation.set(Math.PI + 0.5, 0, 0.15);
    this.scabbard.add(makeScabbard(SABRE_LEN));
    this.torso.add(this.scabbard);

    // arms
    for (const s of [-1, 1]) {
      const sh = pivot(s * 0.37, 0.72, 0);
      sh.rotation.order = 'XZY';
      sh.add(limb(V(0, 0, 0), V(0, -0.36, 0), 0.095, coat));
      const el = pivot(0, -0.38, 0);
      el.add(limb(V(0, 0, 0), V(0, -0.28, 0), 0.085, coat));
      el.add(mesh(new THREE.CylinderGeometry(0.115, 0.1, 0.12, 10), coat, 0, -0.27, 0));
      el.add(rot(mesh(new THREE.TorusGeometry(0.115, 0.014, 4, 12), gold, 0, -0.33, 0), Math.PI / 2));
      el.add(mesh(new THREE.ConeGeometry(0.1, 0.08, 10, 1, true), mat(SHIRT, { side: THREE.DoubleSide }), 0, -0.36, 0));
      el.add(ball(0.08, skin, 0, -0.43, 0.01, 1, 1.1, 0.85, 12));
      const grip = pivot(0, -0.43, 0.02);
      grip.rotation.x = Math.PI - 0.45;
      el.add(grip);
      sh.add(el);
      this.torso.add(sh);
      this.arms.push({ sh, el, grip, s, now: armPose('rest', s) });
    }
    this.grip = this.arms[1].grip;

    // head
    this.torso.add(mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.14, 10), skin, 0, 0.88, 0));
    this.head = pivot(0, 1.08, 0.03);
    this.torso.add(this.head);
    this.head.add(ball(0.24, skin, 0, 0, 0, 1, 1.05, 0.95, 20));
    for (const s of [-1, 1]) this.head.add(ball(0.06, skin, s * 0.235, 0, -0.01, 0.5, 1, 0.8, 10));
    this.head.add(rot(mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 12), gold, 0.25, -0.09, -0.01), 0, Math.PI / 2));
    const hair = mesh(new THREE.SphereGeometry(0.255, 16, 10, Math.PI, Math.PI, 0, Math.PI * 0.72), dark, 0, 0.01, -0.03);
    hair.scale.set(1.02, 1.04, 0.95);
    this.head.add(hair);
    const tail = capsule(0.045, 0.16, dark, 0, -0.17, -0.25);
    tail.rotation.x = 0.4;
    this.head.add(tail);
    this.head.add(mesh(new THREE.BoxGeometry(0.1, 0.035, 0.05), mat('#c0392b'), 0, -0.1, -0.27));
    this.head.add(ball(0.08, mat(NOSE), 0, -0.01, 0.235, 0.9, 0.85, 1, 12));
    for (const s of [-1, 1]) {
      const eye = pivot(s * 0.092, 0.075, 0.18);
      eye.add(ball(0.055, mat('#ffffff', { roughness: 0.4 }), 0, 0, 0, 1, 1, 1, 12));
      const iris = pivot();
      iris.add(ball(0.03, mat('#20160f'), 0, 0, 0.042, 1, 1, 0.5, 8));
      eye.add(iris);
      const lid = mesh(new THREE.SphereGeometry(0.06, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), skin);
      eye.add(lid);
      this.head.add(eye);
      this.irises.push(iris);
      this.lids.push(lid);
      const brow = mesh(new THREE.BoxGeometry(0.13, 0.04, 0.045), dark, s * 0.1, 0.155, 0.18);
      brow.rotation.z = -s * 0.12;
      this.head.add(brow);
      this.brows.push(brow);
    }
    this.mouth = ball(0.06, mat('#5a1f24', { roughness: 0.6 }), 0, -0.11, 0.2, 1.3, 0.35, 0.45, 12);
    this.head.add(this.mouth);
    // the beard: one straight bar across his chin – a minus sign
    this.jaw = pivot(0, -0.05, 0.05);
    const bar = capsule(0.068, 0.56, dark, 0, -0.13, 0.115);
    bar.rotation.z = Math.PI / 2;
    bar.scale.set(0.95, 1, 0.62);
    this.jaw.add(bar);
    this.head.add(this.jaw);

    // tricorn with a minus where the skull would be
    const hat = pivot(0, 0.2, -0.01);
    hat.rotation.x = -0.12;
    const felt = mat(HAT, { flatShading: true });
    hat.add(mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.06, 3), felt));
    hat.add(mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.22, 12), felt, 0, 0.12, 0));
    hat.add(mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.045, 12), gold, 0, 0.045, 0));
    const minus = mesh(new THREE.BoxGeometry(0.15, 0.04, 0.02), mat('#f4efe4'), 0, 0.14, 0.225);
    minus.rotation.x = -0.18;
    hat.add(minus);
    this.head.add(hat);

    this.setSabre(false);
    this.update(0, 0);
  }

  /** Draws the sabre (true) or sheathes it. */
  setSabre(inHand: boolean): void {
    const s = this.sabre;
    (inHand ? this.grip : this.scabbard).add(s);
    s.position.set(0, 0, 0);
    s.rotation.set(0, 0, 0);
  }

  /** World position of the sabre's tip. */
  sabreTip(out = new THREE.Vector3()): THREE.Vector3 {
    this.sabre.updateWorldMatrix(true, false);
    return this.sabre.localToWorld(out.set(0, 0.12 + SABRE_LEN, 0.075));
  }

  private play(kind: ActionKind, dur: number): Promise<void> {
    const a = { kind, t: 0, dur };
    this.action = a;
    return tween(dur, () => {}, ease.linear).then(() => {
      if (this.action === a) this.action = null;
    });
  }

  laugh(): Promise<void> {
    return this.play('laugh', 1.6);
  }
  lunge(): Promise<void> {
    return this.play('lunge', 0.7);
  }
  parry(): Promise<void> {
    return this.play('parry', 0.6);
  }
  /** Struck by a good comeback: he staggers. */
  hit(): Promise<void> {
    return this.play('hit', 0.8);
  }
  /** Teetering on the edge with his arms windmilling (until the time is up or another action takes over). */
  wobble(dur = 1.6): Promise<void> {
    return this.play('wobble', dur);
  }
  stomp(): Promise<void> {
    return this.play('stomp', 0.6);
  }
  bow(): Promise<void> {
    return this.play('bow', 1.4);
  }
  /** Topples over backwards (the story moves him into the water). */
  fall(): Promise<void> {
    return this.play('fall', 0.9);
  }

  update(dt: number, time: number): void {
    if (this.faceYaw !== null) this.root.rotation.y = dampAngle(this.root.rotation.y, this.faceYaw, 5, dt);
    const walk = this.walking ? 1 : 0;
    this.phase += dt * 7 * Math.max(0.3, walk);
    const sw = Math.sin(this.phase);
    // limping: the booted leg swings freely, the peg barely bends
    this.legs[0].rotation.x = sw * 0.55 * walk;
    this.legs[1].rotation.x = -sw * 0.35 * walk;
    let bob = walk * (Math.abs(Math.cos(this.phase)) * 0.05 + (Math.cos(this.phase) > 0 ? 0.03 : 0));
    let lean = 0.05 * walk;
    let twist = 0;
    let roll = Math.sin(time * 0.9) * 0.02 + walk * Math.sin(this.phase) * 0.06;
    let jawOpen = this.talking ? 0.05 + Math.abs(Math.sin(time * 11)) * 0.17 : 0.02;
    let browY = 0.155;
    let drop = 0;
    const L = armPose(this.pose, -1);
    const R = armPose(this.pose, 1);
    if (walk && (this.pose === 'rest' || this.pose === 'guard')) {
      L.x += sw * 0.5;
      R.x -= sw * 0.5;
    }
    if (this.swimming) {
      for (const [arm, s] of [
        [L, -1],
        [R, 1],
      ] as const) {
        arm.x = -1.2 + Math.sin(time * 5 + s) * 0.5;
        arm.z = s * (0.9 + Math.cos(time * 5 + s) * 0.3);
        arm.y = 0;
        arm.e = -0.6;
      }
      bob = Math.sin(time * 2.2) * 0.05 - 1.6;
    } else if (this.talking && this.pose === 'rest') {
      R.x += -0.6 - Math.sin(time * 3.1) * 0.25;
      R.e += -0.7;
      R.z += 0.15;
    }

    const a = this.action;
    if (a) {
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      const hump = Math.sin(k * Math.PI);
      switch (a.kind) {
        case 'laugh':
          lean -= 0.22 * hump;
          twist += Math.sin(a.t * 26) * 0.05 * hump;
          bob += Math.abs(Math.sin(a.t * 13)) * 0.04 * hump;
          jawOpen = 0.12 + Math.abs(Math.sin(a.t * 13)) * 0.22;
          browY = 0.18;
          break;
        case 'lunge': {
          const f = Math.sin(Math.min(1, k * 1.6) * Math.PI);
          lean += 0.35 * f;
          R.x = R.x * (1 - f) - 1.5 * f;
          R.e *= 1 - f;
          this.legs[0].rotation.x = -0.6 * f;
          this.legs[1].rotation.x = 0.35 * f;
          drop = 0.12 * f;
          break;
        }
        case 'parry':
          R.x -= 0.5 * hump;
          R.y -= 1.1 * hump;
          R.e -= 0.6 * hump;
          twist -= 0.25 * hump;
          break;
        case 'hit':
          lean -= 0.3 * hump;
          twist += 0.2 * hump;
          L.z -= 0.7 * hump;
          R.z += 0.5 * hump;
          browY = 0.19;
          jawOpen = 0.25 * hump;
          break;
        case 'wobble': {
          // eases in and out over a third of a second, so a long teeter can be cut short by a fall
          const w = Math.max(0, Math.min(1, a.t / 0.35, (a.dur - a.t) / 0.35));
          lean += Math.sin(a.t * 7) * 0.22 * w;
          roll += Math.sin(a.t * 5) * 0.12 * w;
          L.z = L.z * (1 - w) - (1.6 + Math.sin(a.t * 14) * 0.8) * w;
          R.z = R.z * (1 - w) + (1.6 + Math.sin(a.t * 14 + 1.5) * 0.8) * w;
          L.x = L.x * (1 - w) + Math.cos(a.t * 14) * 0.6 * w;
          R.x = R.x * (1 - w) + Math.cos(a.t * 14 + 1.5) * 0.6 * w;
          browY = 0.19;
          jawOpen = 0.2 * w;
          break;
        }
        case 'stomp':
          this.legs[1].rotation.x = -0.5 * hump;
          bob += 0.08 * hump;
          break;
        case 'bow':
          lean += 0.6 * hump;
          R.x -= 0.9 * hump;
          R.y = R.y * (1 - hump) - 1.2 * hump;
          R.e -= 1.2 * hump;
          L.x += 0.6 * hump;
          break;
        case 'fall':
          lean -= 1.45 * ease.in(k);
          L.z -= 2.2 * k;
          R.z += 2.2 * k;
          browY = 0.19;
          jawOpen = 0.3;
          break;
      }
    }

    const kk = 1 - Math.exp(-12 * dt);
    this.lean += (lean - this.lean) * kk;
    this.twist += (twist - this.twist) * kk;
    this.drop += (drop - this.drop) * kk;
    // a fall pivots about his feet, everything else about the hips
    const falling = this.action?.kind === 'fall';
    this.inner.rotation.x = falling ? this.lean : 0;
    this.torso.rotation.set(falling ? 0 : this.lean, this.twist, roll);
    this.inner.position.y = bob - this.drop;
    const breathe = Math.sin(time * 1.9) * 0.012;
    this.torso.scale.set(1 - breathe * 0.4, 1 + breathe, 1 - breathe * 0.4);

    for (const arm of this.arms) {
      const t = arm.s > 0 ? R : L;
      const n = arm.now;
      n.x += (t.x - n.x) * kk;
      n.y += (t.y - n.y) * kk;
      n.z += (t.z - n.z) * kk;
      n.e += (t.e - n.e) * kk;
      arm.sh.rotation.set(n.x, n.y, n.z);
      arm.el.rotation.x = n.e;
    }

    this.jaw.rotation.x += (jawOpen - this.jaw.rotation.x) * Math.min(1, dt * 20);
    this.mouth.scale.y = 0.35 + this.jaw.rotation.x * 3;
    for (const b of this.brows) b.position.y += (browY - b.position.y) * kk;

    this.blinkIn -= dt;
    if (this.blinkIn <= 0 && this.blinkT < 0) {
      this.blinkT = 0;
      this.blinkIn = 2 + Math.random() * 3;
    }
    let lid = -0.35;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const b = this.blinkT / 0.15;
      lid = -0.35 + 1.95 * Math.sin(Math.min(1, b) * Math.PI);
      if (b >= 1) this.blinkT = -1;
    }
    for (const l of this.lids) l.rotation.x = lid;
    aimEye(this.head, this.lookTarget, 0.7, 0.3, dt);
    for (const e of this.irises) aimEye(e, this.lookTarget, 0.5, 0.4, dt);
  }
}
