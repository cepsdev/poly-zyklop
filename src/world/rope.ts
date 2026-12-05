import * as THREE from 'three';

const tmp = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Point at t ∈ [0, 1] on a line from a to b that sags by `sag` in the middle (a parabola, close enough to a catenary). */
function sagPoint(a: THREE.Vector3, b: THREE.Vector3, sag: number, t: number, out: THREE.Vector3): THREE.Vector3 {
  out.lerpVectors(a, b, t);
  out.y -= 4 * sag * t * (1 - t);
  return out;
}

/** A hanging rope between two points whose ends can move (the ship bobs at its mooring). */
export class Rope {
  readonly mesh: THREE.Mesh;
  private pos: THREE.BufferAttribute;
  private pts: THREE.Vector3[];

  constructor(
    private radius: number,
    material: THREE.Material,
    private segs = 18,
    private sides = 6,
  ) {
    const n = (segs + 1) * sides;
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    const index: number[] = [];
    for (let i = 0; i < segs; i++)
      for (let j = 0; j < sides; j++) {
        const a = i * sides + j;
        const b = i * sides + ((j + 1) % sides);
        const c = a + sides;
        const d = b + sides;
        index.push(a, c, b, b, c, d);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.pts = Array.from({ length: segs + 1 }, () => new THREE.Vector3());
  }

  set(a: THREE.Vector3, b: THREE.Vector3, sag: number): void {
    const { segs, sides, pts } = this;
    for (let i = 0; i <= segs; i++) sagPoint(a, b, sag, i / segs, pts[i]);
    const t = new THREE.Vector3();
    const n = new THREE.Vector3();
    const bi = new THREE.Vector3();
    for (let i = 0; i <= segs; i++) {
      t.subVectors(pts[Math.min(segs, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      n.crossVectors(t, UP);
      if (n.lengthSq() < 1e-6) n.set(1, 0, 0);
      n.normalize();
      bi.crossVectors(n, t);
      for (let j = 0; j < sides; j++) {
        const ang = (j / sides) * Math.PI * 2;
        tmp.copy(pts[i]).addScaledVector(n, Math.cos(ang) * this.radius).addScaledVector(bi, Math.sin(ang) * this.radius);
        this.pos.setXYZ(i * sides + j, tmp.x, tmp.y, tmp.z);
      }
    }
    this.pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

/** An iron chain of oval links hanging between two points. */
export class Chain {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private s: THREE.Vector3;

  /** `pitch`: distance between link centres; `max`: most links the chain can ever have. */
  constructor(
    private pitch: number,
    material: THREE.Material,
    max = 64,
  ) {
    const geo = new THREE.TorusGeometry(pitch * 0.62, pitch * 0.16, 5, 10);
    this.mesh = new THREE.InstancedMesh(geo, material, max);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.s = new THREE.Vector3(1.45, 0.9, 1);
  }

  set(a: THREE.Vector3, b: THREE.Vector3, sag: number): void {
    const len = a.distanceTo(b) + sag * 1.4;
    const count = Math.min(this.mesh.instanceMatrix.count, Math.max(2, Math.round(len / this.pitch)));
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const x = new THREE.Vector3();
    const y = new THREE.Vector3();
    const z = new THREE.Vector3();
    const rot = new THREE.Quaternion();
    const basis = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      sagPoint(a, b, sag, t, p);
      sagPoint(a, b, sag, Math.min(1, t + 0.01), q);
      x.subVectors(q, p).normalize();
      y.crossVectors(x, UP);
      if (y.lengthSq() < 1e-6) y.set(0, 0, 1);
      y.normalize();
      // every other link is turned by a quarter about the chain
      if (i % 2) y.crossVectors(y, x).normalize();
      z.crossVectors(x, y);
      basis.makeBasis(x, y, z);
      rot.setFromRotationMatrix(basis);
      this.m.compose(p, rot, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
