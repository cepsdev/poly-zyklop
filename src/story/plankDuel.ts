import * as THREE from 'three';
import type { Game } from '../engine/game';
import type { Shot } from '../engine/camera';
import { ease, tween, wait } from '../engine/tween';
import { audio } from '../audio';
import type { Minusbart } from '../characters/minusbart';
import type { Parrot } from '../characters/parrot';
import { PLANK_MAX } from '../math/duel';
import type { DuelScene } from '../puzzles/duelPuzzle';
import { Fx } from '../world/fx';
import { HAFEN_SPOTS, MINUSBART_YAW, PAVE_Y, PLANK, PLANK_END, plankX } from '../world/hafenLayout';
import { dockCover } from './dock';

/** Poly faces east along the plank, Minusbeard west – both turned a little towards the camera in the south. */
const POLY_YAW = Math.PI / 2 - 0.35;
const MB_YAW = -Math.PI / 2 + 0.35;
/** From the plank's piles to above the hats – and the arms Minusbeard flails while he teeters at the end. */
const FRAME_H = 3.7;
/** The frame's middle above the plank. */
const MID_Y = 1.3;
/** How far the frame reaches behind Poly, and beyond Minusbeard (who has the rest of the plank at his back). */
const BEHIND = 2;
const BEYOND = 2;
/** The camera looks down onto the plank at this angle … */
const ELEV = THREE.MathUtils.degToRad(23);
/**
 * … from the south; when it has to back off (narrow screens), it swings round to the south-east over the rocks – a house
 * stands south of the plank. From there Poly is seen half from the front (from the south-west it would show his back).
 */
const SWING = 0.45;
/** Where Minusbeard teeters when he has run out of plank. */
const EDGE = PLANK_END - 0.25;
/** Ip's perch on the plank's end pile (see HafenWorld.perches). */
const PILE = 4;
/** Minusbeard's root while he swims (his body hangs below it). */
const SWIM_Y = 0.15;

/** Moves one coordinate of a position to x. */
function slide(p: THREE.Vector3, x: number, dur: number, e = ease.inOut): Promise<void> {
  const x0 = p.x;
  return tween(dur, (k) => (p.x = x0 + (x - x0) * k), e);
}

/**
 * The duel on the plank: Poly and Minusbeard on its numbered boards, the blades meeting over board `at`. A right
 * comeback drives Minusbeard back a board, a wrong one makes Poly give way. The camera looks from the side; while the
 * puzzle panel is docked at the bottom (or at the side), the fencers move into the free part of the screen.
 */
export class PlankDuel implements DuelScene {
  private panel: HTMLElement | null = null;
  /** Counts attacks, so that an old one does not end a newer one's talking. */
  private talk = 0;
  /** Where the blades meet. */
  private at = 0;
  private fx: Fx | null = null;

  constructor(private readonly game: Game) {}

  private get mb(): Minusbart {
    return this.game.world.hafen.minusbart;
  }

  private get ip(): Parrot {
    return this.game.world.hafen.ip;
  }

  /** Both fencers on the plank, the blades over board `at`. */
  place(at: number): void {
    this.at = at;
    this.game.player.teleport(plankX(at - 1), PLANK.z, POLY_YAW);
    const mb = this.mb;
    mb.swimming = false;
    mb.walking = false;
    mb.lookTarget = null;
    mb.root.position.set(plankX(at + 1), PLANK.y, PLANK.z);
    mb.faceYaw = MB_YAW;
    mb.root.rotation.set(0, MB_YAW, 0);
  }

  shot(): Shot {
    const { cam, player } = this.game;
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.camera.fov / 2));
    const { bottom, right } = dockCover(this.panel);
    const x0 = player.pos.x - BEHIND;
    const x1 = Math.max(this.mb.root.position.x, player.pos.x + 1) + BEYOND;
    const mid = new THREE.Vector3((x0 + x1) / 2, PLANK.y + MID_Y, PLANK.z);
    // further away on a narrow (portrait) screen and beside the docked panel, so that the fencers fit
    const dist = Math.max(7, (x1 - x0) / 2 / (tan * cam.aspect * (1 - right)), FRAME_H / 2 / (tan * (1 - bottom)));
    const yaw = SWING * THREE.MathUtils.clamp((dist - 9) / 4, 0, 1);
    const c = Math.cos(ELEV);
    const s = Math.sin(ELEV);
    const pos = mid.clone().add(new THREE.Vector3(Math.sin(yaw) * c, s, Math.cos(yaw) * c).multiplyScalar(dist));
    // shifted along the screen's down and right directions: the fencers in the middle of the free part of the screen
    const shift = new THREE.Vector3(Math.sin(yaw) * s, -c, Math.cos(yaw) * s)
      .multiplyScalar(dist * tan * bottom)
      .addScaledVector(new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), dist * tan * cam.aspect * right);
    return { pos: pos.add(shift), look: mid.add(shift) };
  }

  dock(panel: HTMLElement | null): void {
    this.panel = panel;
  }

  /** Sabres drawn, Minusbeard stamps his peg leg. */
  async enGarde(): Promise<void> {
    const { poly } = this.game;
    const mb = this.mb;
    poly.setSabre('hand');
    poly.guard = true;
    mb.setSabre(true);
    mb.pose = 'guard';
    audio.swish();
    await mb.stomp();
  }

  attack(): void {
    const mb = this.mb;
    const t = ++this.talk;
    mb.talking = true;
    void wait(1.4).then(() => {
      if (this.talk === t) mb.talking = false;
    });
  }

  private hush(): void {
    this.talk++;
    this.mb.talking = false;
  }

  async push(at: number): Promise<void> {
    const { poly, player } = this.game;
    const mb = this.mb;
    this.hush();
    this.at = at;
    // Minusbeard's blow is parried …
    const lunge = mb.lunge();
    await wait(0.18);
    const parry = poly.parry();
    await wait(0.1);
    audio.clank();
    await Promise.all([lunge, parry]);
    // … Poly's riposte drives him back a board, and Poly follows
    const riposte = poly.lunge();
    audio.swish();
    await wait(0.2);
    const last = at >= PLANK_MAX;
    await Promise.all([riposte, mb.hit(), slide(mb.root.position, last ? EDGE : plankX(at + 1), 0.7)]);
    if (last) void mb.wobble(60);
    await slide(player.pos, plankX(at - 1), 0.5);
  }

  async giveWay(at: number): Promise<void> {
    const { poly, player } = this.game;
    const mb = this.mb;
    this.hush();
    const lunge = mb.lunge();
    audio.swish();
    await wait(0.25);
    await Promise.all([lunge, poly.hit()]);
    if (at !== this.at) {
      this.at = at;
      await slide(player.pos, plankX(at - 1), 0.5);
      mb.walking = true;
      await slide(mb.root.position, plankX(at + 1), 0.6, ease.linear);
      mb.walking = false;
    }
    void mb.laugh();
    await wait(0.5);
  }

  /** Pi flutters in between the blades, then back onto Poly's shoulder. */
  async timeOut(): Promise<void> {
    const { pi, poly } = this.game;
    const between = new THREE.Vector3(plankX(this.at), PLANK.y + 2.2, PLANK.z);
    audio.squawk();
    await pi.flyTo(() => between, 0.8);
    await pi.flyTo(() => poly.shoulder.getWorldPosition(new THREE.Vector3()), 0.9, poly.shoulder);
  }

  /** Ip leaves his teetering captain for the plank's end pile. */
  async ipAbandons(): Promise<void> {
    const pile = this.game.world.hafen.perches[PILE];
    audio.squawk();
    await this.ip.flyTo(() => pile.getWorldPosition(new THREE.Vector3()), 1.2, pile);
  }

  /** Minusbeard topples backwards off the plank's end – a big splash, and he comes up swimming. */
  async fall(): Promise<void> {
    const mb = this.mb;
    const r = mb.root.position;
    const x0 = r.x;
    this.hush();
    const fall = mb.fall();
    audio.whoosh();
    await tween(0.9, (k) => {
      r.x = x0 + 0.9 * k;
      r.y = PLANK.y - 0.9 * k * k;
    });
    await fall;
    mb.swimming = true;
    mb.setSabre(false);
    mb.pose = 'rest';
    r.set(x0 + 1.8, SWIM_Y, PLANK.z);
    (this.fx ??= new Fx(this.game.scene)).splash(r, 1.4);
    audio.splash();
  }

  /** Sabres away; Minusbeard (dry again) back by the pub, with Ip on his shoulder. */
  end(): void {
    const { poly } = this.game;
    poly.guard = false;
    poly.setSabre('belt');
    this.hush();
    const mb = this.mb;
    mb.swimming = false;
    mb.walking = false;
    mb.setSabre(false);
    mb.pose = 'rest';
    const s = HAFEN_SPOTS.minusbart;
    mb.root.position.set(s.x, PAVE_Y, s.z);
    mb.faceYaw = MINUSBART_YAW;
    mb.root.rotation.set(0, MINUSBART_YAW, 0);
    this.ip.perchOn(mb.shoulder);
    this.panel = null;
  }
}
