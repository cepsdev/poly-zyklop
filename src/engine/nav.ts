export interface Vec2 {
  x: number;
  z: number;
}

/** Walkability grid on the XZ plane with A* path finding and string-pulling. */
export class NavGrid {
  readonly cols: number;
  readonly rows: number;
  readonly walk: Uint8Array;

  constructor(
    readonly minX: number,
    readonly minZ: number,
    width: number,
    depth: number,
    readonly cell: number,
  ) {
    this.cols = Math.ceil(width / cell);
    this.rows = Math.ceil(depth / cell);
    this.walk = new Uint8Array(this.cols * this.rows);
  }

  private col(x: number): number {
    return Math.floor((x - this.minX) / this.cell);
  }

  private row(z: number): number {
    return Math.floor((z - this.minZ) / this.cell);
  }

  private cx(c: number): number {
    return this.minX + (c + 0.5) * this.cell;
  }

  private cz(r: number): number {
    return this.minZ + (r + 0.5) * this.cell;
  }

  private ok(c: number, r: number): boolean {
    return c >= 0 && r >= 0 && c < this.cols && r < this.rows && this.walk[r * this.cols + c] === 1;
  }

  fill(fn: (x: number, z: number) => boolean): void {
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++) this.walk[r * this.cols + c] = fn(this.cx(c), this.cz(r)) ? 1 : 0;
  }

  /** Paint cells whose centre lies within `dist` of segment a-b. */
  paintSegment(a: Vec2, b: Vec2, dist: number, value: 0 | 1): void {
    const minC = Math.max(0, this.col(Math.min(a.x, b.x) - dist));
    const maxC = Math.min(this.cols - 1, this.col(Math.max(a.x, b.x) + dist));
    const minR = Math.max(0, this.row(Math.min(a.z, b.z) - dist));
    const maxR = Math.min(this.rows - 1, this.row(Math.max(a.z, b.z) + dist));
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz || 1e-9;
    for (let r = minR; r <= maxR; r++)
      for (let c = minC; c <= maxC; c++) {
        const px = this.cx(c);
        const pz = this.cz(r);
        const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / len2));
        const qx = a.x + t * dx - px;
        const qz = a.z + t * dz - pz;
        if (qx * qx + qz * qz <= dist * dist) this.walk[r * this.cols + c] = value;
      }
  }

  paintCircle(x: number, z: number, radius: number, value: 0 | 1): void {
    this.paintSegment({ x, z }, { x, z }, radius, value);
  }

  paintRect(x0: number, z0: number, x1: number, z1: number, value: 0 | 1): void {
    for (let r = Math.max(0, this.row(z0)); r <= Math.min(this.rows - 1, this.row(z1)); r++)
      for (let c = Math.max(0, this.col(x0)); c <= Math.min(this.cols - 1, this.col(x1)); c++) {
        const px = this.cx(c);
        const pz = this.cz(r);
        if (px >= x0 && px <= x1 && pz >= z0 && pz <= z1) this.walk[r * this.cols + c] = value;
      }
  }

  /** Shrink walkable area by n cells so characters keep distance from water and obstacles. */
  erode(n: number): void {
    for (let i = 0; i < n; i++) {
      const copy = this.walk.slice();
      for (let r = 0; r < this.rows; r++)
        for (let c = 0; c < this.cols; c++) {
          const k = r * this.cols + c;
          if (!copy[k]) continue;
          const at = (cc: number, rr: number) => cc >= 0 && rr >= 0 && cc < this.cols && rr < this.rows && copy[rr * this.cols + cc] === 1;
          if (!at(c - 1, r) || !at(c + 1, r) || !at(c, r - 1) || !at(c, r + 1)) this.walk[k] = 0;
        }
    }
  }

  isWalkable(x: number, z: number): boolean {
    return this.ok(this.col(x), this.row(z));
  }

  nearestWalkable(x: number, z: number, maxDist = 4): Vec2 | null {
    const c0 = this.col(x);
    const r0 = this.row(z);
    if (this.ok(c0, r0)) return { x, z };
    const maxRing = Math.ceil(maxDist / this.cell);
    let best: Vec2 | null = null;
    let bestD = Infinity;
    for (let ring = 1; ring <= maxRing; ring++) {
      for (let dr = -ring; dr <= ring; dr++)
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
          if (!this.ok(c0 + dc, r0 + dr)) continue;
          const p = { x: this.cx(c0 + dc), z: this.cz(r0 + dr) };
          const d = (p.x - x) ** 2 + (p.z - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = p;
          }
        }
      if (best) return best;
    }
    return null;
  }

  lineWalkable(a: Vec2, b: Vec2): boolean {
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(dist / (this.cell * 0.35)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (!this.isWalkable(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }

  /** Waypoints from a to b (excluding a). Returns null if unreachable. */
  findPath(a: Vec2, b: Vec2): Vec2[] | null {
    const start = this.nearestWalkable(a.x, a.z, 2);
    const goal = this.nearestWalkable(b.x, b.z, 6);
    if (!start || !goal) return null;
    if (this.lineWalkable(start, goal)) return [goal];

    const cols = this.cols;
    const n = cols * this.rows;
    const g = new Float32Array(n).fill(Infinity);
    const parent = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const sc = this.col(start.x);
    const sr = this.row(start.z);
    const gc = this.col(goal.x);
    const gr = this.row(goal.z);
    const sIdx = sr * cols + sc;
    const gIdx = gr * cols + gc;
    const h = (c: number, r: number) => {
      const dx = Math.abs(c - gc);
      const dr = Math.abs(r - gr);
      return Math.max(dx, dr) + 0.41421356 * Math.min(dx, dr);
    };
    const heap = new MinHeap();
    g[sIdx] = 0;
    heap.push(sIdx, h(sc, sr));
    const dirs: [number, number, number][] = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
    ];
    let found = false;
    let expanded = 0;
    while (heap.size) {
      const cur = heap.pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === gIdx) {
        found = true;
        break;
      }
      if (++expanded > 60000) break;
      const c = cur % cols;
      const r = (cur - c) / cols;
      for (const [dc, dr, cost] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (!this.ok(nc, nr)) continue;
        if (dc !== 0 && dr !== 0 && (!this.ok(c + dc, r) || !this.ok(c, r + dr))) continue;
        const ni = nr * cols + nc;
        if (closed[ni]) continue;
        const ng = g[cur] + cost;
        if (ng < g[ni]) {
          g[ni] = ng;
          parent[ni] = cur;
          heap.push(ni, ng + h(nc, nr));
        }
      }
    }
    if (!found) return null;

    const cells: Vec2[] = [];
    for (let k = gIdx; k !== -1 && k !== sIdx; k = parent[k]) {
      const c = k % cols;
      cells.push({ x: this.cx(c), z: this.cz((k - c) / cols) });
    }
    cells.reverse();
    cells[cells.length - 1] = goal;

    // String pulling: skip waypoints that are directly visible.
    const out: Vec2[] = [];
    let from = start;
    let i = 0;
    while (i < cells.length) {
      let j = cells.length - 1;
      while (j > i && !this.lineWalkable(from, cells[j])) j--;
      out.push(cells[j]);
      from = cells[j];
      i = j + 1;
    }
    return out;
  }
}

class MinHeap {
  private ids: number[] = [];
  private keys: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(id: number, key: number): void {
    this.ids.push(id);
    this.keys.push(key);
    let i = this.ids.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= this.keys[i]) break;
      this.swap(i, p);
      i = p;
    }
  }

  pop(): number {
    const top = this.ids[0];
    const lastId = this.ids.pop()!;
    const lastKey = this.keys.pop()!;
    if (this.ids.length) {
      this.ids[0] = lastId;
      this.keys[0] = lastKey;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.ids.length && this.keys[l] < this.keys[m]) m = l;
        if (r < this.ids.length && this.keys[r] < this.keys[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    [this.ids[a], this.ids[b]] = [this.ids[b], this.ids[a]];
    [this.keys[a], this.keys[b]] = [this.keys[b], this.keys[a]];
  }
}
