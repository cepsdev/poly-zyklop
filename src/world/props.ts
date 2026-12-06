import * as THREE from 'three';
import { mat } from '../characters/parts';
import { textTexture } from '../engine/textures';
import { onLangChange, tr } from '../i18n';
import type { Loc } from '../loc';

const shadow = <T extends THREE.Object3D>(o: T): T => {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return o;
};

function log(len: number, r: number): THREE.Group {
  const g = new THREE.Group();
  const bark = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, len, 9), mat('#7a5230', { flatShading: true }));
  bark.rotation.z = Math.PI / 2;
  g.add(bark);
  for (const s of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CircleGeometry(r * 0.92, 9), mat('#d9b27a'));
    cap.position.x = s * (len / 2 + 0.005);
    cap.rotation.y = s * Math.PI / 2;
    g.add(cap);
  }
  return shadow(g);
}

export function makeCampfire(): { group: THREE.Group; update: (t: number) => void } {
  const g = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mat('#8a857c', { flatShading: true }));
    s.position.set(Math.cos(a) * 0.6, 0.1, Math.sin(a) * 0.6);
    s.rotation.set(a, a * 2, 0);
    g.add(s);
  }
  for (let i = 0; i < 3; i++) {
    const l = log(1.0, 0.09);
    l.rotation.y = (i / 3) * Math.PI;
    l.rotation.z = 0.25;
    l.position.y = 0.18;
    g.add(l);
  }
  const flames: THREE.Mesh[] = [];
  const colors = ['#ff7a1a', '#ffb31a', '#ffe36a'];
  colors.forEach((c, i) => {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.28 - i * 0.07, 0.8 - i * 0.18, 6), new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
    f.position.y = 0.45 - i * 0.04;
    g.add(f);
    flames.push(f);
  });
  shadow(g);
  flames.forEach((f) => (f.castShadow = false));
  return {
    group: g,
    update: (t) => {
      flames.forEach((f, i) => {
        const s = 1 + Math.sin(t * (9 + i * 3) + i) * 0.12;
        f.scale.set(1 / s, s, 1 / s);
        f.rotation.y = t * (1 + i);
      });
    },
  };
}

/** Pile of palm logs on the islet. */
export function makeLogPile(): THREE.Group {
  const g = new THREE.Group();
  const spots = [
    [0, 0.22, -0.25],
    [0, 0.22, 0.25],
    [0.1, 0.6, 0],
  ];
  for (const [x, y, z] of spots) {
    const l = log(2.4, 0.22);
    l.position.set(x, y, z);
    l.rotation.y = 0.05;
    g.add(l);
  }
  return g;
}

/** Old stone tablet with carved comparison signs – starts the ordering puzzle. */
export function makeTablet(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat('#9b968c', { flatShading: true });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, 0.3), stone);
  slab.position.y = 0.95;
  slab.rotation.z = 0.04;
  g.add(slab);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.3, 12, 1, false, Math.PI / 2, Math.PI), stone);
  top.rotation.x = Math.PI / 2;
  top.position.set(0, 1.9, 0);
  g.add(top);
  const tex = textTexture('< ? < ? <', { width: 256, height: 256, font: 'bold 54px Nunito, sans-serif', color: '#4d4a44' });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 1 }));
  face.position.set(0, 1.05, 0.16);
  g.add(face);
  return shadow(g);
}

/** Brass telescope on a tripod (hill top). */
export function makeTelescope(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat('#6b4426');
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.5, 6), wood);
    leg.position.set(Math.cos(a) * 0.3, 0.7, Math.sin(a) * 0.3);
    leg.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    g.add(leg);
  }
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 1.3, 12), mat('#c9a13a', { metalness: 0.6, roughness: 0.35 }));
  tube.position.y = 1.5;
  tube.rotation.x = Math.PI / 2 - 0.25;
  g.add(tube);
  return shadow(g);
}

export interface Raft {
  group: THREE.Group;
  base: THREE.Group;
  mast: THREE.Group;
  sail: THREE.Mesh;
}

/** Poly's raft: logs + rope lashings + mast with the old sail. */
export function makeRaft(): Raft {
  const group = new THREE.Group();
  const base = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const l = log(3.2, 0.24);
    l.rotation.y = Math.PI / 2;
    l.position.set((i - 2) * 0.48, 0.12, 0);
    base.add(l);
  }
  const rope = mat('#d8c08a');
  for (const z of [-1.1, 1.1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.14), rope);
    band.position.set(0, 0.36, z);
    base.add(band);
  }
  group.add(base);
  const mast = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.4, 8), mat('#7a5230'));
  pole.position.y = 2.0;
  mast.add(pole);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 6), mat('#7a5230'));
  boom.rotation.z = Math.PI / 2;
  boom.position.y = 3.3;
  mast.add(boom);
  const sailGeo = new THREE.PlaneGeometry(1.9, 2.2, 6, 6);
  const pos = sailGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, 0.35 * (1 - (x / 0.95) ** 2) * (0.6 + 0.4 * (1 - Math.abs(y) / 1.1)));
  }
  sailGeo.computeVertexNormals();
  const sail = new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({ color: '#f1e6c8', side: THREE.DoubleSide, roughness: 0.9, flatShading: true }));
  sail.position.set(0, 2.15, 0.08);
  mast.add(sail);
  for (const [x, y] of [[-0.4, 2.6], [0.45, 1.7]]) {
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.4), new THREE.MeshStandardMaterial({ color: '#c9a77a', side: THREE.DoubleSide }));
    patch.position.set(x, y - 2.15, 0.3);
    sail.add(patch);
  }
  group.add(mast);
  mast.userData.perches = [[0, 3.72, 0]];
  shadow(group);
  return { group, base, mast, sail };
}

/** Wooden sign whose text follows the language setting. */
export function makeSign(text: Loc, width = 1.8): THREE.Group {
  const g = new THREE.Group();
  const wood = mat('#8a5a30', { flatShading: true });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.7, 6), wood);
  // behind the board, so it does not poke through the lettering
  post.position.set(0, 0.85, -0.11);
  g.add(post);
  const board = new THREE.Mesh(new THREE.BoxGeometry(width, 0.62, 0.08), wood);
  board.position.y = 1.55;
  g.add(board);
  const material = new THREE.MeshStandardMaterial({ transparent: true, roughness: 1 });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.1, 0.55), material);
  face.position.set(0, 1.55, 0.045);
  g.add(face);
  const draw = () => {
    material.map?.dispose();
    material.map = textTexture(tr(text), { width: Math.round(128 * (width / 0.55)), height: 128, font: 'bold 52px "Pirata One", serif', color: '#f6e7c1' });
    material.needsUpdate = true;
  };
  draw();
  onLangChange(draw);
  return shadow(g);
}

export { shadow };
