import { clamp } from '../engine/tween';

export interface XZ {
  x: number;
  z: number;
}

/** A sea route of straight stretches, sampled by arc length (x east, z south). */
export class Polyline {
  readonly total: number;
  private readonly cum: number[] = [0];

  constructor(private readonly pts: readonly XZ[]) {
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    this.total = this.cum[this.cum.length - 1];
  }

  /** Arc length at route point i. */
  at(i: number): number {
    return this.cum[i];
  }

  sample(s: number): XZ {
    const d = clamp(s, 0, this.total);
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < d) i++;
    const a = this.pts[i - 1];
    const b = this.pts[i];
    const len = this.cum[i] - this.cum[i - 1] || 1;
    const k = (d - this.cum[i - 1]) / len;
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
  }

  /** Heading (atan2 of x and z) at arc length s, looking `ahead` along the route – at its very end looking back. */
  heading(s: number, ahead = 4): number {
    const p = this.sample(s);
    const q = this.sample(Math.min(this.total, s + ahead));
    if (q.x !== p.x || q.z !== p.z) return Math.atan2(q.x - p.x, q.z - p.z);
    const r = this.sample(Math.max(0, s - ahead));
    return Math.atan2(p.x - r.x, p.z - r.z);
  }
}
