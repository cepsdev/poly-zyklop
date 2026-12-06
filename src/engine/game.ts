import * as THREE from 'three';
import { CameraRig } from './camera';
import { Input, type Tap } from './input';
import { Hotspots, type Hotspot } from './hotspots';
import { Player } from './player';
import { tasks, wait } from './tween';
import { World } from '../world/world';
import { Poly } from '../characters/poly';
import { Parrot } from '../characters/parrot';
import { tr } from '../i18n';

export type Mode = 'title' | 'explore' | 'busy';

export interface GameHooks {
  /** Mouse hover over a hotspot (desktop only). */
  hover(label: string | null, x: number, y: number): void;
  /** Proximity prompt for the keyboard / a tap. */
  prompt(label: string | null): void;
}

export const IS_TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam = new CameraRig();
  readonly input: Input;
  readonly hotspots = new Hotspots();
  readonly raycaster = new THREE.Raycaster();
  readonly world: World;
  readonly poly = new Poly();
  readonly player: Player;
  readonly pi: Parrot;
  mode: Mode = 'title';
  paused = false;
  time = 0;
  /** In-world puzzles (the number pier) take over taps while active. */
  tapHandler: ((tap: Tap) => void) | null = null;
  hooks: GameHooks = { hover: () => {}, prompt: () => {} };
  private updaters = new Set<(dt: number, t: number) => void>();
  private walkToken = 0;
  private busyDepth = 0;
  private last = performance.now();
  /** Longest simulated step per frame; slow frames beyond this make the game run in slow motion. */
  maxDt = 0.05;
  private marker: THREE.Mesh;
  private markerT = 1;
  private promptId: string | null = null;
  private hoverKey = '';
  /** Camera orbit behind the title screen (each chapter centres it on its island). */
  titleOrbit = { focus: new THREE.Vector3(2, 0, -6), radius: 62, height: 30 };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_TOUCH ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.input = new Input(canvas);

    this.world = new World(this.scene, { shadowSize: IS_TOUCH ? 1024 : 2048 });
    this.cam.ground = (x, z) => this.world.groundHeight(x, z);
    this.scene.add(this.hotspots.group);
    this.scene.add(this.poly.root);
    this.player = new Player(this.poly, this.world);
    this.pi = new Parrot(this.scene);
    this.scene.add(this.pi.root);
    const life = this.world.life;
    life.camera = this.cam.camera;
    life.poly = this.player.pos;
    life.birds = [this.world.hafen.ip.root, this.pi.root];

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.46, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#fff6c8', transparent: true, depthWrite: false }),
    );
    this.marker.visible = false;
    this.scene.add(this.marker);

    this.input.onTap = (t) => this.tap(t);
    this.input.onZoom = (f) => {
      if (this.mode === 'explore') this.cam.addZoom(f);
    };
    // a drag across the longer screen side turns the camera about once round Poly
    this.input.onDrag = (dx, dy) => {
      if (this.mode === 'explore' && !this.paused && !this.tapHandler) this.cam.orbit(-dx * 7, dy * 3);
    };
    this.input.pushKeys((e) => {
      if (this.mode !== 'explore' || this.paused) return false;
      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
        const h = this.nearbyHotspot();
        if (h) {
          void this.useHotspot(h);
          return true;
        }
      }
      return false;
    });

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.startTitle();
    requestAnimationFrame(this.frame);
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.cam.resize(w, h);
  }

  // ---------- modes ----------

  startTitle(): void {
    this.mode = 'title';
    this.player.controls = false;
    this.hooks.prompt(null);
    this.hooks.hover(null, 0, 0);
    this.cam.setShot(() => {
      const { focus, radius, height } = this.titleOrbit;
      const a = this.time * 0.035 + 0.6;
      const pos = new THREE.Vector3(focus.x + Math.sin(a) * radius, height, focus.z + Math.cos(a) * radius);
      return { pos, look: focus.clone() };
    }, true);
  }

  startExplore(): void {
    this.mode = 'explore';
    this.player.controls = true;
    this.cam.follow(this.player.pos);
  }

  /** Run a scripted sequence (dialogue, cutscene, puzzle). Player control is off meanwhile. */
  async run(script: () => Promise<void> | void): Promise<void> {
    this.busyDepth++;
    this.mode = 'busy';
    this.player.controls = false;
    this.player.cancel();
    this.hooks.prompt(null);
    this.promptId = null;
    this.hooks.hover(null, 0, 0);
    this.hoverKey = '';
    try {
      await script();
    } catch (e) {
      console.error(e);
    } finally {
      this.busyDepth--;
      if (this.busyDepth === 0 && this.mode === 'busy') {
        this.mode = 'explore';
        this.player.controls = true;
      }
    }
  }

  get busy(): boolean {
    return this.busyDepth > 0;
  }

  addUpdater(fn: (dt: number, t: number) => void): () => void {
    this.updaters.add(fn);
    return () => this.updaters.delete(fn);
  }

  // ---------- interaction ----------

  private tap(t: Tap): void {
    if (this.paused) return;
    if (this.tapHandler) {
      this.tapHandler(t);
      return;
    }
    if (this.mode !== 'explore') return;
    this.raycaster.setFromCamera(t.ndc, this.cam.camera);
    const h = this.hotspots.pick(this.raycaster);
    if (h) {
      void this.useHotspot(h);
      return;
    }
    const p = this.pickGround(t.ndc);
    if (!p) return;
    const w = this.world.nav.nearestWalkable(p.x, p.z, 4);
    if (!w) return;
    this.walkToken++;
    this.showMarker(w.x, w.z);
    void this.player.walkTo(w.x, w.z);
  }

  /** Walk to a hotspot (if needed) and use it. */
  async useHotspot(h: Hotspot): Promise<void> {
    const token = ++this.walkToken;
    const c = this.hotspots.center(h);
    const p = this.player.pos;
    const r = h.radius ?? 0.9;
    const dist = Math.hypot(p.x - c.x, p.z - c.z);
    let target = h.approach;
    if (!target && dist > r + 1.6) {
      const d = dist || 1;
      target = { x: c.x + ((p.x - c.x) / d) * (r + 0.9), z: c.z + ((p.z - c.z) / d) * (r + 0.9) };
    }
    if (target && Math.hypot(p.x - target.x, p.z - target.z) > 0.5) {
      const w = this.world.nav.nearestWalkable(target.x, target.z, 4);
      if (w) {
        this.showMarker(w.x, w.z);
        const ok = await this.player.walkTo(w.x, w.z);
        if (!ok || token !== this.walkToken || this.mode !== 'explore') return;
      }
    }
    if (this.mode !== 'explore') return;
    this.player.face(c.x, c.z);
    await this.run(async () => {
      await wait(0.2);
      await h.use();
    });
  }

  nearbyHotspot(): Hotspot | null {
    if (this.player.busyWalking) return null;
    return this.hotspots.nearest(this.player.pos.x, this.player.pos.z);
  }

  /** Point on the ground (or water surface) under the pointer. */
  pickGround(ndc: THREE.Vector2): THREE.Vector3 | null {
    this.raycaster.setFromCamera(ndc, this.cam.camera);
    const o = this.raycaster.ray.origin;
    const d = this.raycaster.ray.direction;
    if (d.y > -0.005) return null;
    const below = (t: number) => o.y + d.y * t <= Math.max(0, this.world.groundHeight(o.x + d.x * t, o.z + d.z * t));
    let prev = 0;
    for (let t = 0.5; t < 500; t += Math.max(0.3, t * 0.02)) {
      if (below(t)) {
        let lo = prev;
        let hi = t;
        for (let i = 0; i < 10; i++) {
          const m = (lo + hi) / 2;
          if (below(m)) hi = m;
          else lo = m;
        }
        return new THREE.Vector3(o.x + d.x * hi, o.y + d.y * hi, o.z + d.z * hi);
      }
      prev = t;
    }
    return null;
  }

  showMarker(x: number, z: number): void {
    this.marker.position.set(x, this.world.groundHeight(x, z) + 0.06, z);
    this.marker.visible = true;
    this.markerT = 0;
  }

  // ---------- frame loop ----------

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const dt = Math.min(this.maxDt, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (!this.paused) this.step(dt);
    this.renderer.render(this.scene, this.cam.camera);
  };

  private step(dt: number): void {
    this.time += dt;
    tasks.update(dt);
    const axis = this.mode === 'explore' ? this.input.axis() : { x: 0, y: 0 };
    if (axis.x !== 0 || axis.y !== 0) this.walkToken++;
    if (this.mode === 'explore') {
      const k = this.input.keys;
      const turn = (k.has('Comma') ? 1 : 0) - (k.has('Period') ? 1 : 0);
      if (turn !== 0) this.cam.orbit(turn * 1.8 * dt, 0);
    }
    this.player.update(dt, axis, this.cam.yaw());
    this.poly.update(dt, this.time);
    this.pi.update(dt, this.time);
    for (const f of this.updaters) f(dt, this.time);
    this.cam.update(dt);
    const focus = this.mode === 'title' ? this.titleOrbit.focus : this.player.pos;
    this.world.life.calm = this.mode === 'busy';
    this.world.update(dt, this.time, focus, this.cam.camera.position, this.mode !== 'title' && !this.cam.framed);
    this.hotspots.update(this.time);

    if (this.marker.visible) {
      this.markerT += dt;
      const k = this.markerT / 0.7;
      this.marker.scale.setScalar(1.3 - 0.5 * k);
      (this.marker.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k);
      if (k >= 1) this.marker.visible = false;
    }

    if (this.mode === 'explore') {
      const h = this.nearbyHotspot();
      const id = h ? `${h.id}:${tr(typeof h.label === 'function' ? h.label() : h.label)}` : null;
      if (id !== this.promptId) {
        this.promptId = id;
        this.hooks.prompt(h ? tr(typeof h.label === 'function' ? h.label() : h.label) : null);
      }
      this.updateHover();
    }
  }

  private updateHover(): void {
    const inp = this.input;
    if (inp.lastPointerType !== 'mouse' || !inp.pointerInside) {
      if (this.hoverKey) {
        this.hoverKey = '';
        this.hooks.hover(null, 0, 0);
        this.renderer.domElement.style.cursor = '';
      }
      return;
    }
    this.raycaster.setFromCamera(inp.pointer, this.cam.camera);
    const h = this.hotspots.pick(this.raycaster);
    const label = h ? tr(typeof h.label === 'function' ? h.label() : h.label) : null;
    const x = ((inp.pointer.x + 1) / 2) * window.innerWidth;
    const y = ((1 - inp.pointer.y) / 2) * window.innerHeight;
    const key = label ? `${label}@${Math.round(x)},${Math.round(y)}` : '';
    if (key === this.hoverKey) return;
    this.hoverKey = key;
    this.hooks.hover(label, x, y);
    this.renderer.domElement.style.cursor = label ? 'pointer' : '';
  }

  /** Pause updates (menu open). Rendering continues. */
  setPaused(p: boolean): void {
    this.paused = p;
    if (p) this.input.keys.clear();
  }
}
