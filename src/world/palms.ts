import * as THREE from 'three';

export interface OccluderOpts {
  /** How close (horizontally) the camera→Poly line must pass to fade it. */
  radius?: number;
  /** Fades only while this returns true. */
  when?: () => boolean;
  /** Further centres with the same radius, for long buildings (in `at`'s space when that is given). */
  points?: { x: number; z: number }[];
  /** A moving object (a ship): the centres ride along with it. */
  at?: THREE.Object3D;
  /**
   * Only in the way once the player turns the camera: fades while the camera follows Poly (never in a scripted shot
   * once it has got there), and not merely because the camera is near.
   */
  orbitOnly?: boolean;
  /** Poly can stand on it (a ship's deck): no fading while he is within the radius of a centre. */
  deck?: boolean;
  /** Opacity while in the way (lower for clusters that stack up when seen through one another). */
  fadeTo?: number;
}

interface Faded {
  /** Centres in world space (refreshed from `local` when the object moves). */
  pts: { x: number; z: number }[];
  local: { x: number; z: number }[];
  at?: THREE.Object3D;
  top: number;
  radius: number;
  when?: () => boolean;
  orbitOnly: boolean;
  deck: boolean;
  fadeTo: number;
  mats: THREE.Material[];
  /** Each material's own look, restored once the fade is over. */
  orig: { transparent: boolean; opacity: number; depthWrite: boolean }[];
  op: number;
}

/** Tall props (palms, houses, the pub, ships) that fade out while they hide Poly from the camera. */
export class Occluders {
  private items: Faded[] = [];
  private readonly byObject = new Map<THREE.Object3D, Faded>();
  private readonly tmp = new THREE.Vector3();

  /**
   * Gives the object its own materials so it can fade on its own. A material flagged `userData.fadeInPlace`
   * (used by this object alone, e.g. a name board that is redrawn with a new texture) fades without a copy.
   */
  add(g: THREE.Object3D, x: number, z: number, top: number, opts: OccluderOpts = {}): void {
    const mats: THREE.Material[] = [];
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.Material;
      if (!mat.userData.fadeInPlace) m.material = mat.clone();
      mats.push(m.material as THREE.Material);
    });
    const local = [{ x, z }, ...(opts.points ?? [])];
    const item: Faded = {
      pts: local.map((p) => ({ ...p })),
      local,
      at: opts.at,
      top,
      radius: opts.radius ?? 2.6,
      when: opts.when,
      orbitOnly: opts.orbitOnly ?? false,
      deck: opts.deck ?? false,
      fadeTo: opts.fadeTo ?? 0.22,
      mats,
      orig: mats.map((m) => ({ transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite })),
      op: 1,
    };
    this.items.push(item);
    this.byObject.set(g, item);
  }

  /** The faded object that `o` is part of (itself or its nearest ancestor passed to `add`), if any. */
  ownerOf(o: THREE.Object3D): THREE.Object3D | null {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (this.byObject.has(p)) return p;
    return null;
  }

  /** How much of an object passed to `add` is showing right now (1 = not faded at all). */
  opacityOf(g: THREE.Object3D): number {
    return this.byObject.get(g)?.op ?? 1;
  }

  /** `following`: the camera follows Poly (or is still on its way into a shot), so `orbitOnly` items may fade. */
  update(dt: number, focus: THREE.Vector3, cam: THREE.Vector3, following = false): void {
    const dx = focus.x - cam.x;
    const dz = focus.z - cam.z;
    const len2 = dx * dx + dz * dz;
    for (const p of this.items) {
      let target = 1;
      const active = (!p.when || p.when()) && (!p.orbitOnly || following);
      if (active) {
        if (p.at) {
          p.at.updateWorldMatrix(true, false);
          p.local.forEach((l, i) => {
            this.tmp.set(l.x, 0, l.z).applyMatrix4(p.at!.matrixWorld);
            p.pts[i].x = this.tmp.x;
            p.pts[i].z = this.tmp.z;
          });
        }
        const r2 = p.radius * p.radius;
        const onIt = p.deck && p.pts.some((c) => (focus.x - c.x) ** 2 + (focus.z - c.z) ** 2 < r2);
        for (const c of onIt ? [] : p.pts) {
          if (len2 > 1) {
            const t = ((c.x - cam.x) * dx + (c.z - cam.z) * dz) / len2;
            if (t > 0.05 && t < 1.08) {
              const px = cam.x + dx * t - c.x;
              const pz = cam.z + dz * t - c.z;
              const lineY = cam.y + (focus.y + 1.3 - cam.y) * t;
              if (px * px + pz * pz < r2 && lineY < p.top + 0.6) target = p.fadeTo;
            }
          }
          const cx = c.x - cam.x;
          const cz = c.z - cam.z;
          if (p.orbitOnly ? cx * cx + cz * cz < r2 && cam.y < p.top : cx * cx + cz * cz < 7.5 * 7.5 && cam.y < p.top + 7) target = p.fadeTo;
        }
      }
      if (Math.abs(p.op - target) < 0.005) continue;
      p.op += (target - p.op) * (1 - Math.exp(-8 * dt));
      if (Math.abs(p.op - target) < 0.01) p.op = target;
      p.mats.forEach((m, i) => {
        const o = p.orig[i];
        const transparent = o.transparent || p.op < 0.99;
        if (m.transparent !== transparent) {
          m.transparent = transparent;
          // Opaque materials are compiled to ignore opacity, so the shader has to switch too.
          m.needsUpdate = true;
        }
        m.opacity = o.opacity * p.op;
        m.depthWrite = o.depthWrite && p.op > 0.6;
      });
    }
  }
}
