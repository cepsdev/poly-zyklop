import * as THREE from 'three';

const unitBox = new THREE.BoxGeometry(1, 1, 1);

/**
 * Collects vertex-coloured solids (boxes, hip roofs, any geometry) into one flat-shaded mesh, so that a whole quay wall,
 * a paved square or a house is a single draw call. Coordinates are those of the finished mesh.
 */
export class Batch {
  private pos: number[] = [];
  private col: number[] = [];
  private tags: number[] = [];
  /** Written into the `aTag` attribute (see `geometry`) of everything added from now on: parts a vertex shader moves. */
  tag = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();
  private v = new THREE.Vector3();
  private c = new THREE.Color();

  get empty(): boolean {
    return this.pos.length === 0;
  }

  /** Adds the triangles of `geo`, scaled, rotated (Euler XYZ) and moved. */
  add(
    geo: THREE.BufferGeometry,
    color: THREE.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    o: { rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number } = {},
  ): void {
    this.c.set(color);
    this.e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    this.q.setFromEuler(this.e);
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
    const pos = geo.attributes.position;
    const idx = geo.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i++) {
      const k = idx ? idx.getX(i) : i;
      this.v.fromBufferAttribute(pos, k).applyMatrix4(this.m);
      this.pos.push(this.v.x, this.v.y, this.v.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.tags.push(this.tag);
    }
  }

  /** A box of size w × h × d whose centre is at (x, y, z). */
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): void {
    this.add(unitBox, color, x, y, z, { rx, ry, rz, sx: w, sy: h, sz: d });
  }

  /** One triangle (counter-clockwise seen from the front). */
  tri(a: THREE.Vector3Like, b: THREE.Vector3Like, c: THREE.Vector3Like, color: THREE.ColorRepresentation): void {
    this.c.set(color);
    for (const p of [a, b, c]) {
      this.pos.push(p.x, p.y, p.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.tags.push(this.tag);
    }
  }

  quad(a: THREE.Vector3Like, b: THREE.Vector3Like, c: THREE.Vector3Like, d: THREE.Vector3Like, color: THREE.ColorRepresentation): void {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  /**
   * A hip roof (all four sides sloping) over a w × d footprint centred at (x, y, z), turned by `ry`:
   * the eaves at height y stick out by `over`, the ridge runs along the longer side, `thick` is the slab's edge.
   */
  hipRoof(w: number, d: number, h: number, over: number, thick: number, color: THREE.ColorRepresentation, under: THREE.ColorRepresentation, x: number, y: number, z: number, ry = 0): void {
    const W = w / 2 + over;
    const D = d / 2 + over;
    const along = W >= D;
    const r = along ? W - D : D - W;
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const P = (px: number, py: number, pz: number) => ({ x: x + px * cos + pz * sin, y: y + py, z: z - px * sin + pz * cos });
    const e = [P(-W, 0, D), P(W, 0, D), P(W, 0, -D), P(-W, 0, -D)];
    const top = along ? [P(-r, h, 0), P(r, h, 0)] : [P(0, h, r), P(0, h, -r)];
    if (along) {
      this.quad(e[0], e[1], top[1], top[0], color);
      this.quad(e[2], e[3], top[0], top[1], color);
      this.tri(e[1], e[2], top[1], color);
      this.tri(e[3], e[0], top[0], color);
    } else {
      this.tri(e[0], e[1], top[0], color);
      this.tri(e[2], e[3], top[1], color);
      this.quad(e[1], e[2], top[1], top[0], color);
      this.quad(e[3], e[0], top[0], top[1], color);
    }
    const b = [P(-W, -thick, D), P(W, -thick, D), P(W, -thick, -D), P(-W, -thick, -D)];
    this.quad(b[3], b[2], b[1], b[0], under);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(b[i], b[j], e[j], e[i], color);
    }
  }

  /** The triangles as a geometry with position, colour and each vertex's tag (`aTag`), e.g. for instanced creatures. */
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aTag', new THREE.Float32BufferAttribute(this.tags, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }

  /** The finished mesh (flat shaded through per-triangle normals); call once. */
  build(material?: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

/** A colour lightened (k > 1) or darkened (k < 1). */
export function shade(color: THREE.ColorRepresentation, k: number): THREE.Color {
  return new THREE.Color(color).multiplyScalar(k);
}
