import * as THREE from 'three';
import type { Loc } from '../loc';
import { textSprite } from './textures';

export interface HotspotDef {
  id: string;
  label: Loc | (() => Loc);
  x: number;
  z: number;
  y?: number;
  /** Size of the invisible click/tap proxy. */
  radius?: number;
  height?: number;
  /** Where Poly walks to before using it (default: in front of it, towards Poly). */
  approach?: { x: number; z: number };
  /** Distance for the keyboard prompt (E). */
  reach?: number;
  enabled?: () => boolean;
  /** Show a bobbing quest marker. */
  marker?: () => boolean;
  /** Moving hotspots (characters) follow this object. */
  follow?: THREE.Object3D;
  use: () => Promise<void> | void;
}

export interface Hotspot extends HotspotDef {
  proxy: THREE.Mesh;
  markerSprite: THREE.Sprite;
}

const proxyMat = new THREE.MeshBasicMaterial({ visible: false });

export class Hotspots {
  readonly list: Hotspot[] = [];
  readonly group = new THREE.Group();
  private tmp = new THREE.Vector3();

  constructor() {
    this.group.name = 'hotspots';
  }

  add(def: HotspotDef): Hotspot {
    this.remove(def.id);
    const r = def.radius ?? 0.9;
    const h = def.height ?? 2;
    const proxy = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), proxyMat);
    proxy.position.set(def.x, (def.y ?? 0) + h / 2, def.z);
    proxy.userData.hotspot = def.id;
    const markerSprite = textSprite('!', 0.9, { width: 128, height: 128, font: 'bold 110px Nunito, sans-serif', color: '#ffd34d', stroke: '#5a3410', strokeWidth: 14 });
    markerSprite.position.set(def.x, (def.y ?? 0) + h + 0.7, def.z);
    markerSprite.visible = false;
    this.group.add(proxy, markerSprite);
    const hs: Hotspot = { ...def, proxy, markerSprite };
    this.list.push(hs);
    return hs;
  }

  remove(id: string): void {
    const i = this.list.findIndex((h) => h.id === id);
    if (i < 0) return;
    const h = this.list[i];
    this.group.remove(h.proxy, h.markerSprite);
    h.proxy.geometry.dispose();
    this.list.splice(i, 1);
  }

  get(id: string): Hotspot | undefined {
    return this.list.find((h) => h.id === id);
  }

  isEnabled(h: Hotspot): boolean {
    return h.enabled ? h.enabled() : true;
  }

  pick(raycaster: THREE.Raycaster): Hotspot | null {
    const proxies = this.list.filter((h) => this.isEnabled(h)).map((h) => h.proxy);
    const hits = raycaster.intersectObjects(proxies, false);
    if (!hits.length) return null;
    const id = hits[0].object.userData.hotspot as string;
    return this.get(id) ?? null;
  }

  nearest(x: number, z: number): Hotspot | null {
    let best: Hotspot | null = null;
    let bestD = Infinity;
    for (const h of this.list) {
      if (!this.isEnabled(h)) continue;
      const p = h.proxy.position;
      const d = Math.hypot(p.x - x, p.z - z);
      const reach = h.reach ?? (h.radius ?? 0.9) + 1.8;
      if (d < reach && d < bestD) {
        bestD = d;
        best = h;
      }
    }
    return best;
  }

  center(h: Hotspot): { x: number; z: number } {
    return { x: h.proxy.position.x, z: h.proxy.position.z };
  }

  update(time: number): void {
    for (const h of this.list) {
      if (h.follow) {
        h.follow.getWorldPosition(this.tmp);
        const hh = h.height ?? 2;
        h.proxy.position.set(this.tmp.x, this.tmp.y + hh / 2, this.tmp.z);
        h.markerSprite.position.set(this.tmp.x, this.tmp.y + hh + 0.7, this.tmp.z);
      }
      const show = this.isEnabled(h) && !!h.marker?.();
      h.markerSprite.visible = show;
      if (show) {
        const base = h.proxy.position.y + (h.height ?? 2) / 2 + 0.7;
        h.markerSprite.position.y = base + Math.sin(time * 3 + h.proxy.position.x) * 0.15;
      }
    }
  }
}
