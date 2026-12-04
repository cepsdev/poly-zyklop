import * as THREE from 'three';

export interface OccluderOpts {
  /** How close (horizontally) the camera→Poly line must pass to fade it. */
  radius?: number;
  /** Fades only while this returns true. */
  when?: () => boolean;
}

interface Faded {
  x: number;
  z: number;
  top: number;
  radius: number;
  when?: () => boolean;
  mats: THREE.Material[];
  op: number;
}

/** Tall props (palms) that fade out while they hide Poly from the camera. */
export class Occluders {
  private items: Faded[] = [];

  /** Gives the object its own materials so it can fade on its own. */
  add(g: THREE.Object3D, x: number, z: number, top: number, opts: OccluderOpts = {}): void {
    const mats: THREE.Material[] = [];
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = (m.material as THREE.Material).clone();
      mats.push(m.material);
    });
    this.items.push({ x, z, top, radius: opts.radius ?? 2.6, when: opts.when, mats, op: 1 });
  }

  update(dt: number, focus: THREE.Vector3, cam: THREE.Vector3): void {
    const dx = focus.x - cam.x;
    const dz = focus.z - cam.z;
    const len2 = dx * dx + dz * dz;
    for (const p of this.items) {
      let target = 1;
      const active = !p.when || p.when();
      if (active && len2 > 1) {
        const t = ((p.x - cam.x) * dx + (p.z - cam.z) * dz) / len2;
        if (t > 0.05 && t < 1.08) {
          const px = cam.x + dx * t - p.x;
          const pz = cam.z + dz * t - p.z;
          const lineY = cam.y + (focus.y + 1.3 - cam.y) * t;
          if (px * px + pz * pz < p.radius * p.radius && lineY < p.top + 0.6) target = 0.22;
        }
      }
      const cx = p.x - cam.x;
      const cz = p.z - cam.z;
      if (active && cx * cx + cz * cz < 7.5 * 7.5 && cam.y < p.top + 7) target = 0.22;
      if (Math.abs(p.op - target) < 0.005) continue;
      p.op += (target - p.op) * (1 - Math.exp(-8 * dt));
      if (Math.abs(p.op - target) < 0.01) p.op = target;
      for (const m of p.mats) {
        m.transparent = p.op < 0.99;
        m.opacity = p.op;
        m.depthWrite = p.op > 0.6;
      }
    }
  }
}
