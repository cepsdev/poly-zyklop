import * as THREE from 'three';
import { aimEye, ball, limb, mat, mesh, pivot } from './parts';

const SKIN = '#9a4d9a';
const SPOT = '#7b3579';
const UNDER = '#f3c4d7';
const SCARF = '#17908c';
const GOLD = '#e6b740';
/** Eyeshadow. */
const LID = '#c983dc';

/** Half the distance between the seams of the magic square (tiles 1.08 wide, 1.18 apart). */
const SEAM = 0.59;
/** Half the width of the square's stone base. */
const EDGE = 1.95;
/** Where she holds her crystal ball. */
const BALL = new THREE.Vector3(0, 0.56, 0.8);
const CTRL = 7;

const UP = new THREE.Vector3(0, 1, 0);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const cr = (a: number, b: number, c: number, d: number, t: number, t2: number, t3: number) =>
  0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);

function lerpAll(a: THREE.Vector3[], b: THREE.Vector3[], f: number): void {
  for (let i = 0; i < a.length; i++) a[i].lerp(b[i], f);
}

/** One octopus arm: a tapered tube along a Catmull-Rom spline through `ctrl`, with pale suckers underneath. */
class Arm {
  readonly mesh: THREE.Mesh;
  readonly ctrl = Array.from({ length: CTRL }, () => new THREE.Vector3());
  private pts: THREE.Vector3[];
  private radii: number[];
  private pos: THREE.BufferAttribute;
  private nor: THREE.BufferAttribute;
  private cos: number[] = [];
  private sin: number[] = [];
  private T = new THREE.Vector3();
  private N = new THREE.Vector3();
  private B = new THREE.Vector3();

  constructor(
    private rings = 18,
    private radial = 8,
  ) {
    const nv = rings * (radial + 1);
    this.pos = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const col = new Float32Array(nv * 3);
    const top = new THREE.Color(SKIN);
    const under = new THREE.Color(UNDER);
    const c = new THREE.Color();
    for (let j = 0; j <= radial; j++) {
      const th = (j / radial) * Math.PI * 2;
      this.cos.push(Math.cos(th));
      this.sin.push(Math.sin(th));
    }
    for (let i = 0; i < rings; i++)
      for (let j = 0; j <= radial; j++) {
        // the frame's binormal points to the underside of the arm
        c.copy(top).lerp(under, Math.max(0, this.sin[j]) ** 2);
        c.toArray(col, (i * (radial + 1) + j) * 3);
      }
    const idx: number[] = [];
    for (let i = 0; i < rings - 1; i++)
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const geo = new THREE.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('normal', this.nor);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.mesh = new THREE.Mesh(geo, mat('#ffffff', { vertexColors: true }));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.radii = Array.from({ length: rings }, (_, i) => 0.014 + 0.086 * Math.pow(1 - i / (rings - 1), 0.9));
    this.pts = Array.from({ length: rings }, () => new THREE.Vector3());
  }

  update(): void {
    const { ctrl, pts, rings, radial, T, N, B } = this;
    const n = ctrl.length - 1;
    for (let i = 0; i < rings; i++) {
      const u = (i / (rings - 1)) * n;
      const s = Math.min(n - 1, Math.floor(u));
      const t = u - s;
      const t2 = t * t;
      const t3 = t2 * t;
      const p0 = ctrl[Math.max(0, s - 1)];
      const p1 = ctrl[s];
      const p2 = ctrl[s + 1];
      const p3 = ctrl[Math.min(n, s + 2)];
      pts[i].set(cr(p0.x, p1.x, p2.x, p3.x, t, t2, t3), cr(p0.y, p1.y, p2.y, p3.y, t, t2, t3), cr(p0.z, p1.z, p2.z, p3.z, t, t2, t3));
    }
    const P = this.pos.array as Float32Array;
    const Q = this.nor.array as Float32Array;
    for (let i = 0; i < rings; i++) {
      T.subVectors(pts[Math.min(rings - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      if (i === 0) {
        N.crossVectors(T, UP);
        if (N.lengthSq() < 1e-6) N.set(1, 0, 0);
        N.normalize();
      } else N.addScaledVector(T, -N.dot(T)).normalize();
      B.crossVectors(T, N);
      const r = this.radii[i];
      const c = pts[i];
      for (let j = 0; j <= radial; j++) {
        const k = (i * (radial + 1) + j) * 3;
        const dx = N.x * this.cos[j] + B.x * this.sin[j];
        const dy = N.y * this.cos[j] + B.y * this.sin[j];
        const dz = N.z * this.cos[j] + B.z * this.sin[j];
        P[k] = c.x + dx * r;
        P[k + 1] = c.y + dy * r;
        P[k + 2] = c.z + dz * r;
        Q[k] = dx;
        Q[k + 1] = dy;
        Q[k + 2] = dz;
      }
    }
    this.pos.needsUpdate = true;
    this.nor.needsUpdate = true;
  }
}

interface ArmDef {
  /** The corner of the centre tile the arm passes. */
  sx: number;
  sz: number;
  /** Runs outwards along x (else along z). */
  alongX: boolean;
  /** One of the two arms in front of her that gesture and hold the crystal ball. */
  front: boolean;
}

/**
 * Madame Oktavia – an octopus fortune-teller with a headscarf and a crystal ball.
 * She sits on the centre (the 0) of her 3×3 magic square, her eight arms along the eight seams between the tiles.
 * The root is placed at the centre of the square on top of the tiles, facing local +z.
 */
export class Oktavia {
  readonly root = new THREE.Group();
  talking = false;
  /** She turns her head (not her arms) towards it. */
  lookTarget: THREE.Vector3 | null = null;
  /** 0 = sitting on the magic square, 1 = swimming (arms trailing behind). */
  swim = 0;
  /** Holds up her crystal ball. */
  gazing = false;
  private upper = new THREE.Group();
  private mantle: THREE.Mesh;
  private arms: { def: ArmDef; arm: Arm; lift: number }[] = [];
  private irises: THREE.Group[] = [];
  private lids: THREE.Mesh[] = [];
  private mouth: THREE.Mesh;
  private coins: THREE.Group[] = [];
  private crystal: THREE.Group;
  private swirl: THREE.Mesh;
  private glow: THREE.MeshStandardMaterial;
  private hold = 0;
  private blinkIn = 3;
  private pa = Array.from({ length: CTRL }, () => new THREE.Vector3());
  private pb = Array.from({ length: CTRL }, () => new THREE.Vector3());
  private pc = Array.from({ length: CTRL }, () => new THREE.Vector3());
  private tmp = new THREE.Vector3();

  constructor() {
    this.root.name = 'oktavia';
    const skin = mat(SKIN);
    for (const [sx, sz] of [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ])
      for (const alongX of [true, false]) {
        const arm = new Arm();
        this.root.add(arm.mesh);
        this.arms.push({ def: { sx, sz, alongX, front: sz > 0 && !alongX }, arm, lift: 0 });
      }
    // the web where the arms meet
    this.root.add(ball(0.44, skin, 0, 0.13, 0, 1, 0.42, 1, 18));

    const u = this.upper;
    this.root.add(u);
    u.add(ball(0.4, skin, 0, 0.5, 0.04, 1.05, 0.85, 0.98, 20));
    this.mantle = ball(0.46, skin, 0, 0.98, -0.16, 0.95, 1.18, 1.05, 20);
    this.mantle.rotation.x = -0.32;
    u.add(this.mantle);
    const spot = mat(SPOT);
    for (const [a, e, r] of [
      [0.45, 0.75, 0.08],
      [-0.6, 0.55, 0.065],
      [2.2, 0.3, 0.1],
      [-2.4, 0.65, 0.085],
      [3.0, -0.05, 0.07],
      [1.45, 0.95, 0.06],
      [-1.5, 0.9, 0.07],
      [1.6, 0.1, 0.06],
    ]) {
      const dir = V(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
      const m = ball(r, spot, 0, 0, 0, 1, 1, 0.25, 8);
      m.position.copy(dir).multiplyScalar(0.462);
      m.quaternion.setFromUnitVectors(V(0, 0, 1), dir);
      this.mantle.add(m);
    }

    // big eyes with octopus pupils, half-closed lids and lashes: very mysterious
    const lash = mat('#1d1020');
    for (const s of [-1, 1]) {
      const e = pivot(s * 0.2, 0.6, 0.33);
      e.rotation.y = s * 0.22;
      e.add(ball(0.125, mat('#ffffff', { roughness: 0.35 }), 0, 0, 0, 1, 1, 0.85, 16));
      const iris = pivot();
      iris.add(ball(0.085, mat('#e2a52a', { roughness: 0.35 }), 0, 0, 0.075, 1, 1, 0.45, 14));
      iris.add(mesh(new THREE.BoxGeometry(0.1, 0.028, 0.02), mat('#161616'), 0, 0, 0.11));
      iris.add(ball(0.022, mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.6 }), 0.04, -0.032, 0.113, 1, 1, 1, 6));
      e.add(iris);
      const lid = mesh(new THREE.SphereGeometry(0.135, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(LID));
      lid.add(limb(V(s * 0.076, 0, 0.11), V(s * 0.11, 0.018, 0.16), 0.008, lash));
      lid.add(limb(V(s * 0.114, 0, 0.072), V(s * 0.165, 0.018, 0.105), 0.008, lash));
      e.add(lid);
      u.add(e);
      this.irises.push(iris);
      this.lids.push(lid);
    }
    this.mouth = mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 12, Math.PI), mat('#4a1630'), 0, 0.36, 0.39);
    this.mouth.rotation.z = Math.PI;
    u.add(this.mouth);

    // headscarf with a ruby and a fringe of gold coins
    const band = pivot(0, 0.83, -0.1);
    band.rotation.x = -0.3;
    const scarf = mat(SCARF);
    const gold = mat(GOLD, { metalness: 0.5, roughness: 0.35 });
    const ring = mesh(new THREE.TorusGeometry(0.44, 0.075, 8, 28), scarf);
    ring.rotation.x = Math.PI / 2;
    ring.scale.y = 1.12;
    band.add(ring);
    const trim = mesh(new THREE.TorusGeometry(0.445, 0.022, 6, 28), gold, 0, -0.065, 0);
    trim.rotation.x = Math.PI / 2;
    trim.scale.y = 1.12;
    band.add(trim);
    const front = 0.44 * 1.12 + 0.07;
    band.add(mesh(new THREE.IcosahedronGeometry(0.07, 0), mat('#e0303f', { roughness: 0.2, metalness: 0.2, flatShading: true }), 0, 0.01, front));
    band.add(mesh(new THREE.TorusGeometry(0.075, 0.018, 6, 14), gold, 0, 0.01, front - 0.02));
    band.add(ball(0.09, scarf, 0, 0, -0.55));
    for (const s of [-1, 1]) band.add(limb(V(0, 0, -0.56), V(s * 0.09, -0.32, -0.7), 0.035, scarf));
    for (const a of [0, -0.95, -1.2, -1.45, -1.7, 0.95, 1.2, 1.45, 1.7]) {
      const c = pivot(Math.sin(a) * 0.47, -0.085, Math.cos(a) * 0.47 * 1.12);
      c.rotation.y = a;
      const coin = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 10), gold, 0, -0.045, 0.012);
      coin.rotation.x = Math.PI / 2;
      c.add(coin);
      band.add(c);
      this.coins.push(c);
    }
    u.add(band);

    this.crystal = pivot(BALL.x, BALL.y, BALL.z);
    const glass = new THREE.MeshStandardMaterial({ color: '#d8f2ff', emissive: '#4fa6e0', emissiveIntensity: 0.35, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.7 });
    this.crystal.add(mesh(new THREE.SphereGeometry(0.17, 20, 14), glass));
    this.glow = new THREE.MeshStandardMaterial({ color: '#c38bff', emissive: '#a35cff', emissiveIntensity: 1.2, roughness: 0.4 });
    this.swirl = mesh(new THREE.IcosahedronGeometry(0.075, 1), this.glow);
    this.crystal.add(this.swirl);
    this.crystal.scale.setScalar(0.001);
    this.crystal.visible = false;
    this.root.add(this.crystal);
    this.update(0, 0);
  }

  /** Arms lying in the seams of the square, the tips draped over the edge of the stone base. */
  private sitPose(d: ArmDef, k: number, t: number, out: THREE.Vector3[]): void {
    const ox = d.alongX ? d.sx : 0;
    const oz = d.alongX ? 0 : d.sz;
    const cx = d.sx * SEAM;
    const cz = d.sz * SEAM;
    const along = (i: number, s: number, y: number) => out[i].set(cx + ox * s, y, cz + oz * s);
    const w = Math.sin(t * 1.1 + k * 1.7);
    out[0].set(d.sx * (d.alongX ? 0.3 : 0.18), 0.17, d.sz * (d.alongX ? 0.18 : 0.3));
    along(1, 0, 0.04);
    along(2, 0.45, 0.03 + Math.max(0, w) * 0.05);
    along(3, 0.9, 0.03 + Math.max(0, -w) * 0.04);
    along(4, EDGE - SEAM - 0.04, 0.01);
    along(5, EDGE - SEAM + 0.07, -0.2);
    along(6, EDGE - SEAM + 0.03 - 0.05 * (1 + Math.sin(t * 0.8 + k)), -0.42);
  }

  /** Upright in the water, the arms trailing behind and below. */
  private swimPose(d: ArmDef, k: number, t: number, out: THREE.Vector3[]): void {
    const a = Math.atan2(d.sx * (d.alongX ? 1 : 0.45), d.sz * (d.alongX ? 0.45 : 1));
    const bx = Math.sin(a) * 0.3;
    const bz = Math.cos(a) * 0.3;
    out[0].set(bx, 0.17, bz);
    for (let j = 1; j < CTRL; j++) {
      const w = Math.sin(t * 5 - j * 0.9 + k * 0.8) * 0.05 * j;
      out[j].set(bx * (1 - j * 0.08) + w * 0.3, 0.1 - j * 0.1 + w * 0.3, bz * 0.5 - j * 0.24);
    }
  }

  /** A front arm raised beside her head, waving as she speaks. */
  private gesturePose(d: ArmDef, t: number, out: THREE.Vector3[]): void {
    const s = d.sx;
    const sw = Math.sin(t * 3.1 + (s > 0 ? 0 : 1.6));
    out[0].set(s * 0.18, 0.17, 0.3);
    out[1].set(s * 0.42, 0.22, 0.46);
    out[2].set(s * 0.62, 0.48, 0.56 + sw * 0.05);
    out[3].set(s * 0.7, 0.8, 0.56 + sw * 0.08);
    out[4].set(s * 0.64, 1.02, 0.5 + sw * 0.1);
    out[5].set(s * 0.52, 1.1, 0.46);
    out[6].set(s * 0.45, 1.02, 0.5);
  }

  /** A front arm curled around the crystal ball. */
  private holdPose(d: ArmDef, out: THREE.Vector3[]): void {
    const s = d.sx;
    out[0].set(s * 0.18, 0.17, 0.3);
    out[1].set(s * 0.32, 0.22, 0.5);
    out[2].set(s * 0.3, 0.4, 0.72);
    out[3].set(s * 0.22, 0.52, 0.84);
    out[4].set(s * 0.14, 0.46, 0.97);
    out[5].set(s * 0.06, 0.41, 0.98);
    out[6].set(s * 0.03, 0.39, 0.92);
  }

  update(dt: number, time: number): void {
    const k3 = 1 - Math.exp(-3 * dt);
    this.hold += ((this.gazing ? 1 : 0) - this.hold) * k3;

    let yaw = 0;
    if (this.lookTarget) {
      const local = this.root.worldToLocal(this.tmp.copy(this.lookTarget));
      yaw = THREE.MathUtils.clamp(Math.atan2(local.x, Math.max(0.1, local.z)), -0.6, 0.6);
    }
    const u = this.upper;
    u.rotation.y += (yaw - u.rotation.y) * (1 - Math.exp(-4 * dt));
    u.rotation.x = -this.swim * 0.12 + (this.talking ? Math.sin(time * 5) * 0.03 : 0);
    u.rotation.z = Math.sin(time * 0.9) * 0.035 + (this.talking ? Math.sin(time * 2.3) * 0.03 : 0);
    u.position.y = Math.sin(time * 1.3) * 0.015;
    this.mantle.scale.y = 1.18 * (1 + Math.sin(time * 1.8) * 0.03);
    this.mouth.scale.y = this.talking ? 0.6 + Math.abs(Math.sin(time * 10)) * 1.1 : 1;
    const jingle = this.talking || this.swim > 0.1;
    this.coins.forEach((c, i) => (c.rotation.x = Math.sin(time * (jingle ? 9 : 2) + i * 1.3) * (jingle ? 0.25 : 0.06)));

    this.arms.forEach((a, k) => {
      const d = a.def;
      let target = 0;
      if (d.front) target = this.gazing ? 1 : this.talking ? 0.85 * (0.5 + 0.5 * Math.sin(time * 1.4 + (d.sx > 0 ? 0 : Math.PI))) : 0;
      a.lift += (target - a.lift) * (1 - Math.exp(-4 * dt));
      this.sitPose(d, k, time, this.pa);
      if (this.swim > 0.001) {
        this.swimPose(d, k, time, this.pb);
        lerpAll(this.pa, this.pb, this.swim);
      }
      if (d.front && a.lift > 0.001) {
        this.gesturePose(d, time, this.pb);
        if (this.hold > 0.001) {
          this.holdPose(d, this.pc);
          lerpAll(this.pb, this.pc, this.hold);
        }
        lerpAll(this.pa, this.pb, a.lift);
      }
      for (let j = 0; j < CTRL; j++) a.arm.ctrl[j].copy(this.pa[j]);
      a.arm.update();
    });

    const show = this.gazing && this.hold > 0.6 ? 1 : 0;
    const sc = this.crystal.scale.x + (show - this.crystal.scale.x) * (1 - Math.exp(-6 * dt));
    this.crystal.scale.setScalar(Math.max(0.001, sc));
    this.crystal.visible = sc > 0.01;
    this.glow.emissiveIntensity = 0.9 + Math.sin(time * 4) * 0.5;
    this.swirl.rotation.set(time * 0.7, time * 1.1, 0);

    this.blinkIn -= dt;
    const blink = this.blinkIn < 0.13 && this.blinkIn > 0;
    if (this.blinkIn <= 0) this.blinkIn = 2.8 + Math.random() * 3;
    for (const l of this.lids) l.rotation.x = blink ? 1.55 : this.talking ? -0.3 : -0.1;
    for (const e of this.irises) aimEye(e, this.lookTarget, 0.5, 0.4, dt);
  }
}
