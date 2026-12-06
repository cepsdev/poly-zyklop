import * as THREE from 'three';
import { fmt, fmtSigned } from '../math/integers';
import { PIER_MAX, PIER_MIN } from '../math/pier';
import { textPlane, textSprite } from '../engine/textures';
import { tween, ease } from '../engine/tween';
import { mat } from '../characters/parts';

export const PIER = {
  /** z of the crossbar (number line) centre */
  z: -32,
  depth: 1.7,
  deckY: 0.9,
  stemW: 1.6,
  stemZ0: -21.5,
  stemZ1: -31.15,
};

const plankColor = (n: number) => (n === 0 ? '#e0b04a' : n % 2 === 0 ? '#b98149' : '#c48d55');

/** Opa Tortuga's pier: every plank of the crossbar carries a number from −10 to 10. */
export class NumberPier {
  readonly group = new THREE.Group();
  private planks = new Map<number, THREE.Mesh>();
  private baseColors = new Map<number, THREE.Color>();
  private marks = new Map<number, string>();
  private startRing: THREE.Mesh;
  private arc: THREE.Group | null = null;
  private current: number | null = null;

  constructor() {
    this.group.name = 'pier';
    const post = new THREE.CylinderGeometry(0.11, 0.13, 3.2, 7);
    const postMat = mat('#6b4426', { flatShading: true });
    const addPost = (x: number, z: number, perch = false) => {
      const p = new THREE.Mesh(post, postMat);
      p.position.set(x, PIER.deckY - 1.6 + 0.1, z);
      p.castShadow = true;
      if (perch) p.userData.perches = [[0, 1.6, 0]];
      this.group.add(p);
    };

    // stem planks (crosswise)
    const stemLen = PIER.stemZ0 - PIER.stemZ1;
    const n = Math.round(stemLen / 0.5);
    for (let i = 0; i < n; i++) {
      const z = PIER.stemZ0 - (i + 0.5) * (stemLen / n);
      const m = new THREE.Mesh(new THREE.BoxGeometry(PIER.stemW, 0.12, stemLen / n - 0.05), mat(i % 2 ? '#b07a45' : '#a87141', { flatShading: true }));
      m.position.set(0, PIER.deckY - 0.06, z);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    }
    for (let z = PIER.stemZ0 - 1.5; z > PIER.stemZ1; z -= 2.4) {
      addPost(-PIER.stemW / 2 - 0.05, z, true);
      addPost(PIER.stemW / 2 + 0.05, z, true);
    }

    // number line planks
    for (let v = PIER_MIN; v <= PIER_MAX; v++) {
      const material = new THREE.MeshStandardMaterial({ color: plankColor(v), roughness: 0.85, flatShading: true });
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, PIER.depth), material);
      m.position.set(v, PIER.deckY - 0.07, PIER.z);
      m.castShadow = m.receiveShadow = true;
      m.userData.plank = v;
      this.group.add(m);
      this.planks.set(v, m);
      this.baseColors.set(v, material.color.clone());
      const color = v < 0 ? '#7d1414' : v > 0 ? '#14306e' : '#1b1b1b';
      const label = textPlane(fmt(v), 0.95, 0.62, { width: 256, height: 168, font: 'bold 120px Nunito, sans-serif', color, stroke: 'rgba(255,240,210,0.85)', strokeWidth: 10 });
      label.rotation.x = -Math.PI / 2;
      label.position.set(v, PIER.deckY + 0.006, PIER.z + 0.25);
      this.group.add(label);
      // tick mark at the back edge
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.01, 0.38), mat('#2b1d10'));
      tick.position.set(v, PIER.deckY + 0.005, PIER.z - 0.55);
      this.group.add(tick);
      if (v % 2 === 0) {
        addPost(v, PIER.z - PIER.depth / 2 - 0.05);
        addPost(v, PIER.z + PIER.depth / 2 + 0.05);
      }
    }
    // painted line along the planks (the "number line")
    const line = new THREE.Mesh(new THREE.BoxGeometry(PIER_MAX - PIER_MIN + 0.9, 0.012, 0.06), mat('#2b1d10'));
    line.position.set(0, PIER.deckY + 0.004, PIER.z - 0.55);
    this.group.add(line);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 4), mat('#2b1d10'));
    tip.rotation.z = -Math.PI / 2;
    tip.scale.x = 0.2;
    tip.position.set(PIER_MAX + 0.6, PIER.deckY + 0.01, PIER.z - 0.55);
    this.group.add(tip);

    this.startRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 24), new THREE.MeshBasicMaterial({ color: '#ffd34d', toneMapped: false }));
    this.startRing.rotation.x = -Math.PI / 2;
    this.startRing.visible = false;
    this.group.add(this.startRing);
  }

  /** Walkable deck height, or null when (x, z) is not on the pier. */
  deckAt(x: number, z: number): number | null {
    const onStem = Math.abs(x) <= PIER.stemW / 2 && z <= PIER.stemZ0 + 0.5 && z >= PIER.stemZ1 - 0.1;
    const onBar = x >= PIER_MIN - 0.5 && x <= PIER_MAX + 0.5 && Math.abs(z - PIER.z) <= PIER.depth / 2;
    return onStem || onBar ? PIER.deckY : null;
  }

  plankAtX(x: number): number {
    return Math.max(PIER_MIN, Math.min(PIER_MAX, Math.round(x)));
  }

  plankFromObject(o: THREE.Object3D): number | null {
    return typeof o.userData.plank === 'number' ? (o.userData.plank as number) : null;
  }

  plankMeshes(): THREE.Mesh[] {
    return [...this.planks.values()];
  }

  private paint(v: number): void {
    const m = this.planks.get(v);
    if (!m) return;
    const material = m.material as THREE.MeshStandardMaterial;
    const mark = this.marks.get(v);
    if (mark) {
      material.emissive.set(mark);
      material.emissiveIntensity = 0.55;
    } else if (v === this.current) {
      material.emissive.set('#ffe9a8');
      material.emissiveIntensity = 0.28;
    } else {
      material.emissive.set('#000000');
      material.emissiveIntensity = 0;
    }
  }

  /** Plank Poly is standing on (soft highlight). */
  setCurrent(v: number | null): void {
    const prev = this.current;
    this.current = v;
    if (prev !== null) this.paint(prev);
    if (v !== null) this.paint(v);
  }

  mark(v: number, color: string | null): void {
    if (color) this.marks.set(v, color);
    else this.marks.delete(v);
    this.paint(v);
  }

  clearMarks(): void {
    const keys = [...this.marks.keys()];
    this.marks.clear();
    keys.forEach((k) => this.paint(k));
  }

  async flash(v: number, color: string, times = 3): Promise<void> {
    for (let i = 0; i < times; i++) {
      this.mark(v, color);
      await tween(0.16, () => {});
      this.mark(v, null);
      await tween(0.12, () => {});
    }
  }

  setStart(v: number | null): void {
    this.startRing.visible = v !== null;
    if (v !== null) this.startRing.position.set(v, PIER.deckY + 0.03, PIER.z + 0.45);
  }

  /** Animated arc arrow from one plank to another, labelled with the signed step count. */
  async showArc(from: number, to: number, duration = 1.2): Promise<void> {
    this.hideArc();
    if (from === to) return;
    const g = new THREE.Group();
    const y = PIER.deckY + 0.25;
    const h = 0.8 + Math.abs(to - from) * 0.22;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(from, y, PIER.z),
      new THREE.Vector3((from + to) / 2, y + h * 2, PIER.z),
      new THREE.Vector3(to, y, PIER.z),
    );
    const segs = 48;
    const geo = new THREE.TubeGeometry(curve, segs, 0.06, 6, false);
    const color = to > from ? '#2f7cf6' : '#e2492f';
    const tube = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    g.add(tube);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 10), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    head.visible = false;
    g.add(head);
    const label = textSprite(fmtSigned(to - from), 0.7, { width: 256, height: 128, font: 'bold 92px Nunito, sans-serif', color, stroke: '#ffffff', strokeWidth: 14 });
    label.position.set((from + to) / 2, y + h + 0.55, PIER.z);
    label.visible = false;
    g.add(label);
    this.arc = g;
    this.group.add(g);
    const total = geo.index ? geo.index.count : 0;
    await tween(
      duration,
      (k) => {
        geo.setDrawRange(0, Math.floor((total * k) / 6) * 6);
        const p = curve.getPoint(Math.max(0.001, k));
        const t = curve.getTangent(Math.max(0.001, k));
        head.position.copy(p);
        head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), t);
        head.visible = k > 0.05;
      },
      ease.inOut,
    );
    label.visible = true;
  }

  hideArc(): void {
    if (!this.arc) return;
    this.group.remove(this.arc);
    this.arc.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    this.arc = null;
  }
}
