import * as THREE from 'three';
import { mat, mesh } from './parts';

/** Outline of a cutlass blade: from the guard (y = 0) to the tip (y = len), the curved edge towards +x. */
function bladeShape(len: number, grow = 0): THREE.Shape {
  const s = new THREE.Shape();
  const w = 0.085;
  s.moveTo(-w * 0.45 - grow, -grow);
  s.lineTo(w * 0.55 + grow, -grow);
  s.quadraticCurveTo(w * 0.75 + 0.07 + grow, len * 0.62, 0.075 + grow * 0.5, len + grow);
  s.quadraticCurveTo(0.012 - grow, len * 0.6, -w * 0.45 - grow, -grow);
  return s;
}

function bladeGeo(len: number, grow: number, depth: number): THREE.ExtrudeGeometry {
  const geo = new THREE.ExtrudeGeometry(bladeShape(len, grow), { depth, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 1, curveSegments: 10 });
  geo.translate(0, 0.12, -depth / 2);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

function castShadows(g: THREE.Object3D): void {
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
}

/** A pirate's cutlass: the middle of the grip at the origin, the curved blade along +y with its edge towards +z. */
export function makeSabre(len = 0.95): THREE.Group {
  const g = new THREE.Group();
  g.name = 'sabre';
  const gold = mat('#d9a93a', { metalness: 0.5, roughness: 0.35 });
  const blade = mesh(bladeGeo(len, 0, 0.012), mat('#dfe3e8', { metalness: 0.65, roughness: 0.28 }));
  blade.name = 'blade';
  g.add(blade);
  g.add(mesh(new THREE.BoxGeometry(0.035, 0.035, 0.24), gold, 0, 0.11, 0.02));
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.2, 8), mat('#4a2c1a', { roughness: 0.8 }), 0, 0, 0));
  g.add(mesh(new THREE.SphereGeometry(0.042, 10, 8), gold, 0, -0.12, 0));
  const bow = mesh(new THREE.TorusGeometry(0.115, 0.012, 6, 14, Math.PI), gold, 0, -0.005, 0.03);
  bow.rotation.set(0, -Math.PI / 2, -Math.PI / 2);
  g.add(bow);
  castShadows(g);
  return g;
}

/** The leather scabbard for `makeSabre(len)`, in the sabre's own frame: a sheathed sabre keeps the identity transform. */
export function makeScabbard(len = 0.95): THREE.Group {
  const g = new THREE.Group();
  g.name = 'scabbard';
  g.add(mesh(bladeGeo(len * 0.97, 0.014, 0.04), mat('#3a2416', { roughness: 0.85 })));
  const brass = mat('#c9973a', { metalness: 0.45, roughness: 0.4 });
  g.add(mesh(new THREE.BoxGeometry(0.07, 0.07, 0.14), brass, 0, 0.16, 0.035));
  g.add(mesh(new THREE.ConeGeometry(0.03, 0.1, 6), brass, 0, 0.1 + len * 0.97, 0.072));
  castShadows(g);
  return g;
}
