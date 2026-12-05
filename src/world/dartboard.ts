import * as THREE from 'three';
import { BOARD, sectorAngle } from '../math/darts';
import { fmt } from '../math/integers';
import { mat } from '../characters/parts';

/** Radii as fractions of the board's radius: the bull's-eye, the coloured fields, the ring with the numbers. */
export const RING = { bull: 0.13, fields: 0.76 };
/** The outer edge of the number ring as a fraction of the face (a thin dark rim is left around it). */
export const RIM = 0.985;

/** Colours shared by the 3D board and the SVG board of the darts puzzle; the fields alternate per sector. */
export const BOARD_COLORS = {
  pos: ['#2f5aa8', '#d3e0f4'],
  neg: ['#b0362c', '#f4d6cd'],
  bull: '#e0b04a',
  ring: '#1c1713',
  numPos: '#a9c6ff',
  numNeg: '#ffaa9c',
  wire: 'rgba(205,205,200,0.9)',
};

export type Thrower = 'poly' | 'minusbart';
/** Colour of the flights: everybody knows whose dart it is. */
export const DART_COLORS: Record<Thrower, string> = { poly: '#3f8a4f', minusbart: '#a3262a' };

/** Where a dart sticks: angle clockwise from the top, distance from the centre as a fraction of the face radius. */
export interface Hit {
  field: number;
  who: Thrower;
  a: number;
  r: number;
}

/**
 * Draws Penny's dartboard into a square canvas: plus fields in blue on the right, minus fields in red on the left
 * (each opposite its opposite number), the bull's-eye 0 in gold. `mark` highlights fields (sector index → colour).
 */
export function drawDartboard(ctx: CanvasRenderingContext2D, size: number, mark: Map<number, string> = new Map()): void {
  const c = size / 2;
  const C = BOARD_COLORS;
  const R = c * RIM;
  const n = BOARD.length;
  const half = Math.PI / n;
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fillStyle = C.ring;
  ctx.fill();
  const rf = R * RING.fields;
  for (let i = 0; i < n; i++) {
    const v = BOARD[i];
    const a = sectorAngle(i) - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.arc(c, c, rf, a - half, a + half);
    ctx.closePath();
    ctx.fillStyle = mark.get(i) ?? (v > 0 ? C.pos : C.neg)[i % 2];
    ctx.fill();
  }
  // wires
  ctx.strokeStyle = C.wire;
  ctx.lineWidth = size / 340;
  for (let i = 0; i < n; i++) {
    const a = sectorAngle(i) - Math.PI / 2 - half;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * R * RING.bull, c + Math.sin(a) * R * RING.bull);
    ctx.lineTo(c + Math.cos(a) * rf, c + Math.sin(a) * rf);
    ctx.stroke();
  }
  for (const r of [rf, R * 0.47]) {
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(c, c, R * RING.bull, 0, Math.PI * 2);
  ctx.fillStyle = mark.get(-1) ?? C.bull;
  ctx.fill();
  ctx.stroke();
  ctx.font = `900 ${Math.round(size * 0.07)}px Nunito, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1b1b1b';
  ctx.fillText('0', c, c + size * 0.004);
  // the numbers in the outer ring, upright
  ctx.font = `900 ${Math.round(size * 0.075)}px Nunito, sans-serif`;
  const rn = (R + rf) / 2;
  for (let i = 0; i < n; i++) {
    const v = BOARD[i];
    const a = sectorAngle(i) - Math.PI / 2;
    ctx.fillStyle = v > 0 ? C.numPos : C.numNeg;
    ctx.fillText(fmt(v), c + Math.cos(a) * rn, c + Math.sin(a) * rn + size * 0.004);
  }
}

export interface Dartboard {
  group: THREE.Group;
  radius: number;
  /** Point on the board's face (board space, z = 0 is the face) for a sector index (−1 = bull) and a radius fraction. */
  point(sector: number, r?: number, out?: THREE.Vector3): THREE.Vector3;
  /** Point on the face where a dart of the darts puzzle sticks (board space). */
  hitPoint(h: Hit, out?: THREE.Vector3): THREE.Vector3;
  /** Redraws the face, e.g. with fields highlighted. */
  redraw(mark?: Map<number, string>): void;
}

/** The dartboard as a 3D object facing +z, centre at the origin. */
export function makeDartboard(radius = 0.55): Dartboard {
  const group = new THREE.Group();
  group.name = 'dartboard';
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const redraw = (mark?: Map<number, string>) => {
    drawDartboard(ctx, canvas.width, mark);
    tex.needsUpdate = true;
  };
  redraw();
  // the numbers use Nunito, which may still be loading
  void document.fonts?.ready.then(() => redraw());
  const back = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.06, radius * 1.08, 0.08, 40), mat('#5a3a22'));
  back.rotation.x = Math.PI / 2;
  back.position.z = -0.04;
  group.add(back);
  const face = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  face.position.z = 0.002;
  group.add(face);
  const point = (sector: number, r = 0.45, out = new THREE.Vector3()) => {
    if (sector < 0) return out.set(0, 0, 0);
    const a = sectorAngle(sector);
    const k = r * RING.fields * radius;
    return out.set(Math.sin(a) * k, Math.cos(a) * k, 0);
  };
  const hitPoint = (h: Hit, out = new THREE.Vector3()) => out.set(Math.sin(h.a) * h.r * radius, Math.cos(h.a) * h.r * radius, 0);
  return { group, radius, point, hitPoint, redraw };
}

/**
 * A dart pointing along +z with its tip at the origin (turn it with lookAt towards the target).
 * Steel tip, brass barrel, flights in the thrower's colour.
 */
export function makeDart(color = '#2f5aa8', scale = 1.25): THREE.Group {
  const g = new THREE.Group();
  g.name = 'dart';
  const part = (geo: THREE.BufferGeometry, m: THREE.Material, z: number) => {
    geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.z = z;
    g.add(mesh);
  };
  part(new THREE.ConeGeometry(0.006, 0.05, 6), mat('#d9dde2', { metalness: 0.6, roughness: 0.3 }), -0.025);
  part(new THREE.CylinderGeometry(0.014, 0.011, 0.075, 8), mat('#c99a3c', { metalness: 0.5, roughness: 0.35 }), -0.0875);
  part(new THREE.CylinderGeometry(0.005, 0.005, 0.07, 5), mat('#2b2b2b'), -0.16);
  // two crossed kite-shaped flights
  const kite = new THREE.BufferGeometry();
  const v: number[] = [];
  for (const [ax, ay] of [
    [1, 0],
    [0, 1],
  ]) {
    for (const s of [-1, 1]) {
      const p = (r: number, z: number) => [ax * r * s, ay * r * s, z];
      v.push(...p(0, -0.15), ...p(0.045, -0.19), ...p(0.03, -0.235), ...p(0, -0.15), ...p(0.03, -0.235), ...p(0, -0.225));
    }
  }
  kite.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  kite.computeVertexNormals();
  g.add(new THREE.Mesh(kite, mat(color, { side: THREE.DoubleSide })));
  g.scale.setScalar(scale);
  return g;
}
