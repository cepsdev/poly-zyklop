import * as THREE from 'three';
import { dampAngle } from '../engine/tween';
import { aimEye, ball, capsule, mat, mesh, pivot } from './parts';

/** Opa Tortuga – an old sea turtle, retired captain, builder of the number-line pier. */
export class Turtle {
  readonly root = new THREE.Group();
  talking = false;
  /** Tortuga turns towards whatever he looks at; otherwise he rests facing `homeYaw`. */
  lookTarget: THREE.Vector3 | null = null;
  homeYaw = 0;
  /** Overrides the body direction (e.g. to stand slightly open to the camera while talking). */
  faceYaw: number | null = null;
  private body = new THREE.Group();
  private head: THREE.Group;
  private eyes: THREE.Group[] = [];
  private flipL: THREE.Group;
  private flipR: THREE.Group;
  private stache: THREE.Group;
  private blinkIn = 3;

  constructor() {
    const skin = mat('#8fb56a');
    const shell = mat('#5f7f33', { flatShading: true });
    this.root.name = 'tortuga';
    this.root.add(this.body);

    for (const s of [-1, 1]) this.body.add(ball(0.17, skin, s * 0.26, 0.1, 0.12, 1, 0.6, 1.3, 12));
    this.body.add(ball(0.62, shell, 0, 0.78, -0.2, 1, 1.12, 0.75, 9));
    // shell plates
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      this.body.add(ball(0.17, mat('#4b6a26', { flatShading: true }), Math.cos(a) * 0.32, 0.8 + Math.sin(a) * 0.38, -0.62, 1, 1, 0.35, 6));
    }
    this.body.add(ball(0.5, mat('#e7d48e', { flatShading: true }), 0, 0.74, 0.1, 0.95, 1.12, 0.5, 10));

    const flipper = (s: number) => {
      const p = pivot(s * 0.56, 1.08, 0.08);
      p.add(ball(0.13, skin, s * 0.04, -0.3, 0, 0.9, 2.6, 0.6, 10));
      p.rotation.z = s * 0.35;
      return p;
    };
    this.flipL = flipper(-1);
    this.flipR = flipper(1);
    this.body.add(this.flipL, this.flipR);

    this.body.add(capsule(0.16, 0.2, skin, 0, 1.3, 0.1));
    this.head = pivot(0, 1.5, 0.14);
    this.body.add(this.head);
    this.head.add(ball(0.3, skin, 0, 0, 0, 1, 0.92, 1.05, 18));
    for (const s of [-1, 1]) {
      const e = pivot(s * 0.11, 0.07, 0.24);
      e.add(ball(0.06, mat('#ffffff'), 0, 0, 0, 1, 1, 1, 10));
      e.add(ball(0.032, mat('#1a1a1a'), 0, 0, 0.045, 1, 1, 0.6, 8));
      this.head.add(e);
      this.eyes.push(e);
      const ring = mesh(new THREE.TorusGeometry(0.085, 0.014, 6, 18), mat('#c9a13a', { metalness: 0.4, roughness: 0.4 }), s * 0.11, 0.07, 0.3);
      this.head.add(ring);
    }
    this.head.add(mesh(new THREE.BoxGeometry(0.06, 0.015, 0.015), mat('#c9a13a'), 0, 0.08, 0.31));
    this.stache = pivot(0, -0.06, 0.27);
    for (const s of [-1, 1]) {
      const m = ball(0.08, mat('#f4f1ea'), s * 0.09, -0.02, 0, 1.6, 0.6, 0.6, 10);
      m.rotation.z = s * 0.45;
      this.stache.add(m);
    }
    this.head.add(this.stache);
    // captain's cap
    const cap = pivot(0, 0.22, -0.02);
    cap.add(mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.16, 16), mat('#ffffff'), 0, 0.04, 0));
    cap.add(mesh(new THREE.CylinderGeometry(0.275, 0.275, 0.07, 16), mat('#22335e'), 0, -0.02, 0));
    const visor = mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.025, 14, 1, false, -Math.PI / 2, Math.PI), mat('#151515'), 0, -0.05, 0.08);
    cap.add(visor);
    cap.add(ball(0.04, mat('#e0b33c', { metalness: 0.5, roughness: 0.4 }), 0, 0.04, 0.29, 1, 1, 0.5, 8));
    cap.rotation.x = -0.12;
    this.head.add(cap);
  }

  update(dt: number, time: number): void {
    const p = this.root.position;
    const t = this.lookTarget;
    const yaw = this.faceYaw ?? (t && Math.hypot(t.x - p.x, t.z - p.z) > 0.3 ? Math.atan2(t.x - p.x, t.z - p.z) : this.homeYaw);
    this.root.rotation.y = dampAngle(this.root.rotation.y, yaw, 4, dt);
    this.body.rotation.z = Math.sin(time * 0.9) * 0.03;
    this.body.position.y = Math.abs(Math.sin(time * 0.9)) * 0.01;
    const talk = this.talking ? Math.sin(time * 9) : 0;
    this.head.rotation.x = talk * 0.08;
    this.stache.scale.y = 1 + (this.talking ? Math.abs(Math.sin(time * 12)) * 0.4 : 0);
    this.flipR.rotation.z = 0.35 + (this.talking ? 0.3 + Math.sin(time * 4) * 0.25 : Math.sin(time * 1.2) * 0.05);
    this.flipL.rotation.z = -0.35 - Math.sin(time * 1.1) * 0.05;
    this.blinkIn -= dt;
    const blink = this.blinkIn < 0.12 && this.blinkIn > 0;
    if (this.blinkIn <= 0) this.blinkIn = 2.5 + Math.random() * 3;
    for (const e of this.eyes) {
      e.scale.y = blink ? 0.1 : 1;
      aimEye(e, this.lookTarget, 0.5, 0.4, dt);
    }
  }
}

/** Tiny crab that scuttles sideways along the beach – Poly is afraid of it. */
export class Crab {
  readonly root = new THREE.Group();
  private legs: THREE.Mesh[] = [];
  private t = 0;
  private dir = 1;
  frozen = false;

  constructor(
    private ax: number,
    private az: number,
    private bx: number,
    private bz: number,
    private groundY: (x: number, z: number) => number,
  ) {
    const red = mat('#e2522f');
    this.root.add(ball(0.2, red, 0, 0.16, 0, 1.2, 0.6, 1, 12));
    for (const s of [-1, 1]) {
      const stalk = capsule(0.02, 0.12, red, s * 0.07, 0.3, 0.1);
      this.root.add(stalk);
      this.root.add(ball(0.04, mat('#ffffff'), s * 0.07, 0.38, 0.1, 1, 1, 1, 8));
      this.root.add(ball(0.02, mat('#111111'), s * 0.07, 0.385, 0.135, 1, 1, 1, 6));
      const claw = ball(0.08, red, s * 0.27, 0.18, 0.15, 1, 0.7, 1.2, 8);
      this.root.add(claw);
      for (let i = 0; i < 4; i++) {
        const leg = capsule(0.018, 0.16, red, s * 0.2, 0.08, -0.12 + i * 0.075);
        leg.rotation.z = s * 1.0;
        this.root.add(leg);
        this.legs.push(leg);
      }
    }
    this.root.scale.setScalar(1.3);
  }

  update(dt: number, time: number): void {
    if (!this.frozen) {
      this.t += (dt / 7) * this.dir;
      if (this.t > 1 || this.t < 0) {
        this.dir *= -1;
        this.t = Math.max(0, Math.min(1, this.t));
      }
    }
    const x = this.ax + (this.bx - this.ax) * this.t;
    const z = this.az + (this.bz - this.az) * this.t;
    this.root.position.set(x, this.groundY(x, z), z);
    this.root.rotation.y = Math.atan2(this.bx - this.ax, this.bz - this.az) - Math.PI / 2;
    this.legs.forEach((l, i) => (l.rotation.x = this.frozen ? 0 : Math.sin(time * 20 + i) * 0.4));
  }
}
