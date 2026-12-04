import * as THREE from 'three';
import { dampAngle } from '../engine/tween';
import { aimEye, ball, capsule, limb, mat, mesh, pivot } from './parts';

const CRAB = '#e2643a';
const CRAB_DARK = '#b5452a';
const COPPER = '#c27b45';
const BRASS = '#dcaa48';

/** Legs lift the helmet this far off the ground. */
const LEG_H = 0.3;
const DOME_Y = 0.66;
const DOME_R = 0.44;
/** Centre of the front window. */
const WIN_Y = 0.62;
const WIN_Z = Math.sqrt(DOME_R * DOME_R - (WIN_Y - DOME_Y) ** 2) + 0.012;
const CURTAIN_Z = WIN_Z - 0.2;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * Egon – a grumpy old hermit crab whose "shell" is Minusbart's old diving helmet:
 * his legs stick out of the neck ring, his eyes and claws out of the front window.
 */
export class Egon {
  readonly root = new THREE.Group();
  talking = false;
  /** Egon turns towards whatever he looks at; otherwise he rests facing `homeYaw`. */
  lookTarget: THREE.Vector3 | null = null;
  homeYaw = 0;
  faceYaw: number | null = null;
  /** Scuttling: the legs patter. */
  walking = false;
  /** 0 = out of the helmet, 1 = pulled back inside (about 0.6 = peeking out). */
  hide = 0;
  private hideNow = 0;
  private body = new THREE.Group();
  private face: THREE.Group;
  private stalks: { g: THREE.Group; stem: THREE.Mesh; eye: THREE.Group; s: number }[] = [];
  private irises: THREE.Group[] = [];
  private lids: THREE.Mesh[] = [];
  private mouth: THREE.Mesh;
  private claws: { arm: THREE.Group; finger: THREE.Group; s: number; big: boolean }[] = [];
  private legs: { g: THREE.Group; s: number; i: number }[] = [];
  private blinkIn = 2.5;
  private snapIn = 3;
  private snapT = -1;

  constructor() {
    this.root.name = 'egon';
    const copper = mat(COPPER, { metalness: 0.35, roughness: 0.45 });
    const copperFlat = mat(COPPER, { metalness: 0.35, roughness: 0.45, flatShading: true });
    const brass = mat(BRASS, { metalness: 0.4, roughness: 0.38 });
    const crab = mat(CRAB);
    const crabDark = mat(CRAB_DARK);
    this.body.position.y = LEG_H;
    this.root.add(this.body);

    // crab legs from under the corselet: out sideways to a knee just outside the rim, then steeply down
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const a = (i - 1) * 0.55;
        const dx = s * Math.cos(a);
        const dz = Math.sin(a);
        const g = pivot(dx * 0.42, -0.08, dz * 0.42);
        const knee = V(dx * 0.44, 0.13, dz * 0.44);
        const foot = V(dx * 0.6, -LEG_H + 0.1, dz * 0.6);
        g.add(limb(V(0, 0, 0), knee, 0.046, crab));
        g.add(limb(knee, foot, 0.036, crab));
        g.add(ball(0.056, crabDark, knee.x, knee.y, knee.z, 1, 1, 1, 8));
        this.body.add(g);
        this.legs.push({ g, s, i });
      }

    // the corselet (shoulder plate) with its brass rim and bolts
    const prof = [
      [0.63, 0],
      [0.64, 0.035],
      [0.6, 0.09],
      [0.5, 0.17],
      [0.4, 0.23],
      [0.37, 0.27],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    this.body.add(mesh(new THREE.LatheGeometry(prof, 18), copperFlat));
    const bottom = mesh(new THREE.CircleGeometry(0.62, 18), mat('#2a1a12'), 0, 0.01, 0);
    bottom.rotation.x = Math.PI / 2;
    this.body.add(bottom);
    const rim = mesh(new THREE.TorusGeometry(0.63, 0.035, 6, 24), brass, 0, 0.025, 0);
    rim.rotation.x = Math.PI / 2;
    this.body.add(rim);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      this.body.add(ball(0.04, brass, Math.sin(a) * 0.61, 0.075, Math.cos(a) * 0.61, 1, 1, 1, 8));
    }
    const neck = mesh(new THREE.TorusGeometry(0.37, 0.045, 6, 20), brass, 0, 0.27, 0);
    neck.rotation.x = Math.PI / 2;
    this.body.add(neck);

    // the helmet dome, a little green with age; the front window is a real opening into the dark
    const open = Math.asin(0.19 / DOME_R);
    const domeGeo = new THREE.SphereGeometry(DOME_R, 26, 18, 0, Math.PI * 2, open, Math.PI - open);
    domeGeo.rotateX(Math.PI / 2 + Math.atan2(DOME_Y - WIN_Y, WIN_Z));
    this.body.add(mesh(domeGeo, copper, 0, DOME_Y, 0));
    const dark = '#140c08';
    const inside = new THREE.Mesh(new THREE.SphereGeometry(DOME_R - 0.015, 18, 12), mat(dark, { roughness: 1, side: THREE.BackSide }));
    inside.position.y = DOME_Y;
    this.body.add(inside);
    // a little way in, a curtain of darkness: whatever Egon pulls back behind it is out of sight
    const curtain = new THREE.Mesh(new THREE.CircleGeometry(Math.sqrt(DOME_R ** 2 - CURTAIN_Z ** 2) - 0.02, 20), mat(dark, { roughness: 1 }));
    curtain.position.set(0, DOME_Y, CURTAIN_Z);
    this.body.add(curtain);
    const patina = mat('#5ea88d', { roughness: 0.9 });
    for (const [a, e, r] of [
      [2.3, 0.5, 0.09],
      [-2.1, 0.95, 0.07],
      [3.05, 0.15, 0.06],
      [1.0, 1.05, 0.05],
      [-0.95, 0.35, 0.06],
    ]) {
      const dir = V(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
      const p = ball(r, patina, 0, 0, 0, 1, 1, 0.2, 8);
      p.position.set(0, DOME_Y, 0).addScaledVector(dir, DOME_R * 1.01);
      p.quaternion.setFromUnitVectors(V(0, 0, 1), dir);
      this.body.add(p);
    }

    // windows: the open front one is Egon's front door, the others still have glass
    this.body.add(mesh(new THREE.TorusGeometry(0.21, 0.05, 8, 24), brass, 0, WIN_Y, WIN_Z - 0.012));
    const glass = mat('#2b4a52', { roughness: 0.15, metalness: 0.3, emissive: '#0e2a30', emissiveIntensity: 0.4 });
    for (const s of [-1, 1]) {
      const w = pivot(s * DOME_R, DOME_Y + 0.02, 0.02);
      w.rotation.y = (s * Math.PI) / 2;
      w.add(mesh(new THREE.TorusGeometry(0.12, 0.03, 6, 18), brass));
      w.add(mesh(new THREE.CircleGeometry(0.115, 16), glass, 0, 0, 0.008));
      for (const k of [-1, 1]) w.add(mesh(new THREE.BoxGeometry(0.022, 0.23, 0.022), brass, k * 0.045, 0, 0.02));
      this.body.add(w);
    }
    const top = pivot(0, DOME_Y + DOME_R * Math.sin(0.85), DOME_R * Math.cos(0.85));
    top.rotation.x = -0.85;
    top.add(mesh(new THREE.TorusGeometry(0.085, 0.025, 6, 16), brass));
    top.add(mesh(new THREE.CircleGeometry(0.08, 14), glass, 0, 0, 0.008));
    this.body.add(top);

    // air valve with a cut-off hose trailing behind
    const valve = mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.18, 8), brass, 0, DOME_Y + 0.25, -0.36);
    valve.rotation.x = -0.75;
    this.body.add(valve);
    const hose = new THREE.CatmullRomCurve3([V(0, DOME_Y + 0.31, -0.43), V(0, DOME_Y + 0.33, -0.62), V(0.02, DOME_Y - 0.05, -0.82), V(0.06, -LEG_H + 0.05, -0.95), V(0.14, -LEG_H + 0.04, -1.1)]);
    this.body.add(mesh(new THREE.TubeGeometry(hose, 24, 0.045, 6), mat('#3d3732', { roughness: 0.9 })));
    const end = hose.getPoint(1);
    const coupling = mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.07, 8), brass, end.x, end.y, end.z);
    coupling.quaternion.setFromUnitVectors(V(0, 1, 0), hose.getTangent(1));
    this.body.add(coupling);

    // what peeks out of the front window
    this.face = pivot(0, WIN_Y, WIN_Z);
    this.body.add(this.face);
    this.face.add(ball(0.15, crab, 0, -0.02, -0.02, 1.1, 0.9, 0.75, 14));
    for (const s of [-1, 1]) {
      const stalk = pivot(s * 0.065, 0.05, 0.03);
      const stem = capsule(0.026, 0.15, crab, 0, 0.1, 0);
      stalk.add(stem);
      const eye = pivot(0, 0.22, 0);
      eye.add(ball(0.068, mat('#ffffff', { roughness: 0.4 }), 0, 0, 0, 1, 1, 1, 12));
      const iris = pivot();
      iris.add(ball(0.036, mat('#141414'), 0, 0, 0.055, 1, 1, 0.5, 8));
      eye.add(iris);
      const lid = mesh(new THREE.SphereGeometry(0.075, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), crab);
      eye.add(lid);
      const brow = mesh(new THREE.BoxGeometry(0.12, 0.03, 0.045), mat('#6b2d17'), 0, 0.07, 0.045);
      brow.rotation.set(0.25, 0, s * 0.4);
      eye.add(brow);
      stalk.add(eye);
      this.face.add(stalk);
      this.stalks.push({ g: stalk, stem, eye, s });
      this.irises.push(iris);
      this.lids.push(lid);
    }
    // a grumpy downturned mouth
    this.mouth = mesh(new THREE.TorusGeometry(0.045, 0.013, 6, 12, Math.PI), mat('#4a1a10'), 0, -0.085, 0.1);
    this.face.add(this.mouth);

    // claws: a big one (his right) and a small one
    for (const s of [-1, 1]) {
      const big = s < 0;
      const k = big ? 1.25 : 0.85;
      const arm = pivot(s * 0.12, -0.09, 0);
      const tip = V(s * 0.1, -0.05, 0.17);
      arm.add(limb(V(0, 0, 0), tip, 0.035, crab));
      const claw = pivot(tip.x, tip.y, tip.z);
      claw.add(ball(0.085 * k, crab, 0, 0, 0.04 * k, 0.85, 0.7, 1.3, 10));
      const fixed = mesh(new THREE.ConeGeometry(0.035 * k, 0.13 * k, 6), crab, 0, -0.02 * k, 0.16 * k);
      fixed.rotation.x = Math.PI / 2;
      claw.add(fixed);
      const finger = pivot(0, 0.03 * k, 0.09 * k);
      const f = mesh(new THREE.ConeGeometry(0.03 * k, 0.12 * k, 6), crabDark, 0, 0, 0.06 * k);
      f.rotation.x = Math.PI / 2;
      finger.add(f);
      claw.add(finger);
      claw.rotation.y = -s * 0.25;
      arm.add(claw);
      this.face.add(arm);
      this.claws.push({ arm, finger, s, big });
    }
    this.update(0, 0);
  }

  /** Sets `hide` without the slow emerging animation (e.g. hidden from the start of a scene). */
  hideAt(h: number): void {
    this.hide = this.hideNow = h;
  }

  update(dt: number, time: number): void {
    const p = this.root.position;
    const t = this.lookTarget;
    const yaw = this.faceYaw ?? (t && Math.hypot(t.x - p.x, t.z - p.z) > 0.3 ? Math.atan2(t.x - p.x, t.z - p.z) : this.homeYaw);
    this.root.rotation.y = dampAngle(this.root.rotation.y, yaw, 5, dt);

    // retreating is quick, coming out again is slow and suspicious
    this.hideNow += (this.hide - this.hideNow) * (1 - Math.exp(-(this.hide > this.hideNow ? 14 : 3) * dt));
    const h = this.hideNow;
    // in stages, so nothing pokes through the helmet: the eyes swing down in front of the window and the claws fold in,
    // then the face backs into the dark (only the eyes stay at the window: peeking), then the eyes follow
    const a = smooth(h / 0.25);
    const b = smooth((h - 0.25) / 0.35);
    const c = smooth((h - 0.6) / 0.4);
    const talk = this.talking ? Math.sin(time * 10) : 0;
    this.face.position.set(0, WIN_Y + talk * 0.012 - a * 0.05, WIN_Z - b * 0.3 - c * 0.22);
    this.face.scale.setScalar(1 - h * 0.15);
    this.mouth.scale.y = this.talking ? 0.5 + Math.abs(Math.sin(time * 11)) * 0.9 : 1;
    this.stalks.forEach((st, i) => {
      const rx = 0.25 + (Math.sin(time * 1.3 + i * 1.7) * 0.06 + talk * 0.05) * (1 - a) + a * 1.1 - c;
      st.g.rotation.set(rx, 0, -st.s * 0.18 * (1 - a * 0.5));
      const len = 0.22 - c * 0.1;
      st.eye.position.y = len;
      st.eye.rotation.x = -rx;
      st.stem.position.y = (0.1 * len) / 0.22;
      st.stem.scale.y = len / 0.22;
    });

    this.body.position.y = LEG_H + (this.walking ? Math.abs(Math.sin(time * 14)) * 0.025 : Math.sin(time * 1.6) * 0.008);
    this.body.rotation.z = this.walking ? Math.sin(time * 14) * 0.04 : 0;
    for (const l of this.legs) {
      const ph = time * 16 + l.i * 2.1 + (l.s > 0 ? Math.PI : 0);
      l.g.rotation.y = this.walking ? Math.sin(ph) * 0.3 : Math.sin(time * 0.7 + l.i * 1.3) * 0.03;
      l.g.rotation.z = this.walking ? l.s * Math.max(0, Math.cos(ph)) * 0.3 : 0;
    }

    this.snapIn -= dt;
    if (this.snapIn <= 0 && this.snapT < 0) {
      this.snapT = 0;
      this.snapIn = 3 + Math.random() * 4;
    }
    if (this.snapT >= 0) this.snapT += dt;
    if (this.snapT > 0.5) this.snapT = -1;
    for (const cl of this.claws) {
      const gest = this.talking && cl.big ? 0.3 + Math.sin(time * 4.5) * 0.25 : 0;
      cl.arm.position.z = -b * 0.42;
      cl.arm.rotation.y = -cl.s * 0.5 * a;
      cl.arm.rotation.x = (-0.1 - gest + Math.sin(time * 1.1 + (cl.big ? 0 : 2)) * 0.04) * (1 - a);
      const snapping = h < 0.2 && this.snapT >= 0 && (cl.big || this.snapT > 0.25);
      cl.finger.rotation.x = snapping ? -0.55 * Math.abs(Math.sin(this.snapT * Math.PI * 4)) : this.talking ? -0.2 - 0.2 * Math.sin(time * 9 + (cl.big ? 0 : 1)) : -0.06;
    }

    this.blinkIn -= dt;
    const blink = this.blinkIn < 0.12 && this.blinkIn > 0;
    if (this.blinkIn <= 0) this.blinkIn = 2.2 + Math.random() * 3;
    for (const l of this.lids) l.rotation.x = blink ? 1.6 : 0.42;
    for (const e of this.irises) aimEye(e, this.lookTarget, 0.6, 0.5, dt);
  }
}

function smooth(x: number): number {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
}
