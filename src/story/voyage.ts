import * as THREE from 'three';
import type { Game } from '../engine/game';
import type { Shot } from '../engine/camera';
import { SPOTS } from '../world/world';
import { waveHeight } from '../world/ocean';
import { clamp, dampAngle, ease, tween } from '../engine/tween';
import { audio } from '../audio';

/** Sea route from the pier mooring to Reef Island (x east, z south). */
const ROUTE = [
  SPOTS.raftWater,
  { x: 6, z: -29 },
  { x: 14, z: -29.8 },
  { x: 30, z: -42 },
  { x: 60, z: -70 },
  { x: 95, z: -103 },
  { x: 118, z: -119 },
  SPOTS.riffLanding,
];
/** ROUTE index where casting off ends and the first leg begins. */
const CAST_OFF_END = 2;
/** Where Poly stands on the raft (raft space, stern half). */
const DECK = new THREE.Vector3(0, 0.38, -0.95);

/**
 * The raft trip to Reef Island: moves the raft along the route, keeps Poly on deck
 * and drives a chase camera. The sailing puzzle decides when the raft moves on.
 */
export class Voyage {
  readonly total: number;
  /** Arc length where casting off is finished. */
  readonly castOff: number;
  private cum: number[] = [0];
  private s = 0;
  private heading = 0;
  private off: (() => void) | null = null;
  private sailing = false;
  private onDeck = false;
  private hop: { from: THREE.Vector3; k: number } | null = null;
  private tmp = new THREE.Vector3();

  constructor(private game: Game) {
    for (let i = 1; i < ROUTE.length; i++) {
      this.cum.push(this.cum[i - 1] + Math.hypot(ROUTE[i].x - ROUTE[i - 1].x, ROUTE[i].z - ROUTE[i - 1].z));
    }
    this.total = this.cum[this.cum.length - 1];
    this.castOff = this.cum[CAST_OFF_END];
  }

  get active(): boolean {
    return this.off !== null;
  }

  /** Arc length where leg `leg` (0-based) of `legs` ends; leg −1 = right after casting off. */
  legEnd(leg: number, legs: number): number {
    return this.castOff + ((this.total - this.castOff) * (leg + 1)) / legs;
  }

  /** Poly jumps from the pier stem onto the moored raft. */
  async board(): Promise<void> {
    const { world, player } = this.game;
    this.start();
    this.s = 0;
    this.heading = world.raft.group.rotation.y;
    const raft = world.raft.group.position;
    player.face(raft.x, raft.z);
    await tween(0.35, () => {});
    audio.whoosh();
    this.hop = { from: player.pos.clone(), k: 0 };
    this.onDeck = true;
    await tween(0.7, (k) => {
      if (this.hop) this.hop.k = k;
    }, ease.linear);
    this.hop = null;
    audio.splash();
    world.setRaftFloating(false);
    this.sailing = true;
    this.game.cam.setShot(() => this.chaseShot(), false, 1.4);
  }

  /** Put the raft with Poly on board straight at arc length `s` (resuming a trip). */
  place(s: number): void {
    this.start();
    this.s = clamp(s, 0, this.total);
    const p = this.sample(this.s);
    const q = this.sample(Math.min(this.total, this.s + 4));
    const r = this.s > 4 ? this.sample(this.s - 4) : p;
    this.heading = q.x !== p.x || q.z !== p.z ? Math.atan2(q.x - p.x, q.z - p.z) : Math.atan2(p.x - r.x, p.z - r.z);
    this.game.world.setRaftFloating(false);
    this.game.world.raft.group.visible = true;
    this.sailing = true;
    this.onDeck = true;
    this.game.cam.setShot(() => this.chaseShot(), true, 1.4);
  }

  /** Sail on to arc length `to`. */
  async sailTo(to: number, speed = 8): Promise<void> {
    const from = this.s;
    const target = clamp(to, 0, this.total);
    const dur = Math.max(0.5, Math.abs(target - from) / speed);
    audio.creak();
    await tween(dur, (k) => (this.s = from + (target - from) * k), ease.inOut);
  }

  get atEnd(): boolean {
    return this.s >= this.total - 0.01;
  }

  /** Release raft, Poly and camera (the story puts things back afterwards). */
  stop(): void {
    this.off?.();
    this.off = null;
    this.sailing = false;
    this.onDeck = false;
    this.hop = null;
  }

  chaseShot(): Shot {
    const p = this.game.world.raft.group.position;
    const a = this.heading + Math.PI + 0.75;
    const portrait = this.game.cam.aspect < 1 ? 1.35 : 1;
    const dist = 13 * portrait;
    return {
      pos: new THREE.Vector3(p.x + Math.sin(a) * dist, 6.5 * portrait, p.z + Math.cos(a) * dist),
      look: new THREE.Vector3(p.x + Math.sin(this.heading) * 3, 1.2, p.z + Math.cos(this.heading) * 3),
    };
  }

  private start(): void {
    if (!this.off) this.off = this.game.addUpdater((dt, t) => this.update(dt, t));
  }

  private sample(s: number): { x: number; z: number } {
    const d = clamp(s, 0, this.total);
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < d) i++;
    const a = ROUTE[i - 1];
    const b = ROUTE[i];
    const len = this.cum[i] - this.cum[i - 1] || 1;
    const k = (d - this.cum[i - 1]) / len;
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
  }

  /** Runs after the player update, so it can override Poly's position. */
  private update(dt: number, t: number): void {
    const { world, player, poly } = this.game;
    const g = world.raft.group;
    if (this.sailing) {
      const p = this.sample(this.s);
      const q = this.sample(Math.min(this.total, this.s + 4));
      if (q.x !== p.x || q.z !== p.z) this.heading = dampAngle(this.heading, Math.atan2(q.x - p.x, q.z - p.z), 1.8, dt);
      g.position.set(p.x, waveHeight(p.x, p.z, t) * 0.8 - 0.05, p.z);
      g.rotation.set(Math.sin(t * 1.1 + 1) * 0.035, this.heading, Math.sin(t * 1.3) * 0.05, 'YXZ');
    }
    if (!this.onDeck) return;
    g.updateMatrixWorld();
    const deck = g.localToWorld(this.tmp.copy(DECK));
    if (this.hop) {
      const k = this.hop.k;
      deck.lerp(this.hop.from, 1 - k);
      deck.y += Math.sin(k * Math.PI) * 1.5;
    }
    player.pos.copy(deck);
    player.heading = this.hop ? player.heading : this.heading;
    poly.root.position.copy(deck);
    poly.root.rotation.y = player.heading;
  }
}
