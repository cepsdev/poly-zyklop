import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import type { Game } from '../engine/game';
import type { Shot as CamShot } from '../engine/camera';
import { cloneModel, model } from '../engine/assets';
import { textSprite } from '../engine/textures';
import { clamp, ease, lerp, tasks, tween, wait } from '../engine/tween';
import { mat } from '../characters/parts';
import { audio } from '../audio';
import { fmt } from '../math/integers';
import { WATER, distAt, fly, heightAt, type CannonTarget, type CannonTask, type Flight, type Shot } from '../math/cannon';
import type { CannonScene } from '../puzzles/cannonPuzzle';
import { GOLD, signCol } from '../puzzles/cannonScene';
import { Fx } from '../world/fx';
import { noise2 } from '../world/noise';
import { waveHeight } from '../world/ocean';
import { RIFF_SPOTS } from '../world/riffLayout';
import { SHIP_FLOAT, type RiffWorld } from '../world/riff';

/** The bow cannon (nearer the camera) does the shooting. */
const GUN = 1;
/** Seconds of flight per tick (a little slower than in the panel, the arcs are bigger). */
const PER_TICK = 0.42;
const BALL_R = 0.2;
const FLOOR = -1.1;
/** Discs and the keg's skull turn this far from north towards the east (camera and ship both see them). */
const FACE_YAW = THREE.MathUtils.degToRad(25);
const UP = new THREE.Vector3(0, 1, 0);
const ROCK_COLORS = ['#6d797e', '#4c585d', '#9aa3a6', '#9d9586'];

function canvasTex(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  draw(cv.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const once = <T>(make: () => T): (() => T) => {
  let v: T | undefined;
  return () => (v ??= make());
};

/** Red and white rings of the shooting target. */
const discTex = once(() =>
  canvasTex(256, (c, s) => {
    [1, 0.75, 0.5, 0.25].forEach((k, i) => {
      c.beginPath();
      c.arc(s / 2, s / 2, (s / 2) * k - (i ? 0 : 2), 0, Math.PI * 2);
      c.fillStyle = i % 2 ? '#fff6e0' : '#d8352a';
      c.fill();
    });
  }),
);

/** Minusbart's skull, filling a 128 px square around (x, y) at k = 1. */
function drawSkull(c: CanvasRenderingContext2D, x: number, y: number, k: number): void {
  c.save();
  c.translate(x - 64 * k, y - 64 * k);
  c.scale(k, k);
  c.fillStyle = '#f3ead2';
  c.beginPath();
  c.arc(64, 56, 46, 0, Math.PI * 2);
  c.fill();
  c.fillRect(38, 80, 52, 30);
  c.fillStyle = '#1b1b1f';
  for (const ex of [44, 84]) {
    c.beginPath();
    c.arc(ex, 56, 14, 0, Math.PI * 2);
    c.fill();
  }
  c.beginPath();
  c.moveTo(64, 72);
  c.lineTo(57, 86);
  c.lineTo(71, 86);
  c.fill();
  c.fillRect(46, 96, 36, 4);
  for (const tx of [54, 64, 74]) c.fillRect(tx - 1.5, 92, 3, 18);
  c.restore();
}

/** Minusbart's skull for his powder kegs. */
const skullTex = once(() => canvasTex(128, (c) => drawSkull(c, 64, 64, 1)));

/** Minusbart's target out at sea: skull and crossbones on black, in a red ring. */
const skullDiscTex = once(() =>
  canvasTex(256, (c, s) => {
    const m = s / 2;
    c.fillStyle = '#1b1b1f';
    c.beginPath();
    c.arc(m, m, m - 2, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#d8352a';
    c.lineWidth = 16;
    c.beginPath();
    c.arc(m, m, m * 0.82, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = c.fillStyle = '#f3ead2';
    c.lineWidth = 13;
    for (const [x1, y1, x2, y2] of [
      [70, 132, 186, 196],
      [186, 132, 70, 196],
    ]) {
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
      const len = Math.hypot(x2 - x1, y2 - y1);
      const nx = (-(y2 - y1) / len) * 8;
      const ny = ((x2 - x1) / len) * 8;
      for (const [x, y] of [
        [x1, y1],
        [x2, y2],
      ])
        for (const sd of [-1, 1]) {
          c.beginPath();
          c.arc(x + nx * sd, y + ny * sd, 9, 0, Math.PI * 2);
          c.fill();
        }
    }
    drawSkull(c, m, m - 14, 0.95);
  }),
);

/** The cracked weak spot of the gate rock with a gold dashed ring. */
const weakTex = once(() =>
  canvasTex(256, (c, s) => {
    const m = s / 2;
    const g = c.createRadialGradient(m, m, 0, m, m, m * 0.74);
    g.addColorStop(0, 'rgba(40,32,26,0.85)');
    g.addColorStop(0.6, 'rgba(48,40,33,0.5)');
    g.addColorStop(1, 'rgba(48,40,33,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, s, s);
    c.strokeStyle = '#1d1a17';
    c.lineWidth = 5;
    c.lineCap = 'round';
    for (const pts of [
      [28, -42, 46, -56],
      [44, 16, 62, 44],
      [6, 50],
      [-4, -54],
      [56, -10],
      [-40, 22, -60, 18],
      [-36, -30],
    ]) {
      c.beginPath();
      c.moveTo(m, m);
      for (let i = 0; i < pts.length; i += 2) c.lineTo(m + pts[i], m + pts[i + 1]);
      c.stroke();
    }
    c.strokeStyle = GOLD;
    c.lineWidth = 9;
    c.setLineDash([26, 18]);
    c.beginPath();
    c.arc(m, m, m * 0.86, 0, Math.PI * 2);
    c.stroke();
  }),
);

/** Tick dots in the sign colours, white rimmed. */
const dotMats = new Map<string, THREE.SpriteMaterial>();
function dotMat(color: string): THREE.SpriteMaterial {
  let m = dotMats.get(color);
  if (!m) {
    const map = canvasTex(64, (c) => {
      c.beginPath();
      c.arc(32, 32, 24, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();
      c.lineWidth = 7;
      c.strokeStyle = '#fff';
      c.stroke();
    });
    m = new THREE.SpriteMaterial({ map, depthTest: false, depthWrite: false, toneMapped: false });
    dotMats.set(color, m);
  }
  return m;
}

/** A narrow sea stack from its base up to a flat top at `height`. */
function seaStack(height: number, seed: number): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(0.3, 0.85, height, 9, 6);
  geo.translate(0, height / 2, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = 1 + 0.2 * noise2(x * 1.9 + z * 1.3 + seed, y * 0.8 - seed);
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat('#8d877b', { flatShading: true, roughness: 1 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Kenney's cannon ball, centred and BALL_R in size. */
function makeBall(): THREE.Group {
  const g = new THREE.Group();
  const m = cloneModel(model('cannon-ball'), { x: 0, z: 0 });
  const box = new THREE.Box3().setFromObject(m);
  const size = box.getSize(new THREE.Vector3());
  const s = (2 * BALL_R) / Math.max(size.x, size.y, size.z);
  m.scale.setScalar(s);
  m.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-s);
  m.traverse((o) => (o.castShadow = (o as THREE.Mesh).isMesh));
  g.add(m);
  g.visible = false;
  return g;
}

/** The ball flies on into the target until it is closest to its centre (like in the panel). */
function closest(s: Shot, c: CannonTarget, t0: number): number {
  const d = (t: number) => (distAt(s, t) - c.x) ** 2 + (heightAt(s.rise, t) - c.h) ** 2;
  let t = t0;
  while (d(t + 0.01) < d(t)) t += 0.01;
  return Math.abs(t - Math.round(t)) < 0.03 ? Math.round(t) : t;
}

/**
 * Egon's cannon range in the lagoon: the targets of the cannon puzzle in 3D and the successful shot,
 * fired from the bow cannon of the raised ship. One field of the puzzle is FIELD world units,
 * with the water (height −6) on the sea surface; the shots fly west.
 * Everything is laid out in the range's own frame, the lagoon's: ship bow north, shots along −x. Out at sea the
 * frame turns about the ship with its heading, so the shots fly abeam to port.
 */
export class CannonRange implements CannonScene {
  /** Things standing on the ship (Poly, Egon) that sail along when it moves up to the rock. */
  readonly riders: THREE.Object3D[] = [];
  private readonly root = new THREE.Group();
  private readonly targets = new THREE.Group();
  private readonly marks = new THREE.Group();
  private readonly fx: Fx;
  private readonly ball: THREE.Group;
  /** Trunnion of the gun relative to the ship's position (upright ship). */
  private readonly off = new THREE.Vector3();
  private readonly rest: THREE.Vector3;
  /** Where the ship lies for the practice: its mooring – or wherever it stopped out at sea. */
  private home = RIFF_SPOTS.ship.x;
  private shipX = this.home;
  /** Out at sea the discs are Minusbart's skull targets. */
  private skull = false;
  /** How far the range's frame is turned about the ship (0 in the lagoon). */
  private yaw = 0;
  /** Puzzle origin (the trunnion of the floating ship, without the bobbing) and world units per field. */
  private readonly o = new THREE.Vector3();
  private field = 0.58;
  private goal: THREE.Object3D | null = null;
  private decal: THREE.Mesh | null = null;
  private trash: { dispose(): void }[] = [];
  private stopBob: (() => void) | null = null;
  private stopGlide: (() => void) | null = null;
  private gliding: Promise<void> = Promise.resolve();
  private elevation = 0;
  private aimId = 0;
  private shot: (() => CamShot) | null = null;
  private shakeId = 0;
  private labelH = 0.7;
  private readonly right = new THREE.Vector3(-1, 0, 0);

  constructor(private game: Game) {
    this.root.name = 'cannon-range';
    this.root.add(this.targets, this.marks);
    game.scene.add(this.root);
    this.fx = new Fx(this.root);
    this.ball = makeBall();
    this.root.add(this.ball);
    this.rest = this.riff.barrels[GUN].position.clone();
    this.measure();
  }

  private get riff(): RiffWorld {
    return this.game.world.riff;
  }

  /** Where the trunnion sits relative to the ship, measured with the ship upright and afloat. */
  private measure(): void {
    const ship = this.riff.ship;
    const rot = ship.rotation.clone();
    const y = ship.position.y;
    ship.rotation.set(0, Math.PI, 0);
    ship.position.y = SHIP_FLOAT;
    this.off.copy(this.riff.cannonPoints(GUN).pivot).sub(ship.getWorldPosition(new THREE.Vector3()));
    ship.rotation.copy(rot);
    ship.position.y = y;
    ship.updateMatrixWorld(true);
    this.updateOrigin();
  }

  private updateOrigin(): void {
    const ship = this.riff.ship.position;
    this.o.set(this.shipX + this.off.x, SHIP_FLOAT + this.off.y, ship.z + this.off.z);
    this.field = this.o.y / -WATER;
  }

  /** World position of the puzzle point (x, h). */
  private w(x: number, h: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.o.x - x * this.field, this.o.y + h * this.field, this.o.z);
  }

  private at(s: Shot, t: number, out = new THREE.Vector3()): THREE.Vector3 {
    return this.w(distAt(s, t), heightAt(s.rise, t), out);
  }

  private track<T extends { dispose(): void }>(d: T): T {
    this.trash.push(d);
    return d;
  }

  // ---------- targets ----------

  show(task: CannonTask): void {
    this.reset();
    void this.aimTo(0, 0.6);
    // the practice is fired from home, the rock from where the shot's distance ends at its face
    this.moveShip(task.kind === 'rock' ? this.rockShipX(task.target.h, task.target.x) : this.home);
    if (task.kind === 'table') return;
    const t = task.target;
    task.obstacles.forEach((o, i) => {
      if (o.x !== t.x) this.addStack(o.x, o.top, 3.7 + i * 5.3);
    });
    if (task.kind === 'below') this.addKeg(t);
    else if (task.kind === 'rock') this.addWeakSpot(t);
    else this.addDisc(t);
  }

  private addPost(x: number, top: number): void {
    const y = this.w(0, top).y;
    const post = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.11, y - FLOOR, 0.11)), mat('#7a4f27', { roughness: 1 }));
    post.position.copy(this.w(x, 0)).setY((y + FLOOR) / 2);
    post.castShadow = true;
    this.targets.add(post);
  }

  /** Red and white disc on a post (pillar targets of the practice) – out at sea Minusbart's skull target. */
  private addDisc(t: CannonTarget): void {
    this.addPost(t.x, t.h - t.r);
    const R = t.r * this.field;
    const disc = new THREE.Group();
    const rim = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(R + 0.035, R + 0.035, 0.07, 32).rotateX(Math.PI / 2)),
      mat(this.skull ? '#2a2420' : '#5e3b1c', { roughness: 1 }),
    );
    rim.castShadow = true;
    disc.add(rim);
    const faceGeo = this.track(new THREE.CircleGeometry(R, 32));
    const faceMat = this.track(new THREE.MeshStandardMaterial({ map: this.skull ? skullDiscTex() : discTex(), roughness: 0.8 }));
    for (const side of [1, -1]) {
      const f = new THREE.Mesh(faceGeo, faceMat);
      f.position.z = 0.037 * side;
      if (side < 0) f.rotation.y = Math.PI;
      disc.add(f);
    }
    this.w(t.x, t.h, disc.position);
    disc.rotation.y = Math.PI - FACE_YAW;
    this.targets.add(disc);
    this.goal = disc;
  }

  /** One of Minusbart's powder kegs on a little raft, bobbing on the waves. */
  private addKeg(t: CannonTarget): void {
    const c = this.w(t.x, t.h);
    const g = new THREE.Group();
    g.position.set(c.x, 0, c.z);
    const KEG_H = 1.229 * 0.85;
    cloneModel(model('barrel'), { x: 0, z: 0, y: c.y - KEG_H / 2, scale: 0.85, parent: g }).traverse((o) => (o.castShadow = (o as THREE.Mesh).isMesh));
    const plank = this.track(new THREE.BoxGeometry(1.5, 0.1, 0.4));
    for (const z of [-0.45, 0, 0.45]) {
      const p = new THREE.Mesh(plank, mat('#8b5a2b', { roughness: 1 }));
      p.position.set(0, c.y - KEG_H / 2 - 0.05, z);
      g.add(p);
    }
    const skull = new THREE.Mesh(this.track(new THREE.CircleGeometry(0.2, 24)), this.track(new THREE.MeshStandardMaterial({ map: skullTex(), transparent: true, roughness: 0.9 })));
    const dir = new THREE.Vector3(Math.sin(FACE_YAW), 0, -Math.cos(FACE_YAW));
    skull.position.copy(dir).multiplyScalar(0.585).setY(c.y);
    skull.rotation.y = Math.PI - FACE_YAW;
    g.add(skull);
    this.targets.add(g);
    this.goal = g;
    const { x, z } = this.root.localToWorld(g.position.clone());
    this.stopBob = tasks.add(() => {
      const tt = this.game.time;
      g.position.y = waveHeight(x, z, tt) * 0.7;
      g.rotation.z = Math.sin(tt * 1.3) * 0.05;
      g.rotation.x = Math.sin(tt * 1.1 + 2) * 0.04;
    });
  }

  /** A sea stack in the way; the ball has to fly over its top. */
  private addStack(x: number, top: number, seed: number): void {
    const yTop = this.w(0, top).y;
    const s = seaStack(yTop - FLOOR + 0.3, seed);
    this.track(s.geometry);
    this.w(x, 0, s.position).setY(FLOOR - 0.3);
    s.rotation.y = seed;
    this.targets.add(s);
  }

  /** Surface point of the gate rock's east face at height y on the line of fire. */
  private rockFace(y: number): THREE.Intersection | null {
    const rock = this.riff.gateRock;
    rock.updateMatrixWorld(true);
    const rc = new THREE.Raycaster(new THREE.Vector3(this.home, y, this.o.z), new THREE.Vector3(-1, 0, 0));
    return rc.intersectObject(rock, true)[0] ?? null;
  }

  /** Ship position from which the gate rock's face is x fields away (at the weak spot's height). */
  private rockShipX(h: number, x: number): number {
    this.updateOrigin();
    const hit = this.rockFace(this.w(0, h).y);
    return (hit ? hit.point.x : 116.4) + x * this.field - this.off.x;
  }

  /** The cracked weak spot with its gold ring, projected onto the rock face. */
  private addWeakSpot(t: CannonTarget): void {
    const hit = this.rockFace(this.w(0, t.h).y);
    if (!hit) return;
    const size = (t.r + 0.35) * 2 * this.field;
    const geo = this.track(new DecalGeometry(hit.object as THREE.Mesh, hit.point, new THREE.Euler(0, Math.PI / 2, 0), new THREE.Vector3(size, size, 1.6)));
    const m = this.track(new THREE.MeshBasicMaterial({ map: weakTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, toneMapped: false }));
    this.decal = new THREE.Mesh(geo, m);
    this.decal.renderOrder = 2;
    this.targets.add(this.decal);
  }

  /** Glides the ship along x (to the rock and back); riders move along. */
  moveShip(x: number): void {
    this.stopGlide?.();
    const ship = this.riff.ship;
    const from = ship.position.x;
    this.shipX = x;
    this.updateOrigin();
    if (Math.abs(x - from) < 0.01) return;
    const dur = clamp(Math.abs(x - from) * 0.55, 1.5, 5);
    let t = 0;
    this.gliding = new Promise((done) => {
      const stop = tasks.add((dt) => {
        t += dt;
        const k = Math.min(1, t / dur);
        const nx = lerp(from, x, ease.inOut(k));
        for (const r of this.riders) r.position.x += nx - ship.position.x;
        ship.position.x = nx;
        if (k < 1) return false;
        this.stopGlide = null;
        done();
        return true;
      });
      this.stopGlide = () => {
        stop();
        this.stopGlide = null;
        done();
      };
    });
  }

  /** Back to the mooring. */
  dock(): void {
    this.moveShip(this.home);
  }

  /** Out at sea (the voyage): the targets are set up abeam to port, from where the ship lies and as it heads. */
  atSea(): void {
    this.stopGlide?.();
    const ship = this.riff.ship;
    this.home = this.shipX = ship.position.x;
    this.skull = true;
    this.updateOrigin();
    this.turn(ship.rotation.y - Math.PI, ship.position.x, ship.position.z);
  }

  /** Back in the lagoon: the practice is fired from the mooring. */
  inLagoon(): void {
    this.home = RIFF_SPOTS.ship.x;
    this.skull = false;
    this.turn(0, 0, 0);
  }

  /** Turns the range's frame by yaw about the vertical through (x, z): world = P + R·(local − P). */
  private turn(yaw: number, x: number, z: number): void {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    this.yaw = yaw;
    this.root.rotation.set(0, yaw, 0);
    this.root.position.set(x - (c * x + s * z), 0, z - (c * z - s * x));
    this.root.updateMatrixWorld(true);
  }

  private aimTo(e: number, dur: number): Promise<void> {
    const id = ++this.aimId;
    const from = this.elevation;
    return tween(
      dur,
      (k) => {
        if (id !== this.aimId) return;
        this.elevation = lerp(from, e, k);
        this.riff.aimCannon(GUN, this.elevation);
      },
      ease.inOut,
    );
  }

  // ---------- the shot ----------

  async fire(task: CannonTask, s: Shot): Promise<void> {
    await this.gliding;
    this.updateOrigin();
    this.clearMarks();
    const f: Flight = task.kind === 'table' ? fly(s, null, []) : fly(s, task.target, task.obstacles);
    let tEnd = f.tEnd;
    if (task.kind !== 'table' && f.result === 'hit') tEnd = closest(s, task.target, f.tEnd);
    else if (task.kind !== 'table' && f.result === 'blocked') {
      const o = task.obstacles[f.obstacle];
      tEnd = Math.max(0.05, (o.x - (o.x !== task.target.x ? 0.5 : 0) - BALL_R / this.field) / s.powder);
    }
    this.shot = this.frame(s, tEnd, task);
    const view = this.shot();
    this.labelH = view.pos.distanceTo(view.look) * 0.04;
    this.game.cam.setShot(this.shot, false, 2.4);
    await wait(0.6);
    const e = Math.atan2(s.rise + 1, s.powder);
    await this.aimTo(e, 0.9);
    await wait(0.35);
    const { pivot, muzzle } = this.riff.cannonPoints(GUN);
    this.root.worldToLocal(pivot);
    this.root.worldToLocal(muzzle);
    const dir = muzzle.clone().sub(pivot).normalize();
    audio.boom();
    this.fx.flash(muzzle, 0.9, '#fff1b8', 0.18);
    this.fx.smoke(muzzle, { n: 10, vel: dir.multiplyScalar(2.6), burst: 0.7, size: 0.75, spread: 0.12, rise: 0.35, life: 2, opacity: 0.85 });
    void this.recoil(e);
    this.shake(0.06, 0.25);
    const end = await this.flight(s, tEnd);
    await this.impact(task, f, end);
  }

  /** Camera from the north-west of the range's frame (north-east at the rock, to see its face), fitting the gun, the arc and the targets. */
  private frame(s: Shot, tEnd: number, task: CannonTask): () => CamShot {
    const F = this.field;
    let xMin = this.o.x;
    let yMax = this.o.y + 1.2;
    const p = new THREE.Vector3();
    for (let i = 0; i <= 48; i++) {
      this.at(s, (tEnd * i) / 48, p);
      xMin = Math.min(xMin, p.x);
      yMax = Math.max(yMax, p.y);
    }
    if (task.kind !== 'table') {
      const t = task.target;
      this.w(t.x + t.r, t.h + t.r, p);
      xMin = Math.min(xMin, p.x - (task.kind === 'rock' ? 2.5 : 0));
      yMax = Math.max(yMax, p.y + (task.kind === 'rock' ? 1.5 : 0));
      for (const o of task.obstacles) yMax = Math.max(yMax, Math.min(this.w(0, o.top).y, this.o.y + 12 * F));
    }
    xMin -= 0.9;
    yMax += 0.9;
    const xMax = this.o.x + 2.4;
    const yMin = -0.6;
    const yaw = THREE.MathUtils.degToRad(task.kind === 'rock' ? 36 : -25);
    const pitch = THREE.MathUtils.degToRad(10);
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    this.right.set(-Math.cos(yaw), 0, -Math.sin(yaw));
    const look = this.root.localToWorld(new THREE.Vector3((xMin + xMax) / 2, (yMin + yMax) / 2, this.o.z));
    dir.applyAxisAngle(UP, this.yaw);
    const W = (xMax - xMin) * Math.cos(yaw);
    const H = yMax - yMin;
    const cam = this.game.cam;
    return () => {
      const tv = Math.tan(THREE.MathUtils.degToRad(cam.camera.fov / 2));
      const d = Math.max(14, Math.max(H / 2 / tv, W / 2 / (tv * cam.aspect)) * 1.1 + 0.5);
      return { pos: look.clone().addScaledVector(dir, d), look: look.clone() };
    };
  }

  /** The ball flies tick by tick (a dot with its height at every whole tick); returns where it ends. */
  private async flight(s: Shot, tEnd: number): Promise<THREE.Vector3> {
    const p = new THREE.Vector3();
    const muzzleD = this.root.worldToLocal(this.riff.cannonPoints(GUN).muzzle).distanceTo(this.o) + BALL_R;
    const dur = Math.max(0.4, tEnd * PER_TICK);
    // a trace that grows behind the ball: a light core in a dark casing, readable on sky, sea and sail
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 64; i++) pts.push(this.at(s, (tEnd * i) / 64));
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubes = (
      [
        [1.9, '#1d2226', 0.35],
        [1, '#fffaf0', 0.95],
      ] as const
    ).map(([r, color, opacity], i) => {
      const tube = this.track(new THREE.TubeGeometry(curve, 128, this.labelH * 0.04 * r, 5));
      const m = new THREE.Mesh(tube, this.track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })));
      m.renderOrder = 4 + i;
      tube.setDrawRange(0, 0);
      this.marks.add(m);
      return tube;
    });
    let next = 1;
    let puff = 0;
    this.ball.visible = false;
    await tween(
      dur,
      (k) => {
        const t = k * tEnd;
        this.at(s, t, p);
        this.ball.position.copy(p);
        const out = p.distanceTo(this.o) > muzzleD;
        this.ball.visible = out;
        for (const tube of tubes) tube.setDrawRange(0, Math.floor(k * 128) * 5 * 6);
        if (out && k * dur - puff > 0.045) {
          puff = k * dur;
          this.fx.smoke(p, { n: 1, color: '#dcd8cf', size: 0.24, spread: 0.02, burst: 0.06, rise: 0.12, life: 1.1, opacity: 0.5 });
        }
        for (; next <= t + 1e-6; next++) this.tickMark(s, next);
      },
      ease.linear,
    );
    return p;
  }

  private tickMark(s: Shot, t: number): void {
    const h = heightAt(s.rise, t);
    const p = this.at(s, t);
    const col = signCol(h);
    const L = this.labelH;
    const dot = new THREE.Sprite(dotMat(col));
    dot.position.copy(p);
    dot.renderOrder = 6;
    const label = textSprite(fmt(h), L, { color: col, stroke: '#fff', strokeWidth: 14, font: '900 84px Nunito, sans-serif' });
    this.track(label.material.map!);
    this.track(label.material);
    label.material.depthTest = false;
    label.renderOrder = 7;
    const slope = s.rise + 1 - 2 * t;
    const side = slope > 0 ? -1 : slope < 0 ? 1 : 0;
    label.position.copy(p).addScaledVector(this.right, side * L * 0.95);
    label.position.y += L * (side ? 0.45 : 0.8);
    this.marks.add(dot, label);
    void tween(
      0.25,
      (k) => {
        const g = ease.outBack(k);
        dot.scale.setScalar(L * 0.42 * g);
        label.scale.set(L * 2 * g, L * g, 1);
      },
      ease.linear,
    );
  }

  private async recoil(e: number): Promise<void> {
    const b = this.riff.barrels[GUN];
    const back = new THREE.Vector3(0, -Math.sin(e), -Math.cos(e)).multiplyScalar(0.14);
    await tween(0.07, (k) => b.position.copy(this.rest).addScaledVector(back, k), ease.out);
    await tween(0.45, (k) => b.position.copy(this.rest).addScaledVector(back, 1 - k), ease.inOut);
  }

  /** Shakes the camera around the current shot. */
  private shake(amount: number, dur: number): void {
    const base = this.shot;
    if (!base) return;
    const id = ++this.shakeId;
    const t0 = this.game.time;
    const j = new THREE.Vector3();
    this.game.cam.setShot(
      () => {
        const v = base();
        const a = amount * Math.max(0, 1 - (this.game.time - t0) / dur);
        if (a > 0) v.pos.add(j.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * a));
        return v;
      },
      false,
      30,
    );
    void wait(dur).then(() => {
      if (id === this.shakeId && this.shot === base) this.game.cam.setShot(base, false, 30);
    });
  }

  // ---------- impacts ----------

  private async impact(task: CannonTask, f: Flight, p: THREE.Vector3): Promise<void> {
    if (task.kind !== 'table' && f.result === 'hit') {
      this.ball.visible = false;
      if (task.kind === 'below') return this.blowKeg(p);
      if (task.kind === 'rock') return this.blowRock(p);
      return this.breakDisc(p);
    }
    if (f.result === 'blocked') {
      audio.hammer();
      this.fx.smoke(p, { n: 6, color: '#9aa3a6', size: 0.5, burst: 0.8, life: 1 });
      const from = p.clone();
      await tween(Math.max(0.25, Math.sqrt(from.y) * 0.25), (k) => this.ball.position.set(from.x + 0.3 * k, from.y * (1 - k * k), from.z), ease.linear);
      p.copy(this.ball.position);
    }
    this.ball.visible = false;
    audio.splash();
    this.fx.splash(p, 1);
    await wait(0.9);
  }

  /** The disc splinters and tumbles off its post into the water. */
  private async breakDisc(p: THREE.Vector3): Promise<void> {
    audio.krack();
    this.fx.flash(p, 0.7, '#fff6d8', 0.15);
    const colors = this.skull ? ['#1b1b1f', '#f3ead2', '#d8352a'] : ['#d8352a', '#fff6e0', '#7a4f27'];
    this.fx.debris(p, { n: 16, colors, size: 0.08, speed: 4.5, up: 0.25, push: new THREE.Vector3(-1.5, 0.5, 0) });
    const disc = this.goal;
    if (disc) {
      await this.tumble(disc, new THREE.Vector3(-2.2, 2.4, 0.4), new THREE.Vector3(6, 2.5, 8));
      audio.splash();
      this.fx.splash(disc.position, 0.8);
      disc.visible = false;
    }
    await wait(0.9);
  }

  /** Flies an object ballistically until it falls into the sea. */
  private tumble(obj: THREE.Object3D, vel: THREE.Vector3, spin: THREE.Vector3): Promise<void> {
    return new Promise((done) => {
      tasks.add((dt) => {
        vel.y -= 11 * dt;
        obj.position.addScaledVector(vel, dt);
        obj.rotation.x += spin.x * dt;
        obj.rotation.y += spin.y * dt;
        obj.rotation.z += spin.z * dt;
        if (obj.position.y > 0.05 || vel.y > 0) return false;
        done();
        return true;
      });
    });
  }

  /** Minusbart's keg goes up with a bang. */
  private async blowKeg(p: THREE.Vector3): Promise<void> {
    audio.blast();
    this.stopBob?.();
    this.stopBob = null;
    if (this.goal) this.goal.visible = false;
    this.fx.flash(p, 2.1, '#ffd27a', 0.3);
    this.fx.debris(p, { n: 24, colors: ['#8a5a2c', '#2a2e33', '#ffb52e', '#6b4320'], size: 0.12, speed: 6.5, up: 0.45 });
    this.fx.smoke(p.clone().setY(p.y + 0.5), { n: 12, color: '#8a847c', size: 1.2, spread: 0.4, burst: 1.1, rise: 1.9, life: 2.4, opacity: 0.75 });
    this.fx.splash(p, 1.4);
    this.shake(0.22, 0.5);
    await wait(1.6);
  }

  /** The weak spot gives way: the gate rock bursts and sinks into the sea. */
  private async blowRock(p: THREE.Vector3): Promise<void> {
    audio.blast();
    if (this.decal) this.decal.visible = false;
    this.fx.flash(p, 3.4, '#ffe3a0', 0.35);
    this.fx.debris(p, { n: 36, colors: ROCK_COLORS, size: 0.24, speed: 8, up: 0.15, push: new THREE.Vector3(2.2, 1, 0) });
    this.fx.smoke(p, { n: 16, color: '#b7ad9c', size: 2.2, spread: 0.8, burst: 2.2, rise: 0.8, life: 3.2, opacity: 0.9 });
    this.shake(0.45, 1);
    await wait(0.4);
    const rock = this.riff.gateRock;
    const c = RIFF_SPOTS.gateRock;
    const base = new THREE.Vector3();
    let dust = 0;
    audio.blast();
    await tween(
      1.7,
      (k) => {
        rock.position.y = -11 * k * k;
        if (k - dust < 0.07) return;
        dust = k;
        const a = Math.random() * Math.PI * 2;
        base.set(c.x + Math.cos(a) * 3, 0.6, c.z + Math.sin(a) * 4.5);
        this.fx.smoke(base, { n: 2, color: '#b7ad9c', size: 2, spread: 1.2, burst: 1.2, rise: 0.7, life: 2.6, opacity: 0.85 });
        this.fx.debris(base.setY(2 + 4 * (1 - k)), { n: 2, colors: ROCK_COLORS, size: 0.3, speed: 3, up: 0.3 });
      },
      ease.in,
    );
    this.riff.setGateOpen(true);
    rock.position.y = 0;
    audio.splash();
    base.set(c.x, 0, c.z);
    this.fx.splash(base, 2.5);
    this.fx.ring(base.setY(0.03), 6, 1.8);
    await wait(1.8);
  }

  // ---------- cleaning up ----------

  private clearMarks(): void {
    this.marks.clear();
  }

  /** The trace and its tick marks shrink and fade away (before the ship sails on). */
  async fadeMarks(dur = 0.5): Promise<void> {
    const items = [...this.marks.children];
    const fades = items.map((o): ((k: number) => void) => {
      // the dots share their materials, so sprites shrink instead of fading
      if (o instanceof THREE.Sprite) {
        const s0 = o.scale.clone();
        return (k) => o.scale.copy(s0).multiplyScalar(1 - k);
      }
      const m = (o as THREE.Mesh).material as THREE.Material;
      const a0 = m.opacity;
      return (k) => (m.opacity = a0 * (1 - k));
    });
    if (items.length) await tween(dur, (k) => fades.forEach((f) => f(k)), ease.in);
    for (const o of items) o.removeFromParent();
  }

  /** Removes targets, marks and effects (the ship stays where it is). */
  private reset(): void {
    this.stopBob?.();
    this.stopBob = null;
    this.targets.clear();
    this.marks.clear();
    for (const d of this.trash) d.dispose();
    this.trash = [];
    this.goal = null;
    this.decal = null;
    this.ball.visible = false;
    this.fx.clear();
  }

  clear(): void {
    this.reset();
    this.shakeId++;
    this.shot = null;
    void this.aimTo(0, 0.6);
  }

  /** Takes the range out of the scene for good. */
  dispose(): void {
    this.clear();
    this.stopGlide?.();
    this.root.removeFromParent();
  }
}
