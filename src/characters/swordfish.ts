import * as THREE from 'three';
import { dampAngle, ease, tween } from '../engine/tween';
import { aimEye, ball, capsule, mat, mesh, pivot } from './parts';

const DARK = new THREE.Color('#27406b');
const LIGHT = new THREE.Color('#cdd8e2');
const BILL = '#3c4a5e';
const FIN = '#22385e';
const BERET = '#c8202f';

/** Where the bill points when he is at rest: forward and a little up (radians from straight up). */
const TILT = 1.25;
/** A big fish: his eyes nearly level with Poly's when Poly stands on the pontoon. */
const SCALE = 1.3;

const rot = <T extends THREE.Object3D>(o: T, x: number, y = 0, z = 0): T => {
  o.rotation.set(x, y, z);
  return o;
};

/** Vertex colours: dark on the back of the fish, silver on the belly; `dark` returns 0…1 per vertex. */
function twoTone(geo: THREE.BufferGeometry, dark: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const k = THREE.MathUtils.clamp(dark(pos.getX(i), pos.getY(i), pos.getZ(i)), 0, 1);
    c.copy(LIGHT).lerp(DARK, k);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/** Back-to-belly gradient of a body of revolution around y (+z is the belly). */
const backShade = (bias: number) => (x: number, _y: number, z: number) => {
  const r = Math.hypot(x, z);
  return r < 1e-4 ? 0.5 : (bias - z / r) / 0.7;
};

/**
 * Snout and bill in one piece along +y: the round, two-tone snout narrows into a long flat sword
 * (wide sideways, thin top to bottom).
 */
function snoutGeo(): THREE.BufferGeometry {
  const prof = [
    [0.001, -0.12],
    [0.15, -0.08],
    [0.165, 0.0],
    [0.14, 0.12],
    [0.1, 0.24],
    [0.066, 0.34],
    [0.05, 0.46],
    [0.04, 0.7],
    [0.028, 0.95],
    [0.013, 1.15],
    [0.001, 1.26],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(prof, 16);
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const bill = new THREE.Color(BILL);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = THREE.MathUtils.smoothstep(y, 0.26, 0.42);
    pos.setXYZ(i, x * (0.74 + 0.26 * k), y, z * (1 - 0.62 * k));
    const r = Math.hypot(x, z);
    c.copy(LIGHT).lerp(DARK, THREE.MathUtils.clamp((0.15 - (r < 1e-4 ? 0 : z / r)) / 0.7, 0, 1));
    c.lerp(bill, THREE.MathUtils.smoothstep(y, 0.3, 0.4));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/** An open cone with a wavy hem: one ruffle of the jabot. */
function frillGeo(r: number, h: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(r, h, 56, 1, true);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) continue;
    const a = Math.atan2(pos.getX(i), pos.getZ(i));
    pos.setY(i, pos.getY(i) + Math.sin(a * 8) * 0.011);
  }
  geo.computeVertexNormals();
  return geo;
}

/** A thin fin from a 2D outline (u backwards/outwards, v up), centred on its plane. */
function finGeo(pts: [number, number][], depth = 0.03): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -depth / 2);
  return g;
}

type ActionKind = 'salute' | 'lunge' | 'parry' | 'bow' | 'hit' | 'laugh' | 'nod';

/**
 * Maestro Espadon, the swordfish fencing master of the harbour basin. He stands upright in the water by his
 * pontoon, his bill doubling as the foil; red beret, waxed handlebar moustache, white jabot and a great deal
 * of self-esteem.
 */
export class Swordfish {
  readonly root = new THREE.Group();
  readonly head: THREE.Group;
  talking = false;
  lookTarget: THREE.Vector3 | null = null;
  faceYaw: number | null = null;
  /** En garde: bill levelled at the opponent, fins up. */
  guard = false;
  private inner = new THREE.Group();
  private neck: THREE.Group;
  private snout: THREE.Group;
  private jaw: THREE.Group;
  private billTipObj: THREE.Object3D;
  private fins: { g: THREE.Group; s: number }[] = [];
  private irises: THREE.Group[] = [];
  private lids: THREE.Mesh[] = [];
  private ring: THREE.Mesh;
  private action: { kind: ActionKind; t: number; dur: number; side: number } | null = null;
  private blinkIn = 2;
  private blinkT = -1;

  constructor() {
    this.root.name = 'espadon';
    this.root.add(this.inner);
    this.inner.scale.setScalar(SCALE);
    const skin = mat('#ffffff', { vertexColors: true, roughness: 0.45, metalness: 0.15 });
    const fin = mat(FIN, { roughness: 0.6, side: THREE.DoubleSide });
    const black = mat('#141414');
    const white = mat('#f7f5ef', { side: THREE.DoubleSide });

    // the body, upright, the belly towards the opponent; most of it under water
    const prof = [
      [0.08, -1.0],
      [0.2, -0.7],
      [0.3, -0.3],
      [0.35, 0.1],
      [0.36, 0.45],
      [0.33, 0.8],
      [0.28, 1.08],
      [0.2, 1.3],
      [0.02, 1.42],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const bodyGeo = twoTone(new THREE.LatheGeometry(prof, 20), backShade(0.25));
    const body = mesh(bodyGeo, skin);
    body.scale.x = 0.72;
    this.inner.add(body);

    // a tall sickle of a dorsal fin down his back, and the pectoral fins he uses as hands
    const dorsal = mesh(
      finGeo([
        [0, 0],
        [0.02, 0.5],
        [0.5, 0.92],
        [0.36, 0.48],
        [0.22, 0.04],
      ]),
      fin,
      0,
      0.55,
      -0.26,
    );
    dorsal.rotation.y = Math.PI / 2;
    this.inner.add(dorsal);
    for (const s of [-1, 1]) {
      const g = pivot(s * 0.22, 0.82, 0.06);
      const f = mesh(
        finGeo([
          [0, 0.02],
          [0.08, -0.12],
          [0.05, -0.5],
          [-0.02, -0.12],
          [-0.03, 0],
        ]),
        fin,
      );
      f.rotation.y = s * 0.35;
      g.add(f);
      this.inner.add(g);
      this.fins.push({ g, s });
    }
    // the jabot: three white frills under the chin
    for (let i = 0; i < 3; i++) {
      const fr = mesh(frillGeo(0.1 + i * 0.025, 0.11), white, 0, 1.12 - i * 0.085, 0.27 + i * 0.015);
      fr.rotation.x = -0.4;
      fr.scale.set(1, 1, 0.55);
      this.inner.add(fr);
    }
    this.inner.add(ball(0.035, mat('#d4af37', { metalness: 0.6, roughness: 0.3 }), 0, 1.15, 0.31));

    // head: neck → head (upright frame, looks around) → snout (tilted, with the bill and the jaw)
    this.neck = pivot(0, 1.2, 0.02);
    this.inner.add(this.neck);
    this.head = pivot(0, 0.04, 0);
    this.neck.add(this.head);
    const headGeo = twoTone(new THREE.SphereGeometry(0.24, 18, 12), (x, y, z) => {
      const r = Math.hypot(x, z);
      return 0.45 - (r < 1e-4 ? 0 : z / r) * 0.8 + y * 3;
    });
    const skull = mesh(headGeo, skin, 0, 0.08, 0.03);
    skull.scale.set(0.76, 1, 1.12);
    this.head.add(skull);

    this.snout = pivot(0, 0.1, 0.2);
    this.snout.rotation.x = TILT;
    this.head.add(this.snout);
    this.snout.add(mesh(snoutGeo(), skin));
    this.billTipObj = pivot(0, 1.25, 0);
    this.snout.add(this.billTipObj);
    this.jaw = pivot(0, -0.03, 0.105);
    this.snout.add(this.jaw);
    const jawM = mesh(new THREE.ConeGeometry(0.08, 0.34, 10), mat('#b9c5d0', { roughness: 0.5 }), 0, 0.16, 0);
    jawM.scale.z = 0.55;
    this.jaw.add(jawM);
    this.jaw.add(mesh(new THREE.ConeGeometry(0.055, 0.28, 8), mat('#7a2630'), 0, 0.14, -0.028));
    // a waxed handlebar moustache over the mouth, kept level by a counter-rotated pivot
    const tache = pivot(0, 0.22, 0.1);
    tache.rotation.x = -TILT;
    this.snout.add(tache);
    const wax = mat('#141414', { roughness: 0.3 });
    tache.add(ball(0.034, wax, 0, 0, 0, 1.3, 0.8, 0.9, 10));
    const up = 0.18;
    for (const s of [-1, 1]) {
      // a tapered strand sweeping out and up, then a tight curl
      const strand = mesh(new THREE.ConeGeometry(0.028, 0.21, 8), wax, s * 0.105 * Math.cos(up), 0.105 * Math.sin(up), -0.01);
      strand.rotation.z = -s * (Math.PI / 2 - up);
      tache.add(strand);
      const curl = mesh(new THREE.TorusGeometry(0.024, 0.009, 5, 14, Math.PI * 1.45), wax, s * 0.205, 0.04 + 0.024, -0.01);
      curl.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI * 0.05;
      tache.add(curl);
    }

    // big round eyes, a little haughty
    for (const s of [-1, 1]) {
      const eye = pivot(s * 0.15, 0.13, 0.13);
      eye.rotation.y = s * 0.5;
      eye.add(ball(0.085, mat('#f4f6f8', { roughness: 0.3 }), 0, 0, 0, 1, 1, 1, 14));
      const iris = pivot();
      iris.add(ball(0.05, mat('#16212f'), 0, 0, 0.07, 1, 1, 0.5, 12));
      iris.add(ball(0.015, mat('#ffffff'), 0.018, 0.02, 0.092, 1, 1, 0.5, 6));
      eye.add(iris);
      const lid = mesh(new THREE.SphereGeometry(0.092, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), mat(DARK.getStyle()));
      eye.add(lid);
      // brows: one cocked
      const brow = capsule(0.016, 0.1, black, 0, 0.11, 0.03);
      brow.rotation.z = Math.PI / 2 + s * (s > 0 ? 0.35 : 0.1);
      eye.add(brow);
      this.irises.push(iris);
      this.lids.push(lid);
      this.head.add(eye);
    }
    // a red beret, worn rakishly
    const beret = pivot(0.04, 0.29, -0.03);
    beret.rotation.set(-0.15, 0, -0.28);
    beret.add(ball(0.2, mat(BERET), 0, 0, 0, 1, 0.34, 1, 16));
    beret.add(rot(mesh(new THREE.TorusGeometry(0.15, 0.025, 6, 20), mat('#8e1520'), 0, -0.04, 0), Math.PI / 2));
    beret.add(capsule(0.012, 0.04, mat('#8e1520'), 0, 0.07, 0));
    this.head.add(beret);

    // the ripple where he meets the water
    this.ring = mesh(
      new THREE.TorusGeometry(0.36, 0.04, 6, 28),
      new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, roughness: 0.4 }),
      0,
      0.02,
      0,
    );
    this.ring.rotation.x = Math.PI / 2;
    this.ring.castShadow = false;
    this.root.add(this.ring);
    this.update(0, 0);
  }

  /** World position of the tip of his bill. */
  billTip(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.billTipObj.getWorldPosition(out);
  }

  private play(kind: ActionKind, dur: number, side = 1): Promise<void> {
    const a = { kind, t: 0, dur, side };
    this.action = a;
    return tween(dur, () => {}, ease.linear).then(() => {
      if (this.action === a) this.action = null;
    });
  }

  /** Bill up before the face, then swept down: the fencer's salute. */
  salute(): Promise<void> {
    return this.play('salute', 1.5);
  }
  lunge(): Promise<void> {
    return this.play('lunge', 0.7);
  }
  /** Beats the opponent's blade aside to his left (−1) or right (+1). */
  parry(side = 1): Promise<void> {
    return this.play('parry', 0.6, side);
  }
  bow(): Promise<void> {
    return this.play('bow', 1.5);
  }
  hit(): Promise<void> {
    return this.play('hit', 0.8);
  }
  laugh(): Promise<void> {
    return this.play('laugh', 1.6);
  }
  nod(): Promise<void> {
    return this.play('nod', 0.7);
  }

  update(dt: number, time: number): void {
    if (this.faceYaw !== null) this.root.rotation.y = dampAngle(this.root.rotation.y, this.faceYaw, 4, dt);
    const g = this.guard ? 1 : 0;
    let tilt = TILT + g * 0.2;
    let neckX = Math.sin(time * 1.1) * 0.03 + (this.talking ? Math.sin(time * 4.3) * 0.05 : 0);
    let neckY = 0;
    let open = this.talking ? 0.08 + Math.abs(Math.sin(time * 10)) * 0.3 : 0.02;
    let z = g * 0.1;
    let lean = -g * 0.05;
    let bob = Math.sin(time * 1.6) * 0.04;
    let lidOpen = -0.3;
    // fins: [spread, forward] per side (−1, +1)
    const spread = [0.35, 0.35];
    const fwd = [0.1, 0.1];
    if (g) {
      // the free fin raised behind, the other on the hip
      spread[1] = 1.9;
      fwd[1] = -0.5;
      spread[0] = 0.9;
      fwd[0] = -0.6;
    } else if (this.talking) {
      spread[1] = 0.8 + Math.sin(time * 3.1) * 0.35;
      fwd[1] = 0.6;
    }
    const a = this.action;
    if (a) {
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      const hump = Math.sin(k * Math.PI);
      switch (a.kind) {
        case 'salute': {
          // up to the face (k 0…0.35), hold, sweep down (0.55…0.8), back
          const up = Math.min(1, k / 0.25) * (1 - THREE.MathUtils.smoothstep(k, 0.45, 0.65));
          const down = THREE.MathUtils.smoothstep(k, 0.5, 0.7) * (1 - THREE.MathUtils.smoothstep(k, 0.82, 1));
          tilt = TILT - 1.15 * up + 0.7 * down;
          spread[1] = 0.35 + 1.2 * up;
          fwd[1] = 0.1 + 0.9 * up;
          lean = 0.15 * down;
          break;
        }
        case 'lunge': {
          const thrust = k < 0.35 ? ease.out(k / 0.35) : 1 - ease.inOut((k - 0.35) / 0.65);
          z += 0.55 * thrust;
          lean += 0.22 * thrust;
          tilt = TILT + 0.2 + 0.15 * thrust;
          spread[1] = 1.9 + 0.4 * thrust;
          fwd[1] = -0.8;
          break;
        }
        case 'parry':
          neckY = a.side * 0.55 * Math.sin(Math.min(1, k * 1.6) * Math.PI);
          tilt = TILT + 0.15;
          break;
        case 'bow':
          lean = 0.45 * hump;
          tilt = TILT + 0.45 * hump;
          spread[1] = 0.35 + 0.9 * hump;
          fwd[1] = 0.1 + 1.3 * hump;
          spread[0] = 0.35 + 1.1 * hump;
          fwd[0] = 0.1 - 1.2 * hump;
          lidOpen = -0.3 + 1.25 * hump;
          break;
        case 'hit':
          z -= 0.35 * hump;
          lean -= 0.3 * hump;
          neckY = Math.sin(a.t * 30) * 0.25 * (1 - k);
          lidOpen = -0.3 - 0.5 * hump;
          spread[0] = spread[1] = 0.35 + 1.2 * hump;
          open = 0.5 * hump;
          break;
        case 'laugh':
          neckX -= 0.35 * hump;
          open = 0.35 + 0.25 * Math.abs(Math.sin(a.t * 14));
          bob += Math.abs(Math.sin(a.t * 12)) * 0.08 * hump;
          spread[0] = spread[1] = 0.35 + 0.5 * hump;
          fwd[0] = fwd[1] = 0.6 * hump;
          lidOpen = -0.3 + 1.1 * hump;
          break;
        case 'nod':
          neckX += Math.sin(k * Math.PI * 2) * 0.22;
          break;
      }
    }
    const kk = 1 - Math.exp(-12 * dt);
    this.inner.position.y = bob;
    this.inner.position.z += (z - this.inner.position.z) * kk;
    this.inner.rotation.x += (lean - this.inner.rotation.x) * kk;
    this.inner.rotation.z = Math.sin(time * 0.9) * 0.025;
    this.neck.rotation.x += (neckX - this.neck.rotation.x) * kk;
    this.neck.rotation.y += (neckY - this.neck.rotation.y) * Math.min(1, dt * 18);
    this.snout.rotation.x += (tilt - this.snout.rotation.x) * kk;
    this.jaw.rotation.x += (open - this.jaw.rotation.x) * Math.min(1, dt * 20);
    for (const f of this.fins) {
      const i = f.s > 0 ? 1 : 0;
      const wave = Math.sin(time * 2.2 + i * 1.7) * 0.06;
      f.g.rotation.z += (f.s * (spread[i] + wave) - f.g.rotation.z) * kk;
      f.g.rotation.x += (-fwd[i] - f.g.rotation.x) * kk;
    }
    const rs = 1 + Math.sin(time * 2.4) * 0.06;
    this.ring.scale.set(rs * 0.85 * SCALE, rs * 1.05 * SCALE, SCALE);
    this.ring.position.z = this.inner.position.z;

    this.blinkIn -= dt;
    if (this.blinkIn <= 0 && this.blinkT < 0) {
      this.blinkT = 0;
      this.blinkIn = 2.5 + Math.random() * 3;
    }
    let lid = lidOpen;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const b = this.blinkT / 0.16;
      lid = lidOpen + (1.6 - lidOpen) * Math.sin(Math.min(1, b) * Math.PI);
      if (b >= 1) this.blinkT = -1;
    }
    for (const l of this.lids) l.rotation.x = lid;
    aimEye(this.head, this.lookTarget, 0.6, 0.35, dt);
    for (const e of this.irises) aimEye(e, this.lookTarget, 0.45, 0.35, dt);
  }
}
