import * as THREE from 'three';
import type { World } from '../world';
import { HAFEN_C, RIFF_C } from '../terrain';

export type Home = 'null' | 'riff' | 'hafen' | 'sea';

/** Where a gull can stand on the placed models (model space): crowns of palms, mastheads, rock tops, barrel lids. */
const MODEL_PERCHES: Record<string, [number, number, number][]> = {
  'palm-bend': [[-0.3, 4.1, 0]],
  'palm-detailed-bend': [[-0.3, 4.1, 0]],
  'palm-straight': [[0, 4.05, 0]],
  'palm-detailed-straight': [[0, 4.05, 0]],
  'ship-pirate-small': [[0, 9.96, -0.62]],
  'ship-pirate-medium': [[0, 9.96, 0.69]],
  'ship-wreck': [[0, 9.96, 0.69]],
  flag: [[0, 2.1, 0]],
  'rocks-sand-a': [[-0.8, 3.21, 0.95]],
  'rocks-sand-b': [[-0.15, 3.71, -0.1]],
  'rocks-sand-c': [[0.1, 2.61, 0.05]],
  'rocks-a': [[0.07, 2.9, 0.45]],
  'rocks-b': [[-0.4, 3.65, 0.05]],
  'rocks-c': [[0.6, 2.3, -0.4]],
  'boat-row-small': [[0.58, 0.85, -0.18], [-0.58, 0.85, -0.18]],
  barrel: [[0, 1.23, 0]],
  crate: [[0, 0.77, 0]],
};

const ISLANDS: { id: Home; x: number; z: number }[] = [
  { id: 'null', x: 2, z: -3 },
  { id: 'riff', ...RIFF_C },
  { id: 'hafen', ...HAFEN_C },
];

/** The island around (x, z), or the open sea. */
export function homeAt(x: number, z: number): Home {
  for (const i of ISLANDS) if (Math.hypot(x - i.x, z - i.z) < 110) return i.id;
  return 'sea';
}

export function islandCentre(home: Home): { x: number; z: number } {
  return ISLANDS.find((i) => i.id === home) ?? ISLANDS[0];
}

export interface Perch {
  readonly obj: THREE.Object3D;
  /** The spot in `obj`'s own space. */
  readonly local: THREE.Vector3;
  /** The spot in the world (kept up to date by `perchPos` for things that move). */
  readonly pos: THREE.Vector3;
  /** The ship or raft it rides on, if any. */
  readonly vessel: THREE.Object3D | null;
  /** The palm, house or ship that fades out when it hides Poly (gulls leave then). */
  readonly owner: THREE.Object3D | null;
  home: Home;
  taken: boolean;
}

/** Every perch in the world: models from the table above plus objects that list their own in `userData.perches`. */
export function findPerches(world: World): Perch[] {
  world.group.updateMatrixWorld(true);
  const vessels: THREE.Object3D[] = [world.riff.ship, world.hafen.minusDrei, world.raft.group];
  const found: Perch[] = [];
  world.group.traverse((o) => {
    if (o.userData.noPerch) return;
    const pts = MODEL_PERCHES[o.userData.model as string] ?? (o.userData.perches as [number, number, number][] | undefined);
    if (!pts) return;
    let vessel: THREE.Object3D | null = null;
    for (let p: THREE.Object3D | null = o; p && !vessel; p = p.parent) if (vessels.includes(p)) vessel = p;
    const owner = world.occluders.ownerOf(o);
    for (const [x, y, z] of pts) {
      const local = new THREE.Vector3(x, y, z);
      const pos = o.localToWorld(local.clone());
      found.push({ obj: o, local, pos, vessel, owner, home: homeAt(pos.x, pos.z), taken: false });
    }
  });
  // crates stacked on crates and the like: of perches close together only the highest is used
  return found.filter((p, i) => {
    if (p.vessel) return true;
    for (let j = 0; j < found.length; j++) {
      const q = found[j];
      if (j === i || q.vessel || Math.abs(q.pos.x - p.pos.x) > 0.7 || Math.abs(q.pos.z - p.pos.z) > 0.7) continue;
      if (Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < 0.7 && (q.pos.y > p.pos.y || (q.pos.y === p.pos.y && j < i))) return false;
    }
    return true;
  });
}

/** Where the perch is now (things on ships move along). */
export function perchPos(p: Perch): THREE.Vector3 {
  if (p.vessel) {
    p.obj.updateWorldMatrix(true, false);
    p.obj.localToWorld(p.pos.copy(p.local));
    p.home = homeAt(p.pos.x, p.pos.z);
  }
  return p.pos;
}

/** It and everything it hangs on are shown, and it stands clear of the water. */
export function perchShown(p: Perch): boolean {
  for (let o: THREE.Object3D | null = p.obj; o; o = o.parent) if (!o.visible) return false;
  return p.pos.y > 0.5;
}
