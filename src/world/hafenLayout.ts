import type { NavGrid } from '../engine/nav';
import type { XZ } from '../story/route';
import { rand01 } from './noise';
import { HAFEN_C, HAFEN_ISLAND, HAFEN_Y, QUAY_X0, QUAY_X1, QUAY_Z, QUAY_Z1, hafenLocal, islandHeight, islandNav, landness } from './terrain';

/**
 * Layout of Pirate Harbour as plain data (no three.js), so that tools and tests can build its walkable ground.
 * Local coordinates are relative to the quay's corner by the town square (x east, z south); the basin lies north of the quay.
 */
const L = hafenLocal;

/** Important places in Pirate Harbour (world coordinates). */
export const HAFEN_SPOTS = {
  /** On the quay where Poly jumps ashore from the Plus Zwei's helm. */
  landing: L(8, -5.6),
  /** Penny behind her counter, facing south. */
  penny: L(-13.6, -5.35),
  /** Where Poly stands to talk to Penny: towards the counter's east end, so the camera sees both of them. */
  counter: L(-12.0, -3.0),
  /** Centre of the dartboard on the pub's back wall (y = PAVE_Y + DART_Y). */
  dartboard: L(-9.6, -6.04),
  /** The throw line in front of the board. */
  oche: L(-9.6, -2.6),
  /** Minusbart's usual place: by the pub's front corner, leaning on a barrel. */
  minusbart: L(-6.9, -3.3),
  /** Where Poly stands to talk to Minusbart: east of him, so that the camera can look on from the square. */
  minusbartFront: L(-4.9, -2.9),
  kodex: L(-4.8, -5.75),
  kodexFront: L(-4.8, -3.9),
  /** The iron bollard the Plus Zwei is chained to. */
  bollard: L(-3.6, -7.0),
  /** Espadon swims in front of his pontoon. */
  espadon: L(17.5, -14.4),
  /** On the pontoon, facing Espadon. */
  pontoonFront: L(17.5, -11.6),
  /** At the top of the gangway down to the pontoon. */
  gangwayTop: L(17.5, -6.2),
  /** Where Poly stands on the quay to look up at the Plus Zwei. */
  shipFront: L(4, -6.4),
  /** Minusbart's new ship, anchored in the north-east of the basin (bow east), clear of the way in. */
  minusDrei: L(20, -28.5),
  fort: L(-8, -42),
  /** On the west shore, looking across the basin to the fort. */
  lookout: L(-24.2, -15),
  /** The telescope at the lookout, trained on the fort. */
  telescope: L(-24.6, -16.2),
  /** Plank root on the quay's east edge. */
  plankFront: L(23.9, -2.5),
};

/** Minusbart's stance by the pub's corner (yaw), looking out over the square. */
export const MINUSBART_YAW = 0.5;

/** Penny stands on a step behind her counter (so that she can look over it). */
export const PENNY_STEP = 0.3;

/** Height of the dartboard's centre above the square. */
export const DART_Y = 1.75;

/** The Plus Zwei moored alongside the quay, bow west: her rails (3.4 from the keel line) clear the coping by 0.35. */
export const MOORING = { ...L(3.6, -11.35), yaw: -Math.PI / 2 };

/**
 * Into the basin from the end of the voyage (world): between the Minus Drei and Espadon's pontoon, then in a curve
 * to the quay, west of the pontoon, and alongside to the mooring.
 */
export const APPROACH: XZ[] = [L(30, -16), L(22.5, -19.4), L(15, -19.8), L(10, -14.2), L(7, -11.3), L(MOORING.x - HAFEN_C.x, MOORING.z - HAFEN_C.z)];

/** Espadon's floating fencing pontoon, reached by a short gangway from the quay. */
export const PONTOON = {
  x0: HAFEN_C.x + 15,
  x1: HAFEN_C.x + 20,
  z0: HAFEN_C.z - 12.8,
  z1: HAFEN_C.z - 8.9,
  y: 0.55,
  /** gangway centre x and width */
  gx: HAFEN_C.x + 17.5,
  gw: 1.2,
};

export interface House {
  x: number;
  z: number;
  w: number;
  d: number;
  floors: 1 | 2;
  /** The front (door) faces local +z turned by rotY: π = north, towards the square. */
  rotY: number;
  wall: string;
  roof: string;
  shutter: string;
  balcony?: boolean;
}

/** Pastel houses on the slope south of the square, two on the western ridge and a fisher's hut on the east beach. */
export const HOUSES: House[] = [
  { ...L(-15.6, 13.8), w: 5.2, d: 4.2, floors: 2, rotY: Math.PI, wall: '#f2b39b', roof: '#b5532f', shutter: '#3f7f8c' },
  { ...L(-9.3, 13.4), w: 4.4, d: 4.0, floors: 1, rotY: Math.PI, wall: '#f3d77e', roof: '#8e3b2a', shutter: '#2f6f4f' },
  { ...L(-3.0, 14.3), w: 5.6, d: 4.4, floors: 2, rotY: Math.PI, wall: '#a5d3e8', roof: '#c2643c', shutter: '#f4efe4', balcony: true },
  { ...L(3.7, 13.4), w: 4.4, d: 4.0, floors: 1, rotY: Math.PI, wall: '#bfe3b4', roof: '#a8462c', shutter: '#c0473d' },
  { ...L(9.9, 14.0), w: 5.0, d: 4.4, floors: 2, rotY: Math.PI, wall: '#f6c79a', roof: '#7d3a2e', shutter: '#3b5f8c', balcony: true },
  { ...L(16.6, 13.4), w: 4.8, d: 4.0, floors: 1, rotY: Math.PI, wall: '#cdbbe6', roof: '#b5532f', shutter: '#2f6f4f' },
  { ...L(-29.5, -4.5), w: 4.6, d: 4.0, floors: 2, rotY: Math.PI / 2, wall: '#f1e2c2', roof: '#b5532f', shutter: '#3f7f8c' },
  { ...L(-30.5, -10.8), w: 4.2, d: 3.8, floors: 1, rotY: Math.PI / 2, wall: '#f2b39b', roof: '#8e3b2a', shutter: '#2f6f4f' },
  { ...L(30.6, 8.6), w: 3.6, d: 3.2, floors: 1, rotY: Math.PI, wall: '#d6c09a', roof: '#6d7175', shutter: '#3b5f8c' },
];

/** Half extents of a house's footprint along world x and z. */
export function houseHalf(h: House): { hx: number; hz: number } {
  const side = Math.abs(Math.sin(h.rotY)) > 0.5;
  return side ? { hx: h.d / 2, hz: h.w / 2 } : { hx: h.w / 2, hz: h.d / 2 };
}

/** The pub's walls and counter (local), where nobody walks. */
const PUB_BLOCK = { x0: -19.4, z0: -7.6, x1: -7.6, z1: -4.0 };

/** "The plank": a narrow pier sticking out east from the quay corner, with numbered boards from −3 to 4. */
export const PLANK = {
  x0: HAFEN_C.x + QUAY_X1,
  z: HAFEN_C.z - 2.5,
  y: HAFEN_Y + 0.07,
  w: 1.3,
  /** length of one numbered board */
  step: 1.25,
  /** plain boards before the first number */
  lead: 0.7,
  first: -3,
  last: 4,
};

/** World x of the centre of the plank's board with number n (may lie beyond the end, where Minusbart falls). */
export function plankX(n: number): number {
  return PLANK.x0 + PLANK.lead + (n - PLANK.first + 0.5) * PLANK.step;
}

/** World x of the plank's far end. */
export const PLANK_END = PLANK.x0 + PLANK.lead + (PLANK.last - PLANK.first + 1) * PLANK.step;

/**
 * Ip flies with Poly's hat from perch to perch, one riddle on each: the pub's name board, the fort's flagpole
 * (only to be seen through the telescope), the well, the Plus Zwei's masthead and the plank's end pile.
 * Where Poly stands to talk to him on each of them:
 */
export const PERCH_VIEWS: XZ[] = [L(-13.5, 0.6), HAFEN_SPOTS.lookout, L(4.5, 6.4), L(4.4, -4.4), { x: plankX(1), z: PLANK.z }];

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

/** Local areas kept free of scattered decor: [x, z, radius]. */
const KEEP: [number, number, number][] = [
  [-24.2, -15, 3.5], // lookout
  [27, 1, 4], // plank root and the beach below it
];

/** The paved town square (local), where nothing is scattered. */
const SQUARE = { x0: -21, x1: 26.5, z0: -9, z1: 11.5 };

const keepFree = (lx: number, lz: number, extra: number) =>
  KEEP.every(([x, z, r]) => (lx - x) ** 2 + (lz - z) ** 2 > (r + extra) ** 2) &&
  !(lx > SQUARE.x0 - extra && lx < SQUARE.x1 + extra && lz > SQUARE.z0 - extra && lz < SQUARE.z1 + extra) &&
  HOUSES.every((h) => {
    const { hx, hz } = houseHalf(h);
    return Math.abs(HAFEN_C.x + lx - h.x) > hx + 1 + extra || Math.abs(HAFEN_C.z + lz - h.z) > hz + 1 + extra;
  });

let decorCache: Decor[] | null = null;

/** Palms, rocks and plants around the town – a deterministic scatter that leaves the square free. */
export function hafenDecor(): Decor[] {
  if (decorCache) return decorCache;
  const out: Decor[] = [];
  const far = (lx: number, lz: number, d: number) => out.every((o) => (o.x - HAFEN_C.x - lx) ** 2 + (o.z - HAFEN_C.z - lz) ** 2 > d * d);
  const add = (d: Omit<Decor, 'x' | 'z'>, lx: number, lz: number) => out.push({ ...d, ...L(lx, lz) });

  let palms = 0;
  for (let i = 0; i < 3000 && palms < 34; i++) {
    const lx = -44 + rand01(i * 5 + 201) * 88;
    const lz = -49 + rand01(i * 5 + 202) * 88;
    const w = L(lx, lz);
    const land = landness(HAFEN_ISLAND, w.x, w.z);
    const h = islandHeight(HAFEN_ISLAND, w.x, w.z);
    if (land < 1.2 || h > 3.2 || h < 0.3) continue;
    // the fort's hilltop stays bare
    if (lz < -36 && Math.hypot(lx + 8, lz + 41.5) < 7) continue;
    if (!keepFree(lx, lz, 1.5) || !far(lx, lz, 4.4)) continue;
    const k = Math.floor(rand01(i * 5 + 203) * PALMS.length);
    add({ model: PALMS[k], rotY: rand01(i * 5 + 204) * Math.PI * 2, scale: 1.05 + rand01(i * 5 + 205) * 0.35, yOff: -0.05, r: 0.5, palm: true }, lx, lz);
    palms++;
  }

  const rocks = ['rocks-sand-a', 'rocks-sand-b', 'rocks-sand-c'];
  let n = 0;
  for (let i = 0; i < 1200 && n < 14; i++) {
    const lx = -44 + rand01(i * 3 + 7001) * 88;
    const lz = -49 + rand01(i * 3 + 7002) * 88;
    const w = L(lx, lz);
    const land = landness(HAFEN_ISLAND, w.x, w.z);
    if (land < 0.2 || land > 1.6 || !keepFree(lx, lz, 1) || !far(lx, lz, 3.5)) continue;
    const s = 0.55 + rand01(i * 3 + 7003) * 0.4;
    add({ model: rocks[i % 3], rotY: lx * 0.7, scale: s, yOff: -0.2, r: 1.8 * s }, lx, lz);
    n++;
  }

  n = 0;
  for (let i = 0; i < 1500 && n < 46; i++) {
    const lx = -44 + rand01(i * 3 + 9101) * 88;
    const lz = -49 + rand01(i * 3 + 9102) * 88;
    const w = L(lx, lz);
    const land = landness(HAFEN_ISLAND, w.x, w.z);
    if (land < 2 || islandHeight(HAFEN_ISLAND, w.x, w.z) > 3.4 || !keepFree(lx, lz, 0) || !far(lx, lz, 1.6)) continue;
    const name = rand01(i + 9800) < 0.5 ? 'grass-plant' : 'grass';
    add({ model: name, rotY: rand01(i + 9900) * 6.28, scale: (name === 'grass' ? 0.85 : 0.6) + rand01(i + 9950) * 0.3, yOff: -0.02, r: 0 }, lx, lz);
    n++;
  }
  decorCache = out;
  return out;
}

/** Walkable ground of Pirate Harbour: the town and the west shore, the quay, the pontoon and the plank, minus props. */
export function hafenNav(obstacles: { x: number; z: number; r: number }[]): NavGrid {
  const decor = hafenDecor().filter((d) => d.r > 0);
  const nav = islandNav(HAFEN_ISLAND, [...obstacles, ...decor.map((d) => ({ x: d.x, z: d.z, r: d.r }))]);
  const C = HAFEN_C;
  // the stone quay over the sloping ground behind its wall (overlapping the town's ground, so no eroded seam is left between)
  nav.paintRect(C.x + QUAY_X0 + 0.4, C.z + QUAY_Z + 0.5, C.x + QUAY_X1 - 0.5, C.z + QUAY_Z + 3, 1);
  nav.paintRect(C.x + QUAY_X1 - 3, C.z + QUAY_Z + 0.5, C.x + QUAY_X1 - 0.5, C.z + QUAY_Z1 - 0.3, 1);
  const p = PONTOON;
  nav.paintRect(p.gx - 0.3, p.z1 - 0.3, p.gx + 0.3, C.z + QUAY_Z + 0.6, 1);
  nav.paintRect(p.x0 + 0.45, p.z0 + 0.45, p.x1 - 0.45, p.z1 - 0.3, 1);
  const k = PLANK;
  nav.paintRect(k.x0 - 0.6, k.z - k.w / 2 + 0.4, PLANK_END - 0.35, k.z + k.w / 2 - 0.4, 1);
  const b = PUB_BLOCK;
  nav.paintRect(C.x + b.x0 - 0.5, C.z + b.z0, C.x + b.x1 + 0.5, C.z + b.z1 + 0.5, 0);
  for (const h of HOUSES) {
    const { hx, hz } = houseHalf(h);
    nav.paintRect(h.x - hx - 0.55, h.z - hz - 0.55, h.x + hx + 0.55, h.z + hz + 0.55, 0);
  }
  // props standing on the painted decks and strips (the pontoon's dummy, bollards on the quay), with the margin erosion gives elsewhere
  for (const o of [...obstacles, ...decor]) nav.paintCircle(o.x, o.z, o.r + 0.3, 0);
  return nav;
}

/** Top of the paving stones on the square and of the quay's coping. */
export const PAVE_Y = HAFEN_Y + 0.04;

/** Is local (lx, lz) on the paved square or the quay's coping (which overhangs the wall's face by 0.1)? */
export function pavedLocal(lx: number, lz: number): boolean {
  if (lx < -20 || lx > QUAY_X1 + 0.2 || lz < QUAY_Z - 0.2 || lz > 10) return false;
  // west of the quay's end the pub stands on the beach; east of the square below the quay lies the beach
  if (lx < QUAY_X0 && lz < QUAY_Z + 1.25) return false;
  if (lx > QUAY_X1 - 1.25 && lz > QUAY_Z1 + 0.2) return false;
  return true;
}

/** Height of the paving (square and quay) at a world point, or null. */
export function hafenPavedAt(x: number, z: number): number | null {
  return pavedLocal(x - HAFEN_C.x, z - HAFEN_C.z) ? PAVE_Y : null;
}

/** Height of walkable planks (the pontoon, its gangway, the plank) at a point, or null. */
export function hafenDeckAt(x: number, z: number): number | null {
  const k = PLANK;
  if (x >= k.x0 - 0.1 && x <= PLANK_END + 0.1 && Math.abs(z - k.z) <= k.w / 2) return k.y;
  const p = PONTOON;
  if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return p.y;
  // the gangway rests on the coping and runs down to the pontoon
  const top = HAFEN_C.z + QUAY_Z + 0.2;
  if (Math.abs(x - p.gx) <= p.gw / 2 && z <= top && z > p.z1) return PAVE_Y + ((p.y - PAVE_Y) * (top - z)) / (top - p.z1);
  return null;
}
