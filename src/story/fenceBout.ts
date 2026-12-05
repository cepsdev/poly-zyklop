import * as THREE from 'three';
import type { Game } from '../engine/game';
import type { Shot } from '../engine/camera';
import { wait } from '../engine/tween';
import { audio } from '../audio';
import type { Swordfish } from '../characters/swordfish';
import type { BoutScene } from '../puzzles/fencePuzzle';
import { HAFEN_SPOTS, PONTOON } from '../world/hafenLayout';
import { dockCover } from './dock';

/** Both fencers across the frame: Poly, the gap and Espadon with his bill. */
const FRAME_W = 5.2;
/** From the deck to above Poly's hat, with some air. */
const FRAME_H = 3.4;
/** From the middle of the bout towards the camera: from the east, a little from above and from Espadon's side (Poly's eye in view). */
const VIEW = new THREE.Vector3(1, 0.15, -0.3).normalize();
/** The screen's right in that view. */
const SIDE = new THREE.Vector3(VIEW.z, 0, -VIEW.x).normalize();

/**
 * Espadon's practice bout on his pontoon: Poly at the north edge, the maestro upright in the water before him.
 * The camera looks from the side; while the puzzle panel is docked at the bottom (or at the side), the fencers move
 * into the free part of the screen.
 */
export class FenceBout implements BoutScene {
  private panel: HTMLElement | null = null;
  /** Counts attacks, so that an old one does not end a newer one's talking. */
  private talk = 0;

  constructor(private readonly game: Game) {}

  private get espadon(): Swordfish {
    return this.game.world.hafen.espadon;
  }

  /** Poly at the pontoon's north edge, facing Espadon (who turns to him). */
  toPontoon(): void {
    const s = HAFEN_SPOTS.pontoonFront;
    this.game.player.teleport(s.x, s.z, Math.PI);
    this.espadon.faceYaw = 0;
  }

  shot(): Shot {
    const { cam } = this.game;
    const p = HAFEN_SPOTS.pontoonFront;
    const e = HAFEN_SPOTS.espadon;
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.camera.fov / 2));
    const { bottom, right } = dockCover(this.panel);
    const mid = new THREE.Vector3((p.x + e.x) / 2, PONTOON.y + 1.2, (p.z + e.z) / 2);
    // further away on a narrow (portrait) screen and beside the docked panel, so that both fencers fit
    const dist = Math.max(6, FRAME_W / 2 / (tan * cam.aspect * (1 - right)), FRAME_H / 2 / (tan * (1 - bottom)));
    const pos = mid.clone().addScaledVector(VIEW, dist);
    // the fencers in the middle of the free part of the screen
    const look = mid.clone();
    look.y -= dist * tan * bottom;
    const side = SIDE.clone().multiplyScalar(dist * tan * cam.aspect * right);
    return { pos: pos.add(side), look: look.add(side) };
  }

  dock(panel: HTMLElement | null): void {
    this.panel = panel;
  }

  /** Sabres drawn, Espadon salutes. */
  async enGarde(): Promise<void> {
    const { poly } = this.game;
    poly.setSabre('hand');
    poly.guard = true;
    audio.swish();
    await this.espadon.salute();
    this.espadon.guard = true;
  }

  attack(): void {
    const e = this.espadon;
    const t = ++this.talk;
    e.talking = true;
    void wait(1.4).then(() => {
      if (this.talk === t) e.talking = false;
    });
  }

  async parry(): Promise<void> {
    const { poly } = this.game;
    const lunge = this.espadon.lunge();
    await wait(0.18);
    const parry = poly.parry();
    await wait(0.1);
    audio.clank();
    await Promise.all([lunge, parry]);
  }

  async touche(): Promise<void> {
    const { poly } = this.game;
    const lunge = this.espadon.lunge();
    audio.swish();
    await wait(0.25);
    await Promise.all([lunge, poly.hit()]);
    void this.espadon.laugh();
    await wait(0.5);
  }

  /** Sabre back on the belt; Espadon at ease. */
  end(): void {
    const { poly } = this.game;
    poly.guard = false;
    poly.setSabre('belt');
    this.talk++;
    this.espadon.guard = false;
    this.espadon.talking = false;
    this.panel = null;
  }
}
