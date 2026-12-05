import * as THREE from 'three';
import type { Game } from '../engine/game';
import type { Shot } from '../engine/camera';
import type { UI } from '../ui/ui';
import type { Parrot } from '../characters/parrot';
import { audio } from '../audio';
import type { HafenWorld } from '../world/hafen';
import { HAFEN_SPOTS, PERCH_VIEWS } from '../world/hafenLayout';
import { hatCopy, hatToHead } from './hat';
import type { P } from './stage';

/** Poly's hat from the bottom of its brim to the top of its crown: on a perch, Ip stands on it. */
const HAT_H = 0.4;
/** The hat's origin above the bottom of its brim. */
const BRIM = 0.035;
/** Top of the hat's crown above its origin – Ip holds it there. */
const CROWN = 0.36;
/** Ip's flying speed between perches (units per second). */
const SPEED = 9;
/** Largest angle between Poly's head and Ip that a perch shot has to fit (the vertical field of view is 50°). */
const SPREAD = 0.6;
/** Telescope view: the lens' angular radius (degrees) onto Ip on the flagpole, onto the tower top and its flag, and how far in front of the telescope the eye is. */
const SPY_IP = 2.3;
const SPY_FORT = 6.6;
const SPY_EYE = 1.2;
/** The lens in styles.css (.spyglass): its radius over the screen's half-height (times vmin over height), its centre above the screen's (in half-heights). */
const LENS_R = 0.66;
const LENS_UP = 0.1;

/**
 * Where the camera waits for Ip to land on each perch: `d` from the perch towards where Poly talks to him, `s` to the
 * side, `h` above it, looking `lookY` above the perch. `talk`: too high above Poly for a shot over his shoulder – Poly
 * talks to Ip on this shot.
 */
const LANDING: { d: number; s: number; h: number; lookY: number; talk?: boolean }[] = [
  { d: 7, s: 0, h: 0.5, lookY: 0 },
  { d: 13, s: -5, h: -3.5, lookY: -2.5 },
  { d: 7, s: 2, h: 1.5, lookY: -0.5 },
  { d: 9, s: 4, h: 0, lookY: -1, talk: true },
  { d: 8, s: 2, h: 2.2, lookY: -0.8 },
];

const UP = new THREE.Vector3(0, 1, 0);
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

function worldYaw(o: THREE.Object3D): number {
  return tmpE.setFromQuaternion(o.getWorldQuaternion(tmpQ), 'YXZ').y;
}

/** Ip's chase round the harbour with Poly's hat: the theft, the flights from perch to perch, the return. */
export class HatChase {
  /** Poly's hat while Ip has it: a copy standing on Ip's perch or hanging from his claws (Poly's own is hidden). */
  private hat: THREE.Object3D | null = null;
  private lensOn = false;

  constructor(
    private readonly game: Game,
    private readonly ui: UI,
  ) {}

  private get hafen(): HafenWorld {
    return this.game.world.hafen;
  }

  private get ip(): Parrot {
    return this.hafen.ip;
  }

  /** Where Ip's feet are on perch i: on the crown of the hat, which stands on the perch. */
  perchPoint(i: number, out = new THREE.Vector3()): THREE.Vector3 {
    const a = this.hafen.perches[i];
    a.updateWorldMatrix(true, false);
    return a.localToWorld(out.set(0, HAT_H, 0));
  }

  /** Ip with the hat on perch i, facing the place where Poly talks to him. */
  placeAt(i: number): void {
    const { ip } = this;
    const a = this.hafen.perches[i];
    const p = this.perchPoint(i);
    const v = PERCH_VIEWS[i];
    const face = Math.atan2(v.x - p.x, v.z - p.z);
    let c = this.hat;
    const hatYaw = c ? worldYaw(c) : face;
    c ??= this.hat = hatCopy(this.game);
    const ay = worldYaw(a);
    a.add(c);
    c.position.set(0, BRIM, 0);
    c.rotation.set(0, hatYaw - ay, 0);
    c.scale.setScalar(1);
    ip.perchOn(a, HAT_H);
    ip.root.scale.setScalar(1);
    ip.root.rotation.y = face - ay;
  }

  /** Ip on Minusbart's shoulder, without the hat. */
  home(): void {
    this.hat?.removeFromParent();
    this.hat = null;
    this.ip.perchOn(this.hafen.minusbart.shoulder);
    this.ip.root.scale.setScalar(1);
  }

  /** The hat hangs upright from Ip's claws, held by the top of its crown, keeping its heading. */
  private grab(c: THREE.Object3D): void {
    const { claws, root } = this.ip;
    root.scale.setScalar(1);
    const yaw = worldYaw(c) - worldYaw(claws);
    claws.add(c);
    const s = 1 / claws.getWorldScale(new THREE.Vector3()).y;
    c.scale.setScalar(s);
    c.rotation.set(0, yaw, 0);
    c.position.set(0, -CROWN * s, 0);
    this.hat = c;
  }

  private crownTop(): THREE.Vector3 {
    const h = this.game.poly.hat;
    h.updateWorldMatrix(true, false);
    return h.localToWorld(new THREE.Vector3(0, CROWN, 0));
  }

  /** Ip leaves Minusbart's shoulder and snatches the hat off Poly's head (then hovers there with it). */
  async snatch(): Promise<void> {
    const { game, ip } = this;
    audio.squawk();
    await ip.flyTo(() => this.crownTop(), 0.8);
    this.grab(hatCopy(game));
    game.poly.setHat(false);
    this.ui.dialog.polyHat = false;
    audio.whoosh();
  }

  private duration(to: THREE.Vector3): number {
    const from = this.ip.root.getWorldPosition(new THREE.Vector3());
    return THREE.MathUtils.clamp(from.distanceTo(to) / SPEED, 1.2, 4.5);
  }

  /** How long Ip's flight from where he is now to perch i takes. */
  flightTime(i: number): number {
    return this.duration(this.perchPoint(i));
  }

  /** Ip flies (tail first, as always) with the hat to perch i. */
  async flyTo(i: number): Promise<void> {
    if (this.hat) this.grab(this.hat);
    audio.squawk();
    await this.ip.flyTo(() => this.perchPoint(i), this.duration(this.perchPoint(i)));
    this.placeAt(i);
  }

  /** Ip lets go of the hat; it sails across onto Poly's head. */
  async giveBack(): Promise<void> {
    const c = this.hat;
    if (!c) return;
    this.hat = null;
    this.game.scene.attach(c);
    await hatToHead(this.game, this.ui, c, 1.8, 2.5);
  }

  /** Ip flies back to Minusbart's shoulder. */
  async flyHome(): Promise<void> {
    const sh = this.hafen.minusbart.shoulder;
    const at = () => sh.getWorldPosition(new THREE.Vector3());
    audio.squawk();
    await this.ip.flyTo(at, this.duration(at()));
    this.home();
  }

  // ---------- camera ----------

  /**
   * Camera behind Poly's head (Poly standing at v, looking towards the last of `pts`), low enough – and if need be far
   * enough back – that his head and all of `pts` fit into the frame.
   */
  private overShoulder(v: P, pts: THREE.Vector3[]): { pos: THREE.Vector3; head: THREE.Vector3 } {
    const head = new THREE.Vector3(v.x, this.game.world.groundHeight(v.x, v.z) + 2.1, v.z);
    const t = pts[pts.length - 1];
    const dir = new THREE.Vector3(t.x - head.x, 0, t.z - head.z).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(this.game.cam.aspect < 1 ? 0.4 : 1.3);
    const pos = new THREE.Vector3();
    const toHead = new THREE.Vector3();
    const toPt = new THREE.Vector3();
    let back = 3.4;
    let up = 0.6;
    const place = () => {
      pos.copy(head).addScaledVector(dir, -back).add(side).addScaledVector(UP, up);
      toHead.copy(head).sub(pos).normalize();
      return Math.max(...pts.map((p) => toHead.angleTo(toPt.copy(p).sub(pos).normalize())));
    };
    while (place() > SPREAD && up > -0.9) up -= 0.1;
    while (place() > SPREAD && back < 14) back += 0.5;
    return { pos, head };
  }

  /** Looking from `pos` halfway between Poly's head and `p`. */
  private between(pos: THREE.Vector3, head: THREE.Vector3, p: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
    const a = head.clone().sub(pos).normalize();
    const b = p.clone().sub(pos).normalize();
    return out.copy(pos).addScaledVector(a.add(b).normalize(), pos.distanceTo(p));
  }

  /** Behind Poly where he stands to talk to Ip on perch i, looking up past his head at Ip. */
  perchShot(i: number): Shot {
    if (LANDING[i].talk) return this.landingShot(i);
    const ip = this.perchPoint(i).addScaledVector(UP, 0.35);
    const { pos, head } = this.overShoulder(PERCH_VIEWS[i], [ip]);
    return { pos, look: this.between(pos, head, ip) };
  }

  /** Close to perch j, on the side Ip faces when he sits there: the camera waits for him to land. */
  landingShot(j: number): Shot {
    const { d, s, h, lookY } = LANDING[j];
    const p = this.perchPoint(j).addScaledVector(UP, 0.35);
    const v = PERCH_VIEWS[j];
    const dir = new THREE.Vector3(v.x - p.x, 0, v.z - p.z).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const pos = p.clone().addScaledVector(dir, d).addScaledVector(side, s).addScaledVector(UP, h);
    pos.y = Math.max(pos.y, this.game.world.groundHeight(pos.x, pos.z) + 1);
    return { pos, look: p.addScaledVector(UP, lookY) };
  }

  /** From behind Poly (standing at `from`), the camera follows Ip flying off (along his arc) to `to`. */
  trackShot(from: P, to: THREE.Vector3): () => Shot {
    const start = this.ip.root.getWorldPosition(new THREE.Vector3());
    const apex = start.clone().lerp(to, 0.5);
    apex.y += Math.max(2, start.distanceTo(to) * 0.25);
    const { pos, head } = this.overShoulder(from, [start, apex, to.clone().addScaledVector(UP, 0.35)]);
    const ip = new THREE.Vector3();
    const look = new THREE.Vector3();
    return () => ({ pos, look: this.between(pos, head, this.ip.root.getWorldPosition(ip), look) });
  }

  /** Through the telescope at the lookout: onto Ip on the fort's flagpole, or the tower top with its flag (Poly and Pi are hidden). */
  spyglass(on: boolean, ipThere: boolean): void {
    const { game } = this;
    const cam = game.cam.camera;
    this.lensOn = on;
    game.poly.root.visible = !on;
    game.pi.root.visible = !on;
    if (!on) {
      cam.fov = 50;
      cam.updateProjectionMatrix();
      return;
    }
    const t = HAFEN_SPOTS.telescope;
    const target = this.perchPoint(1).addScaledVector(UP, ipThere ? 0.15 : -3.5);
    const pos = new THREE.Vector3(t.x, this.game.world.groundHeight(t.x, t.z) + 1.5, t.z);
    const dir = target.clone().sub(pos);
    const dist = dir.length() - SPY_EYE;
    dir.normalize();
    pos.addScaledVector(dir, SPY_EYE);
    const camUp = UP.clone().addScaledVector(dir, -dir.y).normalize();
    const tanLens = Math.tan(THREE.MathUtils.degToRad(ipThere ? SPY_IP : SPY_FORT));
    const look = new THREE.Vector3();
    // the lens shows the same angle on any screen (it shrinks with vmin in portrait); aim low so the target sits in its centre
    game.cam.setShot(() => {
      const tanHalf = tanLens / (LENS_R * Math.min(cam.aspect, 1));
      const fov = THREE.MathUtils.radToDeg(2 * Math.atan(tanHalf));
      if (this.lensOn && Math.abs(cam.fov - fov) > 0.01) {
        cam.fov = fov;
        cam.updateProjectionMatrix();
      }
      return { pos, look: look.copy(target).addScaledVector(camUp, -LENS_UP * tanHalf * dist) };
    }, true);
  }
}
