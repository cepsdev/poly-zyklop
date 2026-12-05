import * as THREE from 'three';
import { NavGrid } from '../engine/nav';
import { fbm, noise2 } from './noise';

export interface Blob {
  x: number;
  z: number;
  r: number;
  wob: number;
  ph: number;
}

export interface Hill {
  x: number;
  z: number;
  h: number;
  s: number;
}

/** Shallow area (e.g. a lagoon) that keeps the sea floor at least at height h. */
export interface Floor {
  x: number;
  z: number;
  r: number;
  h: number;
}

/** Levelled ground (a town square with its quay): inside the rectangle the height is h, fading out over `edge`. */
export interface Flat {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  h: number;
  edge: number;
}

export interface IslandDef {
  id: 'null' | 'riff' | 'hafen';
  blobs: Blob[];
  hills: Hill[];
  floors: Floor[];
  /** Deep holes (e.g. a blue hole) that push the ground down to height h. */
  pits?: Floor[];
  flats?: Flat[];
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  res: number;
  grass: boolean;
}

export const NULL_ISLAND: IslandDef = {
  id: 'null',
  blobs: [
    { x: 0, z: -2, r: 22, wob: 1.2, ph: 0.3 },
    { x: 0, z: -14, r: 13, wob: 0.7, ph: 1.7 },
    { x: -20, z: 6, r: 12, wob: 1.0, ph: 2.9 },
    { x: 17, z: -6, r: 12, wob: 0.5, ph: 4.1 },
    { x: 4, z: 14, r: 12, wob: 1.0, ph: 5.3 },
    // "Palmenhain" islet in the east
    { x: 41, z: -6, r: 7, wob: 0.5, ph: 0.9 },
  ],
  hills: [{ x: -14, z: -12, h: 4.6, s: 5.5 }],
  floors: [],
  minX: -52,
  minZ: -44,
  maxX: 56,
  maxZ: 38,
  res: 1.25,
  grass: true,
};

export const RIFF_C = { x: 130, z: -150 };
/** Radius of the atoll's ring of land around the lagoon. */
export const RIFF_R = 17;

/** World position on Reef Island: angle in degrees (0 = east, 90 = south) and distance from the lagoon's centre. */
export function riffPolar(deg: number, r: number): { x: number; z: number } {
  const t = (deg * Math.PI) / 180;
  return { x: RIFF_C.x + Math.cos(t) * r, z: RIFF_C.z + Math.sin(t) * r };
}

/** World position from coordinates relative to the lagoon's centre. */
export const riffLocal = (x: number, z: number): { x: number; z: number } => ({ x: RIFF_C.x + x, z: RIFF_C.z + z });

const riffBlobs: Blob[] = [];
// the long walkable arc from the reef gate (west) over the north and east to the lagoon entrance (south)
for (let i = 0; i <= 17; i++) {
  const a = -152 + (i * 214) / 17;
  riffBlobs.push({ ...riffPolar(a, RIFF_R + (i % 3 === 1 ? 0.6 : 0)), r: i % 2 ? 4.9 : 4.5, wob: 0.5, ph: i * 1.3 });
}
// the wild south-west arc between entrance and reef gate (not reachable)
for (const a of [118, 135, 152]) riffBlobs.push({ ...riffPolar(a, RIFF_R), r: 4.6, wob: 0.6, ph: a });
// broader land in the north for Minusbart's powder room hill
riffBlobs.push({ ...riffLocal(-1, -22.5), r: 5.2, wob: 0.6, ph: 2.2 }, { ...riffLocal(6, -21.5), r: 3.8, wob: 0.4, ph: 4.4 });

export const RIFF_ISLAND: IslandDef = {
  id: 'riff',
  blobs: riffBlobs,
  hills: [{ ...riffLocal(-0.5, -24), h: 4.6, s: 2.5 }],
  floors: [{ ...RIFF_C, r: 12.5, h: -1.1 }],
  pits: [{ ...riffLocal(6.5, 0), r: 4.8, h: -10 }],
  minX: RIFF_C.x - 36,
  minZ: RIFF_C.z - 36,
  maxX: RIFF_C.x + 36,
  maxZ: RIFF_C.z + 36,
  res: 1.25,
  grass: false,
};

export const HAFEN_C = { x: -138, z: -150 };

/** World position from coordinates relative to the harbour basin's south-west corner by the quay (x east, z south). */
export const hafenLocal = (x: number, z: number): { x: number; z: number } => ({ x: HAFEN_C.x + x, z: HAFEN_C.z + z });

/** Height of the town square and its quay. */
export const HAFEN_Y = 0.95;
/**
 * The quay wall runs along local z = QUAY_Z from QUAY_X0 to QUAY_X1 (the harbour basin lies north of it) and turns south
 * along x = QUAY_X1. Both lie on rows of terrain vertices, so the ground can drop straight into the water at the wall;
 * the last metre of quay behind the wall is a stone deck (see hafenDeckAt).
 */
export const QUAY_Z = -7.5;
export const QUAY_X0 = -13.75;
export const QUAY_X1 = 25;
/** Where the east quay wall ends at the beach (local z). */
export const QUAY_Z1 = 3.75;

const H = hafenLocal;

/** Pirate Harbour: the town in the south and west, a fort on the northern arm; the basin opens to the east. */
export const HAFEN_ISLAND: IslandDef = {
  id: 'hafen',
  blobs: [
    // the town
    { ...H(-10, 14), r: 18, wob: 1.2, ph: 0.5 },
    { ...H(12, 13), r: 14, wob: 1, ph: 1.4 },
    { ...H(27, 11), r: 9, wob: 0.8, ph: 2.3 },
    // the west shore
    { ...H(-28, -6), r: 12, wob: 1, ph: 3.1 },
    { ...H(-27, -22), r: 10, wob: 1, ph: 4.2 },
    // the northern arm with the fort
    { ...H(-13, -40), r: 9, wob: 0.8, ph: 5.1 },
    { ...H(1, -42), r: 8, wob: 0.6, ph: 0.2 },
    { ...H(14, -40), r: 6, wob: 0.5, ph: 1.9 },
  ],
  hills: [
    { ...H(-28, -24), h: 4, s: 5 },
    { ...H(-6, -42), h: 3.5, s: 5 },
    { ...H(-4, 24), h: 3, s: 6 },
  ],
  floors: [],
  pits: [{ ...H(6, -20), r: 22, h: -4.5 }],
  flats: [{ x0: HAFEN_C.x - 20, z0: HAFEN_C.z + QUAY_Z + 1.25, x1: HAFEN_C.x + QUAY_X1 - 1.25, z1: HAFEN_C.z + 10, h: HAFEN_Y, edge: 1.25 }],
  minX: HAFEN_C.x - 45,
  minZ: HAFEN_C.z - 50,
  maxX: HAFEN_C.x + 45,
  maxZ: HAFEN_C.z + 40,
  res: 1.25,
  grass: true,
};

export const ISLANDS = [NULL_ISLAND, RIFF_ISLAND, HAFEN_ISLAND];

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const SEA_FLOOR = -6;

/** Signed "distance into the island" (negative = sea). */
export function landness(def: IslandDef, x: number, z: number): number {
  let L = -1e9;
  for (const b of def.blobs) {
    const dx = x - b.x;
    const dz = z - b.z;
    const d = Math.hypot(dx, dz);
    const th = Math.atan2(dz, dx);
    const r = b.r + b.wob * (Math.sin(3 * th + b.ph) * 0.6 + Math.sin(5 * th + 2 * b.ph) * 0.4);
    if (r - d > L) L = r - d;
  }
  return L + fbm(x * 0.07, z * 0.07, 2) * 1.4;
}

export function islandHeight(def: IslandDef, x: number, z: number): number {
  const L = landness(def, x, z);
  let h: number;
  if (L < 0) h = -0.35 - (-SEA_FLOOR - 0.35) * smoothstep(0, 9, -L);
  else if (L < 3) h = -0.35 + L / 3;
  else h = 0.65 + (1 - Math.exp(-(L - 3) / 4)) * 0.8 + fbm(x * 0.15, z * 0.15, 2) * 0.3 * smoothstep(3, 7, L);
  const landK = smoothstep(-2, 5, L);
  for (const hl of def.hills) {
    const d2 = (x - hl.x) ** 2 + (z - hl.z) ** 2;
    h += hl.h * Math.exp(-d2 / (2 * hl.s * hl.s)) * landK;
  }
  for (const f of def.floors) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r + 4) h = Math.max(h, f.h - smoothstep(f.r, f.r + 4, d) * 4);
  }
  if (def.pits)
    for (const p of def.pits) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < p.r) h = Math.min(h, p.h + (h - p.h) * smoothstep(p.r * 0.45, p.r, d));
    }
  if (def.flats)
    for (const f of def.flats) {
      const d = Math.hypot(Math.max(f.x0 - x, 0, x - f.x1), Math.max(f.z0 - z, 0, z - f.z1));
      if (d < f.edge) h += (f.h - h) * (1 - smoothstep(0, f.edge, d));
    }
  return h;
}

/** Walkable ground of an island: dry and not too steep, minus obstacles (0.5 cells). */
export function islandNav(def: IslandDef, obstacles: { x: number; z: number; r: number }[] = []): NavGrid {
  const nav = new NavGrid(def.minX, def.minZ, def.maxX - def.minX, def.maxZ - def.minZ, 0.5);
  nav.fill((x, z) => {
    const h = islandHeight(def, x, z);
    if (h < 0.14) return false;
    const dx = Math.abs(islandHeight(def, x + 0.5, z) - islandHeight(def, x - 0.5, z));
    const dz = Math.abs(islandHeight(def, x, z + 0.5) - islandHeight(def, x, z - 0.5));
    return dx < 0.9 && dz < 0.9;
  });
  for (const o of obstacles) nav.paintCircle(o.x, o.z, o.r, 0);
  nav.erode(1);
  return nav;
}

function islandAt(x: number, z: number): IslandDef | null {
  for (const def of ISLANDS) if (x >= def.minX && x <= def.maxX && z >= def.minZ && z <= def.maxZ) return def;
  return null;
}

/** Terrain height anywhere in the world (sea floor between islands). */
export function terrainHeight(x: number, z: number): number {
  const def = islandAt(x, z);
  return def ? islandHeight(def, x, z) : SEA_FLOOR;
}

const C = {
  seabed: new THREE.Color('#c9ad72'),
  wet: new THREE.Color('#d8bf83'),
  sand: new THREE.Color('#f1dc9f'),
  sand2: new THREE.Color('#e9cf8c'),
  grass: new THREE.Color('#82cc62'),
  grass2: new THREE.Color('#4f9d45'),
  rock: new THREE.Color('#9d9586'),
};

export function buildIslandMesh(def: IslandDef): THREE.Mesh {
  const nx = Math.ceil((def.maxX - def.minX) / def.res) + 1;
  const nz = Math.ceil((def.maxZ - def.minZ) / def.res) + 1;
  const hs = new Float32Array(nx * nz);
  const ls = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = def.minX + i * def.res;
      const z = def.minZ + j * def.res;
      hs[j * nx + i] = islandHeight(def, x, z);
      ls[j * nx + i] = landness(def, x, z);
    }

  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const d = new THREE.Vector3();
  const n = new THREE.Vector3();
  const tri = (i0: number, j0: number, i1: number, j1: number, i2: number, j2: number) => {
    const k0 = j0 * nx + i0;
    const k1 = j1 * nx + i1;
    const k2 = j2 * nx + i2;
    if (hs[k0] < -1.4 && hs[k1] < -1.4 && hs[k2] < -1.4) return;
    a.set(def.minX + i0 * def.res, hs[k0], def.minZ + j0 * def.res);
    b.set(def.minX + i1 * def.res, hs[k1], def.minZ + j1 * def.res);
    d.set(def.minX + i2 * def.res, hs[k2], def.minZ + j2 * def.res);
    n.copy(b).sub(a).cross(d.clone().sub(a)).normalize();
    const h = (hs[k0] + hs[k1] + hs[k2]) / 3;
    const L = (ls[k0] + ls[k1] + ls[k2]) / 3;
    const cx = (a.x + b.x + d.x) / 3;
    const cz = (a.z + b.z + d.z) / 3;
    const nz2 = noise2(cx * 0.25, cz * 0.25);
    if (h < -0.3) c.copy(C.seabed);
    else if (h < 0.12) c.copy(C.wet);
    else if (!def.grass && (Math.abs(n.y) < 0.75 || h > 2.6)) c.copy(C.rock);
    else if (!def.grass || L < 4.2 + nz2 * 1.6) c.copy(C.sand).lerp(C.sand2, (nz2 + 1) * 0.35);
    else if (Math.abs(n.y) < 0.82 || h > 4.2) c.copy(C.rock);
    else c.copy(C.grass).lerp(C.grass2, Math.max(0, Math.min(1, (noise2(cx * 0.12, cz * 0.12) + 1) * 0.6)));
    const jitter = 0.97 + ((Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453) % 1) * 0.05;
    c.multiplyScalar(jitter);
    for (const v of [a, b, d]) {
      pos.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
    }
  };
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      // Alternate the diagonal for a less regular look.
      if ((i + j) % 2 === 0) {
        tri(i, j, i, j + 1, i + 1, j);
        tri(i + 1, j, i, j + 1, i + 1, j + 1);
      } else {
        tri(i, j, i, j + 1, i + 1, j + 1);
        tri(i, j, i + 1, j + 1, i + 1, j);
      }
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = def.id !== 'hafen';
  mesh.name = `terrain-${def.id}`;
  return mesh;
}

/** World region covered by the sea-depth texture used for the shallow-water colours. */
export const DEPTH_BOUNDS = { minX: -256, minZ: -320, size: 512 };
export const DEPTH_RANGE = { min: -8, max: 2 };

export function buildDepthTexture(res = 512): THREE.DataTexture {
  const data = new Uint8Array(res * res);
  const step = DEPTH_BOUNDS.size / res;
  for (let j = 0; j < res; j++)
    for (let i = 0; i < res; i++) {
      const x = DEPTH_BOUNDS.minX + (i + 0.5) * step;
      const z = DEPTH_BOUNDS.minZ + (j + 0.5) * step;
      const h = terrainHeight(x, z);
      const t = (h - DEPTH_RANGE.min) / (DEPTH_RANGE.max - DEPTH_RANGE.min);
      data[j * res + i] = Math.round(Math.max(0, Math.min(1, t)) * 255);
    }
  const tex = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}
