import * as THREE from 'three';
import type { Game } from '../engine/game';
import type { UI } from '../ui/ui';
import { tween } from '../engine/tween';
import { audio } from '../audio';

/** A free copy of Poly's hat, exactly where the hat is now. */
export function hatCopy(game: Game): THREE.Object3D {
  const { poly, scene } = game;
  poly.hat.updateWorldMatrix(true, false);
  const c = poly.hat.clone();
  poly.hat.matrixWorld.decompose(c.position, c.quaternion, c.scale);
  c.visible = true;
  scene.add(c);
  return c;
}

/** The copy (a child of the scene) flies onto Poly's head, spinning, and becomes his hat again. */
export async function hatToHead(game: Game, ui: UI, c: THREE.Object3D, dur = 1.1, arc = 1.6): Promise<void> {
  const { poly } = game;
  const p0 = c.position.clone();
  const q0 = c.quaternion.clone();
  const p1 = new THREE.Vector3();
  const q1 = new THREE.Quaternion();
  const s1 = new THREE.Vector3();
  const spin = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  audio.whoosh();
  await tween(dur, (k) => {
    poly.hat.updateWorldMatrix(true, false);
    poly.hat.matrixWorld.decompose(p1, q1, s1);
    c.position.lerpVectors(p0, p1, k);
    c.position.y += Math.sin(k * Math.PI) * arc;
    spin.setFromAxisAngle(up, (1 - k) * Math.PI * 4);
    c.quaternion.slerpQuaternions(q0, q1, k).premultiply(spin);
  });
  c.removeFromParent();
  poly.setHat(true);
  ui.dialog.polyHat = true;
  audio.pickup();
}
