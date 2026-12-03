import * as THREE from 'three';
import { fmt } from '../math/integers';
import { textPlane } from '../engine/textures';
import { tween, ease } from '../engine/tween';
import { audio } from '../audio';

const TOP = 0.42;
const SUNK = -1.3;

/** Stepping stones in the channel to the palm islet; they rise once the numbers are in order. */
export class SteppingStones {
  readonly group = new THREE.Group();
  private stones: { mesh: THREE.Mesh; x: number; z: number; label: THREE.Mesh | null }[] = [];
  private y = SUNK;
  raised = false;

  constructor(readonly points: { x: number; z: number }[]) {
    const material = new THREE.MeshStandardMaterial({ color: '#8f8a80', roughness: 1, flatShading: true });
    points.forEach((p, i) => {
      const geo = new THREE.CylinderGeometry(0.58, 0.78, 2.2, 7);
      geo.translate(0, -1.1, 0);
      const m = new THREE.Mesh(geo, material);
      m.position.set(p.x, SUNK, p.z);
      m.rotation.y = i * 1.3;
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
      this.stones.push({ mesh: m, x: p.x, z: p.z, label: null });
    });
  }

  setNumbers(nums: number[]): void {
    this.stones.forEach((s, i) => {
      if (s.label) {
        s.mesh.remove(s.label);
        s.label.geometry.dispose();
      }
      if (i >= nums.length) return;
      const v = nums[i];
      const color = v < 0 ? '#7d1414' : v > 0 ? '#14306e' : '#1b1b1b';
      const label = textPlane(fmt(v), 0.9, 0.6, { width: 256, height: 170, font: 'bold 120px Nunito, sans-serif', color, stroke: '#e9e4d8', strokeWidth: 12 });
      label.rotation.x = -Math.PI / 2;
      label.rotation.z = -s.mesh.rotation.y;
      label.position.y = 0.01;
      s.mesh.add(label);
      s.label = label;
    });
  }

  setRaised(on: boolean): void {
    this.raised = on;
    this.y = on ? TOP : SUNK;
    this.stones.forEach((s) => (s.mesh.position.y = this.y));
  }

  async rise(): Promise<void> {
    const jobs = this.stones.map(async (s, i) => {
      await tween(i * 0.35, () => {});
      audio.splash();
      await tween(0.9, (k) => (s.mesh.position.y = SUNK + (TOP - SUNK) * k), ease.outBack);
    });
    await Promise.all(jobs);
    this.setRaised(true);
  }

  heightAt(x: number, z: number): number | null {
    if (!this.raised) return null;
    for (const s of this.stones) if ((s.x - x) ** 2 + (s.z - z) ** 2 < 0.75 * 0.75) return TOP;
    return null;
  }
}
