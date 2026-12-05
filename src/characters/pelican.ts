import * as THREE from 'three';
import { dampAngle, ease, tween } from '../engine/tween';
import { aimEye, ball, capsule, limb, mat, mesh, pivot } from './parts';

const WHITE = '#f6f3ea';
const CROWN = '#f3e2a2';
const BEAK = '#f2b34a';
const POUCH = '#ef9d5f';
const LEG = '#f08a3c';
const APRON = '#3f7fbf';
const GOLD = '#e6b740';
/** She is a big bird: tall enough to look over her counter. */
const SCALE = 1.15;
const SKIRT = [
  [0.35, 0.34],
  [0.41, 0.56],
  [0.416, 0.76],
  [0.411, 0.83],
];
const BIB = [
  [0.411, 0.82],
  [0.39, 0.96],
  [0.31, 1.1],
];

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const rot = <T extends THREE.Object3D>(o: T, x: number, y = 0, z = 0): T => {
  o.rotation.set(x, y, z);
  return o;
};

type ActionKind = 'flap' | 'peck' | 'nod' | 'gasp' | 'point';

/**
 * Penny Pelican, landlady of "The Zero Sum" and keeper of the harbour's book of debts. She keeps her gold
 * in her beak pouch (a few coins peek out when she talks), wears a blue apron with a quill in the pocket
 * and little gold spectacles for reading the small print.
 */
export class Pelican {
  readonly root = new THREE.Group();
  readonly head: THREE.Group;
  /** Tip of the beak (for coins dropping out, or pointing at the ledger). */
  readonly beakTip: THREE.Object3D;
  talking = false;
  walking = false;
  lookTarget: THREE.Vector3 | null = null;
  faceYaw: number | null = null;
  private inner = new THREE.Group();
  private neck: THREE.Group;
  private beak: THREE.Group;
  private jaw: THREE.Group;
  private pouch: THREE.Mesh;
  private legs: { g: THREE.Group; s: number }[] = [];
  private walkT = 0;
  private wings: { g: THREE.Group; s: number }[] = [];
  private irises: THREE.Group[] = [];
  private lids: THREE.Mesh[] = [];
  private action: { kind: ActionKind; t: number; dur: number; side: number } | null = null;
  private blinkIn = 1.5;
  private blinkT = -1;

  constructor() {
    this.root.name = 'penny';
    this.root.add(this.inner);
    const white = mat(WHITE);
    const leg = mat(LEG);
    const apron = mat(APRON, { side: THREE.DoubleSide });
    const gold = mat(GOLD, { metalness: 0.5, roughness: 0.35 });

    // legs swing from the hips; webbed feet
    for (const s of [-1, 1]) {
      const g = pivot(s * 0.12, 0.42, 0);
      g.add(limb(V(0, -0.37, 0.02), V(0, 0, 0), 0.04, leg));
      const foot = mesh(new THREE.ConeGeometry(0.11, 0.22, 3), leg, s * 0.01, -0.395, 0.1);
      foot.rotation.set(-Math.PI / 2, 0, 0);
      foot.scale.set(1, 1, 0.25);
      g.add(foot);
      this.inner.add(g);
      this.legs.push({ g, s });
    }
    // a plump white body with a stubby tail
    this.inner.add(ball(0.4, white, 0, 0.76, 0, 1, 1.15, 0.95, 22));
    this.inner.add(rot(ball(0.15, white, 0, 0.5, -0.38, 1.1, 0.32, 1.25, 12), -0.35));
    // apron: a wide skirt and a narrower bib over the front, the strings tied in a bow at the back,
    // the pocket with her quill
    const skirt = mesh(new THREE.LatheGeometry(SKIRT.map(([r, y]) => new THREE.Vector2(r, y)), 14, -0.95, 1.9), apron);
    const bib = mesh(new THREE.LatheGeometry(BIB.map(([r, y]) => new THREE.Vector2(r, y)), 8, -0.5, 1.0), apron);
    for (const m of [skirt, bib]) {
      m.scale.z = 0.97;
      this.inner.add(m);
    }
    const band = mesh(new THREE.TorusGeometry(0.405, 0.02, 4, 24), apron, 0, 0.82, 0);
    band.rotation.x = Math.PI / 2;
    band.scale.y = 0.95;
    this.inner.add(band);
    for (const s of [-1, 1]) {
      const loop = ball(0.06, apron, s * 0.06, 0.83, -0.4, 1, 0.6, 0.35, 8);
      loop.rotation.z = s * 0.3;
      this.inner.add(loop);
      this.inner.add(rot(capsule(0.016, 0.16, apron, s * 0.045, 0.74, -0.39), 0.25, 0, s * 0.35));
    }
    this.inner.add(ball(0.025, apron, 0, 0.83, -0.4, 1, 1, 0.8, 6));
    const strap = mesh(new THREE.TorusGeometry(0.125, 0.014, 4, 18), apron, 0, 1.2, 0.05);
    strap.rotation.x = Math.PI / 2 + 0.3;
    this.inner.add(strap);
    const pocket = mesh(new THREE.BoxGeometry(0.16, 0.13, 0.02), mat('#f4efe4'), 0.14, 0.62, 0.39);
    pocket.rotation.y = 0.33;
    this.inner.add(pocket);
    const quill = pivot(0.17, 0.66, 0.38);
    quill.rotation.set(0.25, 0, -0.35);
    quill.add(mesh(new THREE.ConeGeometry(0.035, 0.34, 6), white, 0, 0.2, 0));
    quill.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 4), mat('#3a2a1f'), 0, -0.01, 0));
    this.inner.add(quill);

    // wings for arms, black-tipped
    for (const s of [-1, 1]) {
      const g = pivot(s * 0.36, 1.06, -0.02);
      g.add(ball(0.13, white, s * 0.02, -0.24, 0, 0.42, 1.9, 1.05, 12));
      g.add(ball(0.08, mat('#2b2b2b'), s * 0.03, -0.47, -0.02, 0.45, 1.5, 0.9, 10));
      this.inner.add(g);
      this.wings.push({ g, s });
    }

    // neck and head
    this.neck = pivot(0, 1.12, 0.02);
    this.inner.add(this.neck);
    this.neck.add(capsule(0.11, 0.3, white, 0, 0.18, 0.03));
    this.head = pivot(0, 0.44, 0.08);
    this.neck.add(this.head);
    this.head.add(ball(0.165, white, 0, 0, 0, 1, 1, 1.05, 18));
    const crown = mesh(new THREE.SphereGeometry(0.168, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.32), mat(CROWN));
    crown.rotation.x = -0.35;
    this.head.add(crown);
    for (let i = 0; i < 3; i++) {
      const c = mesh(new THREE.ConeGeometry(0.035, 0.18, 5), mat(CROWN), (i - 1) * 0.04, 0.08, -0.15);
      c.rotation.set(-1.0 - i * 0.18, 0, (i - 1) * 0.3);
      this.head.add(c);
    }
    for (const s of [-1, 1]) {
      const eye = pivot(s * 0.095, 0.045, 0.115);
      eye.rotation.y = s * 0.45;
      eye.add(ball(0.042, mat('#dfeaf2', { roughness: 0.35 }), 0, 0, 0, 1, 1, 1, 12));
      const iris = pivot();
      iris.add(ball(0.022, mat('#151515'), 0, 0, 0.033, 1, 1, 0.5, 8));
      eye.add(iris);
      const lid = mesh(new THREE.SphereGeometry(0.047, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), white);
      eye.add(lid);
      this.irises.push(iris);
      this.lids.push(lid);
      // reading spectacles
      eye.add(mesh(new THREE.TorusGeometry(0.048, 0.007, 5, 16), gold, 0, 0, 0.05));
      this.head.add(eye);
    }
    const bridge = mesh(new THREE.TorusGeometry(0.07, 0.006, 4, 10, Math.PI * 0.8), gold, 0, 0.045, 0.165);
    bridge.rotation.z = Math.PI * 0.1;
    this.head.add(bridge);

    // the beak: a long flat upper bill on a hinge, the pouch hanging from the lower one
    this.beak = pivot(0, -0.02, 0.13);
    this.head.add(this.beak);
    const bill = mesh(new THREE.CylinderGeometry(0.075, 0.05, 0.62, 10), mat(BEAK), 0, 0, 0.31);
    bill.rotation.x = Math.PI / 2;
    bill.scale.set(1, 1, 0.42);
    this.beak.add(bill);
    this.beak.add(mesh(new THREE.BoxGeometry(0.018, 0.02, 0.58), mat('#e09a35'), 0, 0.024, 0.31));
    const hook = mesh(new THREE.ConeGeometry(0.035, 0.09, 8), mat('#d9452b'), 0, -0.03, 0.62);
    hook.rotation.x = Math.PI;
    this.beak.add(hook);
    this.beakTip = pivot(0, -0.05, 0.64);
    this.beak.add(this.beakTip);
    this.jaw = pivot(0, -0.04, 0.12);
    this.head.add(this.jaw);
    for (const s of [-1, 1]) this.jaw.add(rot(capsule(0.014, 0.56, mat(BEAK), s * 0.05, 0, 0.3), Math.PI / 2));
    this.pouch = ball(0.2, mat(POUCH, { roughness: 0.55 }), 0, -0.09, 0.3, 0.45, 0.6, 1.45, 16);
    this.jaw.add(this.pouch);
    // her savings, peeking out of the pouch
    for (const [x, z, r] of [
      [-0.015, 0.2, 0.3],
      [0.02, 0.29, -0.4],
      [-0.01, 0.38, 0.15],
    ]) {
      const coin = mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.01, 12), gold, x, 0.0, z);
      coin.rotation.set(Math.PI / 2 - 0.4, 0, r);
      this.jaw.add(coin);
    }
    this.update(0, 0);
  }

  private play(kind: ActionKind, dur: number, side = 1): Promise<void> {
    const a = { kind, t: 0, dur, side };
    this.action = a;
    return tween(dur, () => {}, ease.linear).then(() => {
      if (this.action === a) this.action = null;
    });
  }

  /** Both wings up: delight or alarm. */
  flap(): Promise<void> {
    return this.play('flap', 1.0);
  }
  /** Taps the counter (or the ledger) with her beak. */
  peck(): Promise<void> {
    return this.play('peck', 0.7);
  }
  nod(): Promise<void> {
    return this.play('nod', 0.7);
  }
  gasp(): Promise<void> {
    return this.play('gasp', 1.0);
  }
  /** Points with a wing to her left (side −1) or right (+1). */
  point(side = 1): Promise<void> {
    return this.play('point', 1.6, side);
  }

  update(dt: number, time: number): void {
    if (this.faceYaw !== null) this.root.rotation.y = dampAngle(this.root.rotation.y, this.faceYaw, 5, dt);
    let open = this.talking ? 0.04 + Math.abs(Math.sin(time * 10)) * 0.16 : 0.03;
    let neckX = Math.sin(time * 1.3) * 0.03 + (this.talking ? Math.sin(time * 5) * 0.04 : 0);
    let bob = 0;
    const wing = [0.12, 0.12];
    const wingX = [0, 0];
    if (this.talking) {
      wing[1] += 0.35 + Math.sin(time * 3.3) * 0.25;
      wingX[1] = -0.4;
    }
    const a = this.action;
    if (a) {
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      const hump = Math.sin(k * Math.PI);
      switch (a.kind) {
        case 'flap':
          wing[0] = wing[1] = 0.12 + (1.4 + Math.sin(a.t * 18) * 0.4) * hump;
          bob = 0.06 * hump;
          break;
        case 'peck':
          neckX += 0.7 * Math.sin(Math.min(1, k * 2) * Math.PI);
          open = 0.02;
          break;
        case 'nod':
          neckX += Math.sin(k * Math.PI * 2) * 0.25;
          break;
        case 'gasp':
          neckX -= 0.3 * hump;
          open = 0.35 * hump;
          wing[0] = wing[1] = 0.12 + 0.6 * hump;
          wingX[0] = wingX[1] = -0.8 * hump;
          break;
        case 'point': {
          const i = a.side > 0 ? 1 : 0;
          wing[i] = 0.12 + 1.35 * Math.min(1, k * 4, (1 - k) * 4);
          wingX[i] = -0.3 * Math.min(1, k * 4, (1 - k) * 4);
          break;
        }
      }
    }
    const kk = 1 - Math.exp(-14 * dt);
    this.inner.position.y = bob;
    this.inner.scale.set(SCALE, SCALE * (1 + Math.sin(time * 1.8) * 0.01), SCALE);
    this.neck.rotation.x += (neckX - this.neck.rotation.x) * kk;
    this.beak.rotation.x += (-open * 0.55 - this.beak.rotation.x) * Math.min(1, dt * 20);
    this.jaw.rotation.x += (open * 0.45 - this.jaw.rotation.x) * Math.min(1, dt * 20);
    const wob = this.talking ? Math.sin(time * 9) * 0.04 : Math.sin(time * 1.7) * 0.015;
    this.pouch.scale.set(0.45 + wob, 0.6 - wob, 1.45);
    // a waddle: legs swing, the body rocks from foot to foot
    if (this.walking) this.walkT += dt * 9;
    const w = this.walking ? 1 : 0;
    for (const l of this.legs) {
      const target = w * Math.sin(this.walkT + (l.s > 0 ? Math.PI : 0)) * 0.45;
      l.g.rotation.x += (target - l.g.rotation.x) * kk;
    }
    this.inner.rotation.z += (w * Math.sin(this.walkT) * 0.12 - this.inner.rotation.z) * kk;
    this.inner.position.y += w * Math.abs(Math.cos(this.walkT)) * 0.04;
    for (const w of this.wings) {
      const i = w.s > 0 ? 1 : 0;
      w.g.rotation.z += (w.s * wing[i] - w.g.rotation.z) * kk;
      w.g.rotation.x += (wingX[i] - w.g.rotation.x) * kk;
    }

    this.blinkIn -= dt;
    if (this.blinkIn <= 0 && this.blinkT < 0) {
      this.blinkT = 0;
      this.blinkIn = 2 + Math.random() * 3;
    }
    let lid = -0.4;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const b = this.blinkT / 0.15;
      lid = -0.4 + 2 * Math.sin(Math.min(1, b) * Math.PI);
      if (b >= 1) this.blinkT = -1;
    }
    for (const l of this.lids) l.rotation.x = lid;
    aimEye(this.head, this.lookTarget, 0.8, 0.4, dt);
    for (const e of this.irises) aimEye(e, this.lookTarget, 0.5, 0.4, dt);
  }
}
