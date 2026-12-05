import * as THREE from 'three';
import type { Game } from '../engine/game';
import type { Shot } from '../engine/camera';
import { clamp, dampAngle, ease, lerp, tween, wait, wrapAngle } from '../engine/tween';
import { audio } from '../audio';
import { waveHeight } from '../world/ocean';
import { RIFF_SPOTS } from '../world/riffLayout';
import { SHIP_FLOAT, SHIP_GUNNER as GUNNER, SHIP_HELM as HELM, type RiffWorld } from '../world/riff';
import { Polyline, type XZ } from './route';

/** Out of the lagoon through the reef gate, then west across the open sea to Pirate Harbour (x east, z south). */
const ROUTE: XZ[] = [
  { x: 129.6, z: -150 },
  { x: 106, z: -150 },
  { x: 88, z: -154 },
  { x: 55, z: -165 },
  { x: 10, z: -173 },
  { x: -40, z: -175 },
  { x: -85, z: -172 },
  { x: -108, z: -166 },
];
/** ROUTE index where casting off (out through the reef gate) ends and the first leg begins. */
const CAST_OFF_END = 1;

/**
 * The Plus Zwei's voyage to Pirate Harbour: moves the ship along the route, holds its heading while the cannon fires
 * abeam, keeps Poly at the helm and Egon at the cannons and drives a chase camera. The puzzle decides when it moves on.
 */
export class ShipVoyage {
  readonly route: Polyline;
  /** Arc length where casting off ends, outside the reef gate. */
  readonly castOff: number;
  private s = 0;
  private x = RIFF_SPOTS.ship.x;
  private z = RIFF_SPOTS.ship.z;
  private heading = Math.PI;
  /** The ship follows the route at s (otherwise a manoeuvre sets x and z). */
  private onRoute = false;
  /** The heading stays put instead of following the route (the cannon range is set up from it). */
  private held = false;
  private turning = false;
  private off: (() => void) | null = null;
  /** Poly jumping aboard from `at` (or ashore to `at`), k running from 0 to 1. */
  private hop: { at: THREE.Vector3; k: number; ashore: boolean } | null = null;
  /** The voyage moves the ship (otherwise someone else does, e.g. the cannon range in the lagoon, and Poly and Egon ride along). */
  private drive = true;
  private readonly tmp = new THREE.Vector3();

  /** By default the voyage from Reef Island to Pirate Harbour; another route (e.g. into the harbour basin) starts sailing at once. */
  constructor(
    private game: Game,
    points: readonly XZ[] = ROUTE,
  ) {
    this.route = new Polyline(points);
    this.castOff = points === ROUTE ? this.route.at(CAST_OFF_END) : 0;
  }

  private get riff(): RiffWorld {
    return this.game.world.riff;
  }

  get active(): boolean {
    return this.off !== null;
  }

  get atEnd(): boolean {
    return this.s >= this.route.total - 0.01;
  }

  /** Arc length where leg `leg` (0-based) of `legs` ends. */
  legEnd(leg: number, legs: number): number {
    return this.castOff + ((this.route.total - this.castOff) * (leg + 1)) / legs;
  }

  /**
   * At the mooring: Egon takes his place at the cannons, Poly jumps aboard to the helm.
   * With `drive` false the ship stays where it is and keeps bobbing (the cannon practice in the lagoon moves it).
   */
  async board(drive = true): Promise<void> {
    const { player } = this.game;
    const m = RIFF_SPOTS.ship;
    this.drive = drive;
    this.onRoute = false;
    this.held = false;
    this.x = m.x;
    this.z = m.z;
    this.heading = Math.PI;
    this.start();
    player.face(m.x, m.z);
    await wait(0.35);
    audio.whoosh();
    this.hop = { at: player.pos.clone(), k: 0, ashore: false };
    await tween(
      0.9,
      (k) => {
        if (this.hop) this.hop.k = k;
      },
      ease.linear,
    );
    this.hop = null;
    audio.plank();
  }

  /** Egon pushes off: the ship drifts clear of the dock and the diving bell and swings round towards the reef gate. */
  async unmoor(): Promise<void> {
    const m = RIFF_SPOTS.ship;
    const p = this.route.sample(0);
    const h0 = this.heading;
    const dh = wrapAngle(this.route.heading(0) - h0);
    this.onRoute = false;
    this.drive = true;
    this.riff.shipBob = false;
    audio.creak();
    await tween(4.5, (k) => {
      this.x = lerp(m.x, p.x, k);
      this.z = lerp(m.z, p.z, k);
      this.heading = h0 + dh * k;
    });
    this.s = 0;
    this.onRoute = true;
  }

  /** Resuming: the ship with Poly and Egon on board straight at arc length s, on course. */
  place(s: number): void {
    this.s = clamp(s, 0, this.route.total);
    this.drive = true;
    this.onRoute = true;
    this.held = false;
    this.turning = false;
    this.heading = this.route.heading(this.s);
    this.hop = null;
    this.start();
    this.update(0, this.game.time);
    this.game.cam.setShot(() => this.chaseShot(), true, 1.4);
  }

  /** Sails on to arc length `to`. */
  async sailTo(to: number, speed = 9): Promise<void> {
    const from = this.s;
    const target = clamp(to, 0, this.route.total);
    const dur = Math.max(0.5, Math.abs(target - from) / speed);
    this.onRoute = true;
    audio.creak();
    await tween(dur, (k) => (this.s = from + (target - from) * k), ease.inOut);
  }

  /** Leaves the route and glides into an exact berth (position and heading), e.g. alongside a quay. */
  async dock(berth: { x: number; z: number; yaw: number }, dur = 2.4): Promise<void> {
    const x0 = this.x;
    const z0 = this.z;
    const h0 = this.heading;
    const dh = wrapAngle(berth.yaw - h0);
    this.onRoute = false;
    this.drive = true;
    audio.creak();
    await tween(dur, (k) => {
      this.x = lerp(x0, berth.x, k);
      this.z = lerp(z0, berth.z, k);
      this.heading = h0 + dh * k;
    });
  }

  /** Poly jumps from the helm ashore to `to` and the voyage lets go of him (the ship stays where it is). */
  async disembark(to: THREE.Vector3): Promise<void> {
    const { player, poly } = this.game;
    audio.whoosh();
    this.hop = { at: to.clone(), k: 0, ashore: true };
    await tween(
      0.9,
      (k) => {
        if (this.hop) this.hop.k = k;
      },
      ease.linear,
    );
    this.hop = null;
    this.stop();
    player.pos.copy(to);
    poly.root.position.copy(to);
    audio.plank();
  }

  /** Holds the heading where it is: the cannon range sets up its targets abeam to port. */
  hold(): void {
    this.held = true;
  }

  /** Back on course after a shot. */
  onCourse(): Promise<void> {
    this.held = false;
    return this.turnTo(this.route.heading(this.s));
  }

  /** Turns on the spot, the shorter way round. */
  private async turnTo(to: number, dur = 2.4): Promise<void> {
    const from = this.heading;
    const d = wrapAngle(to - from);
    if (Math.abs(d) < 0.01) return;
    this.turning = true;
    audio.creak();
    await tween(dur, (k) => (this.heading = from + d * k), ease.inOut);
    this.turning = false;
  }

  /** Releases ship, riders and camera (the story puts things back). */
  stop(): void {
    this.off?.();
    this.off = null;
    this.hop = null;
    this.turning = false;
  }

  /** Behind the ship and off to the side, along the course (even while the bow is held off it). */
  chaseShot(): Shot {
    const course = this.onRoute ? this.route.heading(this.s) : this.heading;
    const a = course + Math.PI + 0.7;
    const portrait = this.game.cam.aspect < 1 ? 1.4 : 1;
    const dist = 22 * portrait;
    return {
      pos: new THREE.Vector3(this.x + Math.sin(a) * dist, 9 * portrait, this.z + Math.cos(a) * dist),
      look: new THREE.Vector3(this.x + Math.sin(course) * 4, 2.6, this.z + Math.cos(course) * 4),
    };
  }

  private start(): void {
    if (this.drive) this.riff.shipBob = false;
    if (!this.off) this.off = this.game.addUpdater((dt, t) => this.update(dt, t));
  }

  /** Runs after the player update, so it can override Poly's position. */
  private update(dt: number, t: number): void {
    const { player, poly } = this.game;
    const riff = this.riff;
    if (this.onRoute) {
      const p = this.route.sample(this.s);
      this.x = p.x;
      this.z = p.z;
      if (!this.turning && !this.held) this.heading = dampAngle(this.heading, this.route.heading(this.s), 1.8, dt);
    }
    const ship = riff.ship;
    if (this.drive) {
      ship.position.set(this.x, SHIP_FLOAT + waveHeight(this.x, this.z, t) * 0.5, this.z);
      ship.rotation.set(Math.sin(t * 0.55 + 1) * 0.012, this.heading, Math.sin(t * 0.7) * 0.02, 'YXZ');
    }
    const heading = this.drive ? this.heading : ship.rotation.y;

    const deck = riff.shipPoint(HELM.x, HELM.y, HELM.z, this.tmp);
    const hop = this.hop;
    if (hop) {
      if (hop.ashore) player.heading = Math.atan2(hop.at.x - deck.x, hop.at.z - deck.z);
      deck.lerp(hop.at, hop.ashore ? hop.k : 1 - hop.k);
      deck.y += Math.sin(hop.k * Math.PI) * 2.5;
    }
    player.pos.copy(deck);
    if (!hop) player.heading = heading;
    poly.root.position.copy(deck);
    poly.root.rotation.y = player.heading;
    riff.shipPoint(GUNNER.x, GUNNER.y, GUNNER.z, riff.egon.root.position);
    riff.egon.homeYaw = heading + Math.PI / 2;
  }
}
