import type { NavGrid } from '../engine/nav';
import { rand01 } from './noise';
import { RIFF_C, RIFF_ISLAND, islandHeight, islandNav, landness, riffLocal } from './terrain';

/**
 * Layout of Reef Island as plain data (no three.js), so that tools and tests can build its walkable ground.
 * Local coordinates are relative to the lagoon's centre (x east, z south).
 */
const L = riffLocal;

/** Important places on Reef Island (world coordinates). */
export const RIFF_SPOTS = {
  /** End of the raft trip from Null-Insel, outside the lagoon entrance. */
  landing: L(-1, 21.7),
  /** Coral head in the lagoon where the raft breaks apart. */
  coral: L(3, 7.8),
  /** Poly's hat sinks into the Blue Hole here. */
  hatSink: L(6.2, 2.4),
  /** Poly wades ashore on the south-east beach. */
  ashore: L(12.8, 7.2),
  blueHole: L(6.5, 0),
  egon: L(15.9, 2.9),
  /** The diving bell hangs from Egon's crane over the Blue Hole. */
  bell: L(7.63, 0),
  /** Mooring of the raised ship (bow north, port side with the cannons facing the reef gate). */
  ship: L(5.6, 0),
  powderDoor: L(-0.5, -19.9),
  /** Where Poly stands in front of the powder room door. */
  powderFront: L(-0.5, -17.4),
  oktavia: L(-15.6, -8.5),
  oktaviaFront: L(-12.3, -8.6),
  /** The rock Minusbart rolled into the reef gate. */
  gateRock: L(-16.6, 0),
};

/** Egon's dock: a plank walk from the east beach to the edge of the Blue Hole, with a square head for the crane. */
export const DOCK = {
  z: RIFF_C.z,
  /** x of the beach end */
  root: RIFF_C.x + 15.6,
  /** x of the lagoon end */
  end: RIFF_C.x + 10.0,
  /** x where the square head begins */
  head: RIFF_C.x + 12.6,
  w: 1.7,
  headW: 3.0,
  deckY: 0.9,
};

/** Egon's crane at the north-west corner of the dock head. */
export const CRANE = { x: RIFF_C.x + 10.4, z: RIFF_C.z - 1.15, height: 5.0, boom: 3.0 };

export interface Decor {
  model: string;
  x: number;
  z: number;
  rotY: number;
  scale: number;
  yOff: number;
  /** obstacle radius for the walkable ground (0 = none) */
  r: number;
  palm?: boolean;
}

const PALMS = ['palm-bend', 'palm-straight', 'palm-detailed-bend', 'palm-detailed-straight'];

/** Local areas kept free of decor: [x, z, radius]. */
const KEEP: [number, number, number][] = [
  [13.5, 0.5, 4.2], // dock root and Egon
  [16, 3, 2.2],
  [12.8, 7.2, 2.5], // where Poly wades ashore
  [-0.5, -19, 4.2], // powder room door
  [-14.8, -8.5, 4.4], // Oktavia's platform
  [-1, 17, 4.5], // lagoon entrance
];

const keepFree = (lx: number, lz: number, extra: number) => KEEP.every(([x, z, r]) => (lx - x) ** 2 + (lz - z) ** 2 > (r + extra) ** 2);

let decorCache: Decor[] | null = null;

/** Palms, rocks and plants – a deterministic scatter that leaves the walkway along the ring free. */
export function riffDecor(): Decor[] {
  if (decorCache) return decorCache;
  const out: Decor[] = [];
  const far = (lx: number, lz: number, d: number) => out.every((o) => (o.x - RIFF_C.x - lx) ** 2 + (o.z - RIFF_C.z - lz) ** 2 > d * d);
  const add = (d: Omit<Decor, 'x' | 'z'>, lx: number, lz: number) => out.push({ ...d, ...L(lx, lz) });

  // palms: on the outer half of the ring (the inner half is the walkway), anywhere on the wild south-west arc
  let palms = 0;
  for (let i = 0; i < 2000 && palms < 30; i++) {
    const lx = -34 + rand01(i * 5 + 101) * 68;
    const lz = -34 + rand01(i * 5 + 102) * 68;
    const w = L(lx, lz);
    const land = landness(RIFF_ISLAND, w.x, w.z);
    const r = Math.hypot(lx, lz);
    const ang = (Math.atan2(lz, lx) * 180) / Math.PI;
    const wild = ang > 100 && ang < 170;
    const hill = lz < -19 && Math.abs(lx + 0.5) < 9;
    if (land < 1.1) continue;
    if (!wild && !hill && (r < 19.3 || land > 3.4)) continue;
    if (hill && islandHeight(RIFF_ISLAND, w.x, w.z) > 2.2) continue;
    if (!keepFree(lx, lz, 1) || !far(lx, lz, 4.6)) continue;
    const k = Math.floor(rand01(i * 5 + 103) * PALMS.length);
    add({ model: PALMS[k], rotY: rand01(i * 5 + 104) * Math.PI * 2, scale: 1.05 + rand01(i * 5 + 105) * 0.35, yOff: -0.05, r: 0.5, palm: true }, lx, lz);
    palms++;
  }

  // rocks along the outer shore
  const rocks = ['rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c'];
  let n = 0;
  for (let i = 0; i < 800 && n < 9; i++) {
    const lx = -34 + rand01(i * 3 + 5001) * 68;
    const lz = -34 + rand01(i * 3 + 5002) * 68;
    const w = L(lx, lz);
    const land = landness(RIFF_ISLAND, w.x, w.z);
    if (land < 0.2 || land > 1.6 || Math.hypot(lx, lz) < 19 || !keepFree(lx, lz, 1) || !far(lx, lz, 3.5)) continue;
    const s = 0.55 + rand01(i * 3 + 5003) * 0.35;
    add({ model: rocks[i % 3], rotY: lx * 0.7, scale: s, yOff: -0.2, r: 1.8 * s }, lx, lz);
    n++;
  }

  // plants on the sand
  n = 0;
  for (let i = 0; i < 900 && n < 34; i++) {
    const lx = -34 + rand01(i * 3 + 9001) * 68;
    const lz = -34 + rand01(i * 3 + 9002) * 68;
    const w = L(lx, lz);
    const land = landness(RIFF_ISLAND, w.x, w.z);
    if (land < 2 || islandHeight(RIFF_ISLAND, w.x, w.z) > 2.4 || !keepFree(lx, lz, 0) || !far(lx, lz, 1.6)) continue;
    const name = rand01(i + 9500) < 0.55 ? 'grass-plant' : 'grass';
    add({ model: name, rotY: rand01(i + 9600) * 6.28, scale: (name === 'grass' ? 0.8 : 0.55) + rand01(i + 9700) * 0.3, yOff: -0.02, r: 0 }, lx, lz);
    n++;
  }
  decorCache = out;
  return out;
}

/** Walkable ground of Reef Island: the ring of sand, Egon's dock, minus props. */
export function riffNav(obstacles: { x: number; z: number; r: number }[]): NavGrid {
  const decor = riffDecor().filter((d) => d.r > 0);
  const nav = islandNav(RIFF_ISLAND, [...obstacles, ...decor.map((d) => ({ x: d.x, z: d.z, r: d.r }))]);
  const d = DOCK;
  nav.paintRect(d.end + 0.6, d.z - 0.35, d.root + 1.2, d.z + 0.35, 1);
  nav.paintRect(d.end + 0.6, d.z - d.headW / 2 + 0.6, d.head - 0.3, d.z + d.headW / 2 - 0.6, 1);
  nav.paintCircle(CRANE.x, CRANE.z, 0.75, 0);
  return nav;
}

/** Height of Egon's dock planks at a point, or null. */
export function dockDeckAt(x: number, z: number): number | null {
  const d = DOCK;
  const dz = Math.abs(z - d.z);
  if (x < d.end || x > d.root + 0.3) return null;
  if (dz <= d.w / 2 || (x <= d.head && dz <= d.headW / 2)) return d.deckY;
  return null;
}
