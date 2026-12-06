import * as THREE from 'three';
import { mat } from '../characters/parts';
import { makeSabre } from '../characters/sabre';
import { onLangChange, tr } from '../i18n';
import { loc, type Loc } from '../loc';
import { Batch, shade } from './batch';
import { makeDartboard, type Dartboard } from './dartboard';
import { DART_Y, HAFEN_SPOTS, PAVE_Y, PENNY_STEP, type House } from './hafenLayout';
import { rand01 } from './noise';
import { HAFEN_C, HAFEN_ISLAND, QUAY_X0, QUAY_X1, QUAY_Z, QUAY_Z1, islandHeight } from './terrain';

const C = HAFEN_C;
const TILE = ['#cbbfa7', '#bfb39c', '#d4c8b1', '#b8aa92', '#c6b598'];
const STONE = ['#a59b8a', '#9b917f', '#b1a795', '#958b7a', '#aaa08c'];
const WET = ['#7f816c', '#767a62', '#888b74'];
const DEEP = ['#5f6a55', '#56614c', '#64705a'];
const COPING = ['#cfc6b3', '#c6bca8', '#d6cdbb'];
const MORTAR = '#857c6b';
const PLASTER = '#e2c189';
const DARK_WOOD = '#5a3a22';
const WOOD = '#8a5a30';

/** Top of the quay's masonry, right under the coping slabs. */
const WALL_TOP = PAVE_Y - 0.2;

/** The pirate code on the board by the quay: one article per link of the chain. */
export const KODEX_TITLE = loc('Piratenkodex', 'Pirate Code');
export const KODEX: Loc[] = [
  loc('Wer Schulden hat, segelt nicht.', 'Debtors do not sail.'),
  loc('Streit um ein Schiff entscheidet das Rechenfechten.', 'A quarrel over a ship is settled by maths fencing.'),
  loc('Kein Duell ohne Säbel, Fechtbrief und Hut.', 'No duel without sabre, licence and hat.'),
  loc('Wer von der Planke fällt, hat verloren.', 'Whoever falls off the plank loses.'),
];

/** Running-bond paving over the square, with a kerb along its land sides. */
export function buildPavement(): THREE.Mesh {
  const b = new Batch();
  const th = 0.09;
  // row bands: the strip by the quay's coping, the square beside the quay, the square south of it
  const bands: [number, number, number][] = [
    [QUAY_Z + 0.7, QUAY_Z + 1.25, 1],
    [QUAY_Z + 1.25, QUAY_Z1, 11],
    [QUAY_Z1, 10, 7],
  ];
  let row = 0;
  for (const [z0, z1, n] of bands) {
    const dz = (z1 - z0) / n;
    const zc0 = (z0 + z1) / 2;
    const xa = zc0 < QUAY_Z + 1.25 ? QUAY_X0 : -20;
    const xb = zc0 > QUAY_Z1 ? QUAY_X1 - 1.25 : QUAY_X1 - 0.7;
    b.box(xb - xa, 0.1, z1 - z0, MORTAR, C.x + (xa + xb) / 2, PAVE_Y - 0.08, C.z + zc0);
    for (let r = 0; r < n; r++, row++) {
      const za = z0 + r * dz;
      const off = row % 2 ? 0.55 : 0;
      for (let x = xa - off, i = 0; x < xb; x += 1.1, i++) {
        const t0 = Math.max(x, xa);
        const t1 = Math.min(x + 1.1, xb);
        if (t1 - t0 < 0.1) continue;
        const col = TILE[Math.floor(rand01(row * 977 + i * 13 + 5) * TILE.length)];
        const lift = (rand01(row * 31 + i * 7 + 2) - 0.5) * 0.014;
        b.box(t1 - t0 - 0.07, th, dz - 0.07, col, C.x + (t0 + t1) / 2, PAVE_Y - th / 2 + lift, C.z + za + dz / 2);
      }
    }
  }
  // kerb along the west side and the south side
  const kerb = (x0: number, z0: number, x1: number, z1: number, seed: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(len / 0.95));
    for (let i = 0; i < n; i++) {
      const k0 = i / n;
      const k1 = (i + 1) / n;
      const cx = x0 + (x1 - x0) * ((k0 + k1) / 2);
      const cz = z0 + (z1 - z0) * ((k0 + k1) / 2);
      const col = STONE[Math.floor(rand01(seed + i * 3) * STONE.length)];
      const l = len / n - 0.04;
      if (x0 === x1) b.box(0.3, 0.55, l, col, C.x + cx, PAVE_Y - 0.21, C.z + cz);
      else b.box(l, 0.55, 0.3, col, C.x + cx, PAVE_Y - 0.21, C.z + cz);
    }
  };
  kerb(-20.15, QUAY_Z + 1.25, -20.15, 10.15, 300);
  kerb(-20.3, 10.15, QUAY_X1 - 1.25, 10.15, 400);
  return b.build();
}

/** A run of masonry: `along` the axis from a0 to a1, its face at `face`, the wall lying on the `dir` side of it. */
function masonry(b: Batch, along: 'x' | 'z', a0: number, a1: number, face: number, dir: 1 | -1, seed: number): void {
  const put = (a: number, len: number, y: number, h: number, depth: number, out: number, col: THREE.ColorRepresentation) => {
    const dc = face + dir * (depth / 2 - out);
    if (along === 'x') b.box(len, h, depth, col, a, y, dc);
    else b.box(depth, h, len, col, dc, y, a);
  };
  for (let c = 0; c < 5; c++) {
    const y1 = WALL_TOP - c * 0.5;
    const pal = y1 > 0.5 ? STONE : y1 > 0 ? WET : DEEP;
    let a = a0 - (c % 2) * 0.55;
    for (let i = 0; a < a1; i++) {
      const r = seed + c * 131 + i * 7;
      const len = 0.85 + rand01(r) * 0.65;
      const s0 = Math.max(a, a0);
      const s1 = Math.min(a + len, a1);
      a += len;
      if (s1 - s0 < 0.12) continue;
      put((s0 + s1) / 2, s1 - s0 - 0.045, y1 - 0.25, 0.455, 0.5, rand01(r + 3) * 0.06, pal[Math.floor(rand01(r + 1) * pal.length)]);
    }
  }
  const mid = (a0 + a1) / 2;
  const yb = WALL_TOP - 2.5;
  put(mid, a1 - a0, (WALL_TOP + yb) / 2, WALL_TOP - yb, 0.47, -0.03, MORTAR);
  put(mid, a1 - a0, (yb - 4.8) / 2, yb + 4.8, 0.5, -0.02, '#4c5644');
}

/** Coping slabs along a run (`w0`..`w1` across it). */
function coping(b: Batch, along: 'x' | 'z', a0: number, a1: number, w0: number, w1: number, seed: number): void {
  let a = a0;
  for (let i = 0; a < a1 - 0.05; i++) {
    const len = Math.min(1.0 + rand01(seed + i * 5) * 0.55, a1 - a);
    const col = COPING[Math.floor(rand01(seed + i * 5 + 2) * COPING.length)];
    const m = a + len / 2;
    if (along === 'x') b.box(len - 0.035, 0.2, w1 - w0, col, m, PAVE_Y - 0.1, (w0 + w1) / 2);
    else b.box(w1 - w0, 0.2, len - 0.035, col, (w0 + w1) / 2, PAVE_Y - 0.1, m);
    a += len;
  }
}

/** The harbour's quay: stone walls along the basin and down the east side, with coping slabs on top. */
export function buildQuay(): THREE.Mesh {
  const b = new Batch();
  const fN = C.z + QUAY_Z - 0.1;
  const fE = C.x + QUAY_X1 + 0.1;
  const fS = C.z + QUAY_Z1 + 0.1;
  masonry(b, 'x', C.x + QUAY_X0, fE, fN, 1, 11);
  masonry(b, 'z', fN + 0.5, fS, fE, -1, 23);
  masonry(b, 'x', C.x + QUAY_X1 - 1.35, fE - 0.5, fS, -1, 37);
  coping(b, 'x', C.x + QUAY_X0 - 0.05, fE + 0.1, fN - 0.1, C.z + QUAY_Z + 0.7, 51);
  coping(b, 'z', C.z + QUAY_Z + 0.7, fS + 0.1, C.x + QUAY_X1 - 0.7, fE + 0.1, 63);
  b.box(0.55, 0.2, 0.2, COPING[1], C.x + QUAY_X1 - 0.975, PAVE_Y - 0.1, C.z + QUAY_Z1 + 0.1);
  // iron mooring rings on the wall
  const ring = new THREE.TorusGeometry(0.16, 0.035, 5, 12);
  for (const lx of [-9.5, 1.5, 12.5, 21.5]) b.add(ring, '#3a3530', C.x + lx, PAVE_Y - 0.55, fN - 0.04, { rx: 0.25 });
  return b.build();
}

/** A house with plinth, hip roof, door, shuttered windows and maybe a balcony; its front looks along local +z. */
export function buildHouse(h: House, seed: number): { mesh: THREE.Mesh; top: number } {
  const b = new Batch();
  const { w, d } = h;
  const cos = Math.cos(h.rotY);
  const sin = Math.sin(h.rotY);
  const ground = (px: number, pz: number) => islandHeight(HAFEN_ISLAND, h.x + px * cos + pz * sin, h.z - px * sin + pz * cos);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const g = ground((i / 4 - 0.5) * (w + 0.3), (j / 4 - 0.5) * (d + 0.3));
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
  }
  const floor = hi + 0.05;
  const base = lo - 0.8 - floor;
  const H = h.floors * 2.7;
  const stone = STONE[seed % STONE.length];
  const trim = '#f3ecdc';
  b.box(w + 0.24, 0.3 - base, d + 0.24, stone, 0, (base + 0.3) / 2, 0);
  b.box(w, H, d, h.wall, 0, 0.3 + H / 2, 0);
  b.box(w + 0.2, 0.15, d + 0.2, shade(h.wall, 0.82), 0, 0.3 + H, 0);
  if (h.floors === 2) b.box(w + 0.06, 0.1, d + 0.06, shade(h.wall, 0.9), 0, 0.3 + 2.7, 0);
  const roofH = 0.3 * Math.min(w, d) + 0.55;
  b.hipRoof(w, d, roofH, 0.38, 0.12, h.roof, '#efe3c8', 0, 0.3 + H + 0.075, 0);
  b.box(0.5, 1.3, 0.5, shade(stone, 0.9), w / 4, 0.3 + H + roofH * 0.55, -d / 6);

  // something on a face: u runs along the face (left to right seen from outside), n out of it
  type Face = 'front' | 'back' | 'left' | 'right';
  const onFace = (f: Face, u: number, y: number, out: number, sx: number, sy: number, sz: number, col: THREE.ColorRepresentation) => {
    if (f === 'front') b.box(sx, sy, sz, col, u, y, d / 2 + out);
    else if (f === 'back') b.box(sx, sy, sz, col, -u, y, -d / 2 - out);
    else if (f === 'right') b.box(sz, sy, sx, col, w / 2 + out, y, -u);
    else b.box(sz, sy, sx, col, -w / 2 - out, y, u);
  };
  const windowAt = (f: Face, u: number, y: number, tall = false) => {
    const wh = tall ? 1.95 : 1.0;
    const wy = tall ? y - 0.45 : y;
    onFace(f, u, wy, 0.012, 0.88, wh + 0.14, 0.03, trim);
    onFace(f, u, wy, 0.03, 0.72, wh, 0.04, '#2e3b46');
    onFace(f, u, wy, 0.04, 0.05, wh, 0.03, trim);
    if (!tall) onFace(f, u, wy - wh / 2 - 0.05, 0.07, 0.98, 0.07, 0.16, trim);
    for (const s of [-1, 1]) onFace(f, u + s * 0.56, wy, 0.035, 0.36, wh + 0.08, 0.05, h.shutter);
  };
  // evenly spaced openings along a face; on the ground floor the door takes one of the front slots
  const slots = (len: number) => {
    const n = Math.max(1, Math.floor((len - 0.3) / 1.5));
    return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * ((len - 0.3) / n));
  };
  const front = slots(w);
  const doorSlot = Math.floor((front.length - 1) / 2);
  const door = front[doorSlot];
  const y1 = 0.3 + 1.5;
  // door, frame and steps down to the ground
  onFace('front', door, 0.3 + 1.02, 0.01, 1.18, 2.1, 0.05, shade(h.wall, 0.8));
  onFace('front', door, 0.3 + 0.97, 0.035, 0.95, 1.94, 0.06, h.shutter === '#f4efe4' ? '#6b4426' : shade(h.shutter, 0.75));
  const below = ground(door, d / 2 + 0.6) - floor;
  const drop = 0.3 - below;
  const n = Math.max(1, Math.round(drop / 0.24));
  for (let k = 1; k < n; k++) {
    const top = 0.3 - k * (drop / n);
    const z = 0.12 + (k - 0.5) * 0.32;
    onFace('front', door, (top + below - 0.4) / 2, z, 1.4, top - below + 0.4, 0.32, stone);
  }
  for (let f = 0; f < h.floors; f++) {
    const y = y1 + f * 2.7;
    front.forEach((u, i) => {
      if (f === 0 && i === doorSlot) return;
      windowAt('front', u, y, f === 1 && h.balcony && i === doorSlot);
    });
    for (const u of slots(w)) windowAt('back', u, y);
    for (const u of slots(d)) {
      windowAt('left', u, y);
      windowAt('right', u, y);
    }
  }
  if (h.balcony) {
    // narrow enough to stay clear of the neighbouring windows' shutters
    const bw = 1.6;
    const by = 0.3 + 2.7;
    b.box(bw, 0.12, 0.85, stone, 0, by, d / 2 + 0.42);
    const iron = '#2f2f33';
    b.box(bw, 0.05, 0.05, iron, 0, by + 0.95, d / 2 + 0.82);
    for (const s of [-1, 1]) b.box(0.05, 0.05, 0.8, iron, (s * bw) / 2, by + 0.95, d / 2 + 0.42);
    for (let x = -bw / 2; x <= bw / 2 + 0.01; x += 0.16) b.box(0.03, 0.9, 0.03, iron, x, by + 0.5, d / 2 + 0.82);
    for (const s of [-1, 1]) for (let z = 0.1; z < 0.8; z += 0.16) b.box(0.03, 0.9, 0.03, iron, (s * bw) / 2, by + 0.5, d / 2 + z);
  }
  const mesh = b.build();
  mesh.position.set(h.x, floor, h.z);
  mesh.rotation.set(0, h.rotY, (rand01(seed * 17 + 3) - 0.5) * 0.035);
  mesh.name = 'house';
  // where gulls sit: the chimney and the roof's ridge (its tip when the roof is a pyramid)
  const ridgeY = 0.3 + H + 0.075 + roofH;
  const ridge = Math.abs(w - d) / 2 * 0.7;
  mesh.userData.perches = [
    [w / 4, 0.3 + H + roofH * 0.55 + 0.65, -d / 6],
    ...(ridge < 0.3 ? [[0, ridgeY, 0]] : w >= d ? [[-ridge, ridgeY, 0], [ridge, ridgeY, 0]] : [[0, ridgeY, -ridge], [0, ridgeY, ridge]]),
  ];
  return { mesh, top: floor + 0.3 + H + roofH };
}

/** Wraps text into lines no wider than `max` pixels. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const t = line ? `${line} ${word}` : word;
    if (ctx.measureText(t).width > max && line) {
      lines.push(line);
      line = word;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

function parchment(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.7);
  g.addColorStop(0, '#f4e7c4');
  g.addColorStop(1, '#d2b77f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(90,55,20,0.55)';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, w - 28, h - 28);
}

/** The pirate code on a little roofed board by the quay. */
export function buildKodex(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'kodex';
  const wood = mat('#6b4426', { flatShading: true });
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.75, 0.14), wood);
    post.position.set(s * 1.12, 1.375, -0.02);
    g.add(post);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.62, 0.08), wood);
  back.position.set(0, 1.65, -0.02);
  g.add(back);
  const roofMat = mat('#8e3b2a', { flatShading: true });
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.07, 0.42), roofMat);
    r.position.set(0, 2.68, s * 0.17);
    r.rotation.x = s * 0.55;
    g.add(r);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 720;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const draw = () => {
    const ctx = canvas.getContext('2d')!;
    parchment(ctx, canvas.width, canvas.height);
    ctx.fillStyle = '#3a2410';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '96px "Pirata One", serif';
    ctx.fillText(tr(KODEX_TITLE), canvas.width / 2, 118);
    ctx.fillRect(170, 142, canvas.width - 340, 4);
    ctx.textAlign = 'left';
    ctx.font = '800 40px Nunito, sans-serif';
    let y = 212;
    KODEX.forEach((a, i) => {
      ctx.fillText(`${['I', 'II', 'III', 'IV'][i]}.`, 70, y);
      for (const line of wrap(ctx, tr(a), canvas.width - 230)) {
        ctx.fillText(line, 160, y);
        y += 50;
      }
      y += 22;
    });
    tex.needsUpdate = true;
  };
  draw();
  onLangChange(draw);
  // the fonts may arrive after the first drawing
  void document.fonts?.ready.then(draw);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.48), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  face.position.set(0, 1.65, 0.025);
  g.add(face);
  return g;
}

export interface Pub {
  group: THREE.Group;
  dartboard: Dartboard;
  /** The prize: the sabre hanging above the dartboard (hidden once Poly has won it). */
  sabre: THREE.Group;
  /** Top of the name board (a perch). */
  signTop: THREE.Vector3;
  obstacles: { x: number; z: number; r: number }[];
}

/** Penny's pub on the quay: back wall with shelves, counter, striped awning, darts corner, terrace tables. */
export function buildPub(name: Loc): Pub {
  const group = new THREE.Group();
  group.name = 'pub';
  const b = new Batch();
  const X = (lx: number) => C.x + lx;
  const Z = (lz: number) => C.z + lz;
  const G = PAVE_Y;
  const x0 = -19.3;
  const x1 = -7.7;
  const xm = (x0 + x1) / 2;
  const len = x1 - x0;
  // the building on the quay's edge
  const zb = QUAY_Z + 0.15;
  const zf = -6.1;
  b.box(len + 0.12, G + 0.45 + 2.4, zf - zb + 0.12, '#9d9384', X(xm), (G + 0.45 - 2.4) / 2, Z((zb + zf) / 2));
  b.box(len, 3.0, zf - zb, PLASTER, X(xm), G + 0.45 + 1.5, Z((zb + zf) / 2));
  b.box(len + 0.2, 0.12, zf - zb + 0.2, '#c9a46a', X(xm), G + 3.51, Z((zb + zf) / 2));
  b.hipRoof(len, zf - zb, 0.75, 0.3, 0.1, '#b5532f', '#e8dcc0', X(xm), G + 3.57, Z((zb + zf) / 2));
  // windows towards the basin
  for (const lx of [-17.2, -13.5, -9.8]) {
    b.box(0.9, 1.15, 0.04, '#f3ecdc', X(lx), G + 2.0, Z(zb - 0.01));
    b.box(0.72, 0.98, 0.05, '#2e3b46', X(lx), G + 2.0, Z(zb - 0.02));
    for (const s of [-1, 1]) b.box(0.42, 1.05, 0.05, '#2f6f4f', X(lx + s * 0.66), G + 2.0, Z(zb - 0.03));
  }
  // quoins
  for (let y = G + 0.5, i = 0; y < G + 3.4; y += 0.42, i++) {
    for (const [lx, s] of [[x0, -1], [x1, 1]] as const) {
      b.box(0.1, 0.36, i % 2 ? 0.45 : 0.7, '#c2b49a', X(lx + s * 0.03), y + 0.18, Z(zb + (i % 2 ? 0.2 : 0.33)));
    }
  }
  // wing walls
  for (const [a, c] of [[x0, x0 + 0.5], [x1 - 0.5, x1]]) {
    b.box(c - a, 0.6, 1.25, '#9d9384', X((a + c) / 2), G + 0.2, Z(-5.5));
    b.box(c - a, 2.6, 1.2, PLASTER, X((a + c) / 2), G + 1.8, Z(-5.5));
    b.box(c - a + 0.08, 0.1, 1.3, '#c9a46a', X((a + c) / 2), G + 3.1, Z(-5.5));
  }
  // shelves with bottles behind the counter
  const BOTTLES = ['#2f6b3a', '#6b3a1f', '#c9d6d0', '#4a2e5c', '#b8862f', '#7a1f1f'];
  const body = new THREE.CylinderGeometry(0.055, 0.06, 0.24, 7);
  const neck = new THREE.CylinderGeometry(0.02, 0.03, 0.12, 6);
  [1.45, 2.05].forEach((sy, k) => {
    b.box(6.2, 0.05, 0.32, '#6b4426', X(-14), G + sy, Z(zf + 0.16));
    for (const lx of [-16.9, -11.1]) b.box(0.05, 0.2, 0.28, '#6b4426', X(lx), G + sy - 0.12, Z(zf + 0.14));
    for (let lx = -16.85, i = 0; lx < -11.1; lx += 0.27 + rand01(k * 50 + i) * 0.2, i++) {
      if (rand01(k * 70 + i) < 0.18) continue;
      const col = BOTTLES[Math.floor(rand01(k * 90 + i) * BOTTLES.length)];
      const z = Z(zf + 0.15 + (rand01(k * 30 + i) - 0.5) * 0.12);
      b.add(body, col, X(lx), G + sy + 0.145, z);
      b.add(neck, col, X(lx), G + sy + 0.32, z);
    }
  });
  // lifebuoy on the wall
  b.add(new THREE.TorusGeometry(0.32, 0.09, 6, 16), '#c8352c', X(-18.25), G + 1.9, Z(zf + 0.07));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    b.box(0.2, 0.2, 0.21, '#f4efe4', X(-18.25 + Math.cos(a) * 0.32), G + 1.9 + Math.sin(a) * 0.32, Z(zf + 0.07), 0, 0, a);
  }
  // pegs for the sabre above the dartboard
  const db = HAFEN_SPOTS.dartboard;
  for (const s of [-1, 1]) b.box(0.05, 0.05, 0.16, '#3b2a1a', db.x + s * 0.35, G + DART_Y + 0.88, db.z + 0.06);
  // counter, and Penny's step behind it
  b.box(6.4, 1.03, 0.58, DARK_WOOD, X(-14), G + 0.515, Z(-4.45));
  const ps = HAFEN_SPOTS.penny;
  b.box(1.2, PENNY_STEP, 0.8, DARK_WOOD, ps.x, G + PENNY_STEP / 2, ps.z);
  b.box(6.6, 0.07, 0.78, WOOD, X(-14), G + 1.065, Z(-4.45));
  for (let lx = -17.0; lx <= -11.0; lx += 0.75) b.box(0.08, 0.95, 0.04, '#4a2e1a', X(lx), G + 0.5, Z(-4.15));
  const mug = new THREE.CylinderGeometry(0.07, 0.065, 0.16, 8);
  for (const lx of [-16.3, -15.9, -12.1, -11.5]) b.add(mug, '#b98149', X(lx), G + 1.18, Z(-4.4 + rand01(lx * 3) * 0.2));
  // striped awning on a beam and two posts
  const az0 = zf;
  const az1 = -4.0;
  const ay0 = G + 3.35;
  const ay1 = G + 3.05;
  const tilt = Math.atan2(ay0 - ay1, az1 - az0);
  const depth = Math.hypot(az1 - az0, ay0 - ay1);
  const stripes = 20;
  const ax0 = -19.45;
  const ax1 = -7.55;
  const sw = (ax1 - ax0) / stripes;
  const scallop = new THREE.CircleGeometry(sw / 2, 8, Math.PI, Math.PI);
  for (let i = 0; i < stripes; i++) {
    const col = i % 2 ? '#f1e6cf' : '#b8322a';
    const lx = ax0 + (i + 0.5) * sw;
    b.box(sw + 0.002, 0.03, depth, col, X(lx), (ay0 + ay1) / 2, Z((az0 + az1) / 2), 0, tilt);
    b.add(scallop, col, X(lx), ay1 - 0.06, Z(az1 + 0.02), { sy: 0.45 });
  }
  b.box(ax1 - ax0, 0.12, 0.03, '#b8322a', X((ax0 + ax1) / 2), ay1 - 0.03, Z(az1 + 0.01));
  b.box(ax1 - ax0 + 0.1, 0.12, 0.12, '#6b4426', X((ax0 + ax1) / 2), ay1 - 0.1, Z(az1 - 0.08));
  for (const lx of [-19.25, -7.75]) b.box(0.14, ay1 - G, 0.14, '#6b4426', X(lx), (G + ay1) / 2, Z(az1 - 0.08));
  // terrace tables with stools
  const obstacles: { x: number; z: number; r: number }[] = [];
  const top = new THREE.CylinderGeometry(0.6, 0.6, 0.07, 12);
  const leg = new THREE.CylinderGeometry(0.06, 0.08, 0.8, 6);
  const stool = new THREE.CylinderGeometry(0.2, 0.17, 0.08, 8);
  const stoolLeg = new THREE.CylinderGeometry(0.05, 0.06, 0.48, 6);
  for (const [lx, lz] of [[-17.6, -1.3], [-16.4, 2.2], [-12.0, 2.5]]) {
    b.add(top, WOOD, X(lx), G + 0.84, Z(lz));
    b.add(leg, DARK_WOOD, X(lx), G + 0.4, Z(lz));
    b.box(0.5, 0.05, 0.5, DARK_WOOD, X(lx), G + 0.03, Z(lz));
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + lx;
      const sx = lx + Math.cos(a) * 0.95;
      const sz = lz + Math.sin(a) * 0.95;
      b.add(stool, WOOD, X(sx), G + 0.52, Z(sz));
      b.add(stoolLeg, DARK_WOOD, X(sx), G + 0.24, Z(sz));
    }
    b.add(mug, '#b98149', X(lx + 0.2), G + 0.95, Z(lz - 0.1));
    obstacles.push({ x: X(lx), z: Z(lz), r: 1.25 });
  }
  const mesh = b.build();
  mesh.name = 'pub-batch';
  group.add(mesh);

  // name board on the roof
  const boardMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  // redrawn on a language change, so the fading must not work on a copy
  boardMat.userData.fadeInPlace = true;
  const bw = 5.6;
  const bh = 1.2;
  const by = G + 4.45;
  const bz = Z(zf + 0.18);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.2, bh + 0.2, 0.1), mat('#3d2714', { flatShading: true }));
  sign.position.set(X(-13.5), by, bz - 0.06);
  group.add(sign);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), boardMat);
  face.position.set(X(-13.5), by, bz);
  group.add(face);
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.75, 0.14), mat('#3d2714'));
    post.position.set(X(-13.5 + s * 2.3), G + 3.6, bz - 0.12);
    group.add(post);
  }
  const drawName = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1120;
    canvas.height = 240;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#4a2e17';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#d9a93a';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
    ctx.font = '132px "Pirata One", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f1cf6b';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#241608';
    ctx.strokeText(tr(name), canvas.width / 2, canvas.height / 2 + 6);
    ctx.fillText(tr(name), canvas.width / 2, canvas.height / 2 + 6);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    boardMat.map?.dispose();
    boardMat.map = tex;
    boardMat.needsUpdate = true;
  };
  drawName();
  onLangChange(drawName);
  void document.fonts?.ready.then(drawName);

  // lanterns under the awning
  for (const lx of [-17.6, -10.6]) {
    const l = new THREE.Group();
    l.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.2), mat('#f7d27a', { emissive: '#f0a830', emissiveIntensity: 0.9 })));
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.14, 4), mat('#2f2f33'));
    cap.position.y = 0.21;
    cap.rotation.y = Math.PI / 4;
    l.add(cap);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 4), mat('#2f2f33'));
    wire.position.y = 0.42;
    l.add(wire);
    l.position.set(X(lx), ay1 - 0.75, Z(az1 - 0.08));
    group.add(l);
  }

  const dartboard = makeDartboard(0.55);
  dartboard.group.position.set(db.x, G + DART_Y, db.z);
  group.add(dartboard.group);
  // hung flat against the wall on two pegs, the blade pointing east and its edge down
  const sabre = makeSabre();
  sabre.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)));
  sabre.position.set(db.x - 0.55, G + DART_Y + 0.96, db.z + 0.08);
  group.add(sabre);

  return { group, dartboard, sabre, signTop: new THREE.Vector3(X(-13.5), by + bh / 2 + 0.12, bz - 0.05), obstacles };
}

/** Squat iron bollard. */
export function makeBollard(): THREE.Group {
  const g = new THREE.Group();
  const iron = mat('#2f2f33', { metalness: 0.4, roughness: 0.55 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 10), iron);
  body.position.y = 0.25;
  g.add(body);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.23, 0.1, 10), iron);
  cap.position.y = 0.53;
  g.add(cap);
  g.userData.perches = [[0, 0.58, 0]];
  return g;
}

/** Street lamp with a warm lantern. */
export function makeLamp(): THREE.Group {
  const g = new THREE.Group();
  const iron = mat('#2f2f33', { metalness: 0.3, roughness: 0.6 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 2.9, 8), iron);
  post.position.y = 1.45;
  g.add(post);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.25, 8), iron);
  foot.position.y = 0.12;
  g.add(foot);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.42, 6), mat('#f7d27a', { emissive: '#f0a830', emissiveIntensity: 0.9 }));
  glass.position.y = 3.1;
  g.add(glass);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.26, 6), iron);
  cap.position.y = 3.44;
  g.add(cap);
  g.userData.perches = [[0, 3.57, 0]];
  return g;
}

/** The town well with a little roof and a bucket. */
export function makeWell(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat('#a59b8a', { flatShading: true });
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.9, 0.8, 14, 1, true), stone);
  outer.position.y = 0.4;
  g.add(outer);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.8, 14, 1, true), mat('#6f675a', { side: THREE.BackSide }));
  inner.position.y = 0.4;
  g.add(inner);
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.64, 0.9, 14), mat('#b9ae98', { flatShading: true }));
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.8;
  g.add(rim);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.66, 14), mat('#24414a', { roughness: 0.2 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.3;
  g.add(water);
  const wood = mat('#6b4426', { flatShading: true });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.9, 0.12), wood);
    p.position.set(s * 0.78, 1.15, 0);
    g.add(p);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), wood);
  axle.rotation.z = Math.PI / 2;
  axle.position.y = 1.65;
  g.add(axle);
  const roofMat = mat('#8e3b2a', { flatShading: true });
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 0.85), roofMat);
    r.position.set(0, 2.22, s * 0.3);
    r.rotation.x = s * 0.62;
    g.add(r);
  }
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 4), mat('#d8c08a'));
  rope.position.set(0.2, 1.3, 0);
  g.add(rope);
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.2, 8), mat('#7a5230'));
  bucket.position.set(0.2, 0.92, 0);
  g.add(bucket);
  return g;
}
