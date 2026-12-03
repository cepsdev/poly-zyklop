import * as THREE from 'three';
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

export interface IslandDef {
  id: 'null' | 'riff' | 'hafen';
  blobs: Blob[];
  hills: Hill[];
  floors: Floor[];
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

const RIFF_C = { x: 130, z: -150 };
const ringBlobs: Blob[] = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2;
  return { x: RIFF_C.x + Math.cos(a) * 15, z: RIFF_C.z + Math.sin(a) * 15, r: i === 2 ? 7 : 4.2, wob: 0.6, ph: i };
});

export const RIFF_ISLAND: IslandDef = {
  id: 'riff',
  blobs: ringBlobs,
  hills: [],
  floors: [{ x: RIFF_C.x, z: RIFF_C.z, r: 13, h: -1.1 }],
  minX: RIFF_C.x - 34,
  minZ: RIFF_C.z - 34,
  maxX: RIFF_C.x + 34,
  maxZ: RIFF_C.z + 34,
  res: 2,
  grass: false,
};

export const HAFEN_ISLAND: IslandDef = {
  id: 'hafen',
  blobs: [
    { x: -165, z: -195, r: 28, wob: 2, ph: 0.5 },
    { x: -138, z: -180, r: 14, wob: 1, ph: 2.1 },
    { x: -190, z: -175, r: 16, wob: 1.5, ph: 3.3 },
    { x: -150, z: -220, r: 15, wob: 1, ph: 4.4 },
  ],
  hills: [
    { x: -172, z: -205, h: 9, s: 9 },
    { x: -150, z: -212, h: 5, s: 6 },
  ],
  floors: [],
  minX: -230,
  minZ: -260,
  maxX: -105,
  maxZ: -140,
  res: 2.5,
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
  return h;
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
  mesh.castShadow = def.id === 'null';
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
