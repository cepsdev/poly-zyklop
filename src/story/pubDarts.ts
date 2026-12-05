import * as THREE from 'three';
import type { Game } from '../engine/game';
import type { Shot } from '../engine/camera';
import { ease, tasks, tween, wait } from '../engine/tween';
import { audio } from '../audio';
import type { DartsScene } from '../puzzles/dartsPuzzle';
import { DART_COLORS, makeDart, type Dartboard, type Hit } from '../world/dartboard';
import { HAFEN_SPOTS } from '../world/hafenLayout';

/** Seconds into Poly's throw when the dart leaves his hand. */
const RELEASE = 0.36;
/** Flight time from the throw line to the board. */
const FLIGHT = 0.3;
/** How deep the steel tip sinks into the board. */
const SINK = 0.015;
const DART_SCALE = 1.3;

/** Penny's real dartboard: Poly throws the darts of a won round once more (the puzzle panel is hidden meanwhile). */
export class PubDarts implements DartsScene {
  private readonly root = new THREE.Group();

  constructor(private readonly game: Game) {
    this.root.name = 'pub-darts';
    game.scene.add(this.root);
  }

  private get board(): Dartboard {
    return this.game.world.hafen.pub.dartboard;
  }

  /** Poly at the throw line, facing the board. */
  toOche(): void {
    const s = HAFEN_SPOTS.oche;
    this.game.player.teleport(s.x, s.z, Math.PI);
  }

  /** Beside Poly's right shoulder (further back would put his hat in the way), the board large in the middle. */
  shot(): Shot {
    const b = this.board.group.getWorldPosition(new THREE.Vector3());
    const o = HAFEN_SPOTS.oche;
    const y = this.game.player.pos.y;
    const portrait = this.game.cam.aspect < 1;
    const pos = portrait ? new THREE.Vector3(o.x + 1.2, y + 2.2, o.z + 0.6) : new THREE.Vector3(o.x + 1.4, y + 2.0, o.z + 0.2);
    const look = portrait ? new THREE.Vector3(b.x - 0.1, b.y - 0.1, b.z + 0.3) : new THREE.Vector3(b.x - 0.2, b.y - 0.05, b.z + 0.4);
    return { pos, look };
  }

  async play(hits: Hit[], stuck: Hit[] = []): Promise<void> {
    const { game } = this;
    this.clear();
    this.toOche();
    game.cam.setShot(() => this.shot(), false, 3);
    const centre = this.board.group.getWorldPosition(new THREE.Vector3());
    game.poly.lookTarget = centre;
    for (const h of stuck) this.stick(makeDart(DART_COLORS[h.who], DART_SCALE), this.target(h), this.wobble(h));
    await wait(0.6);
    for (const h of hits) {
      await this.throwDart(h);
      await wait(0.25);
    }
    await wait(1.1);
    game.poly.lookTarget = null;
  }

  /** World point on the board's face where a dart of the puzzle sticks. */
  private target(h: Hit): THREE.Vector3 {
    this.board.group.updateMatrixWorld(true);
    return this.board.group.localToWorld(this.board.hitPoint(h));
  }

  /** Into the board, a little askew (the same way for the same hit). */
  private wobble(h: Hit): THREE.Vector3 {
    const n = new THREE.Vector3(0, 0, -1).applyQuaternion(this.board.group.getWorldQuaternion(new THREE.Quaternion()));
    return n.add(new THREE.Vector3(Math.sin(h.a * 7.3) * 0.12, -0.1 + Math.cos(h.a * 5.1 + h.r) * 0.06, 0)).normalize();
  }

  /** Sets a dart into the board at `at`, flying along `dir`. */
  private stick(dart: THREE.Group, at: THREE.Vector3, dir: THREE.Vector3): void {
    dart.position.copy(at).addScaledVector(dir, SINK);
    dart.lookAt(dart.position.clone().add(dir));
    this.root.add(dart);
  }

  /** Poly aims with the dart in his hand, throws, and it thunks into the board. */
  private async throwDart(h: Hit): Promise<void> {
    const { poly } = this.game;
    const to = this.target(h);
    const dart = makeDart(DART_COLORS[h.who], DART_SCALE);
    this.root.add(dart);
    let held = true;
    tasks.add(() => {
      if (!held) return true;
      poly.handPos(dart.position);
      dart.lookAt(to);
    });
    const throwing = poly.throw();
    await wait(RELEASE);
    held = false;
    audio.swish();
    const from = poly.handPos();
    const lift = from.distanceTo(to) * 0.05;
    const v = new THREE.Vector3();
    const dirAt = (k: number) => v.subVectors(to, from).setY(to.y - from.y + lift * 4 * (1 - 2 * k)).normalize();
    await tween(
      FLIGHT,
      (k) => {
        dart.position.lerpVectors(from, to, k);
        dart.position.y += lift * 4 * k * (1 - k);
        dart.lookAt(dart.position.clone().add(dirAt(k)));
      },
      ease.linear,
    );
    this.stick(dart, to, dirAt(1).clone());
    audio.dart();
    await throwing;
  }

  clear(): void {
    for (const d of [...this.root.children]) {
      d.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      d.removeFromParent();
    }
    this.game.poly.lookTarget = null;
  }
}
