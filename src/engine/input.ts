import * as THREE from 'three';

export interface Tap {
  clientX: number;
  clientY: number;
  ndc: THREE.Vector2;
}

type KeyHandler = (e: KeyboardEvent) => boolean | void;

interface Down {
  x: number;
  y: number;
  t: number;
  /** Latest position. */
  lx: number;
  ly: number;
  /** Moved too far for a tap: turns the camera instead. */
  drag: boolean;
  /** Was part of a two-finger pinch: neither a tap nor a drag any more. */
  pinch: boolean;
}

/** Pointer (mouse/touch/pen) and keyboard input with a handler stack for modal UI. */
export class Input {
  readonly keys = new Set<string>();
  readonly pointer = new THREE.Vector2(9, 9);
  pointerInside = false;
  lastPointerType = 'mouse';
  onTap: ((t: Tap) => void) | null = null;
  onZoom: ((factor: number) => void) | null = null;
  /** Mouse or one-finger drag, in fractions of the longer screen side. */
  onDrag: ((dx: number, dy: number) => void) | null = null;
  private keyStack: KeyHandler[] = [];
  private downs = new Map<number, Down>();
  private pinchDist = 0;

  constructor(private el: HTMLElement) {
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancel);
    el.addEventListener('pointerleave', () => (this.pointerInside = false));
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.onZoom?.(e.deltaY > 0 ? 1.08 : 1 / 1.08);
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  /** Topmost handler gets keys first; return true to consume. */
  pushKeys(h: KeyHandler): () => void {
    this.keyStack.push(h);
    return () => {
      const i = this.keyStack.lastIndexOf(h);
      if (i >= 0) this.keyStack.splice(i, 1);
    };
  }

  /** WASD / arrow keys as a vector (x = right, y = forward). */
  axis(): { x: number; y: number } {
    const k = this.keys;
    let x = 0;
    let y = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    const len = Math.hypot(x, y);
    return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
  }

  private setPointer(e: PointerEvent): void {
    const r = this.el.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private down = (e: PointerEvent): void => {
    this.lastPointerType = e.pointerType;
    this.downs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), lx: e.clientX, ly: e.clientY, drag: false, pinch: false });
    if (this.downs.size > 1) for (const d of this.downs.values()) d.pinch = true;
    if (this.downs.size === 2) this.pinchDist = this.currentPinch();
    // keep getting the moves of a drag that wanders over the HUD
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      // pointer already gone
    }
    this.setPointer(e);
  };

  private move = (e: PointerEvent): void => {
    this.lastPointerType = e.pointerType;
    this.pointerInside = true;
    this.setPointer(e);
    const d = this.downs.get(e.pointerId);
    if (!d) return;
    const dx = e.clientX - d.lx;
    const dy = e.clientY - d.ly;
    d.lx = e.clientX;
    d.ly = e.clientY;
    if (this.downs.size === 2) {
      const dist = this.currentPinch();
      if (this.pinchDist > 0 && dist > 0) this.onZoom?.(this.pinchDist / dist);
      this.pinchDist = dist;
    } else if (this.downs.size === 1 && !d.pinch) {
      if (d.drag) {
        const s = Math.max(this.el.clientWidth, this.el.clientHeight, 1);
        this.onDrag?.(dx / s, dy / s);
      } else if (Math.hypot(e.clientX - d.x, e.clientY - d.y) >= (e.pointerType === 'mouse' ? 8 : 14)) {
        d.drag = true;
      }
    }
  };

  private currentPinch(): number {
    const pts = [...this.downs.values()];
    return pts.length === 2 ? Math.hypot(pts[0].lx - pts[1].lx, pts[0].ly - pts[1].ly) : 0;
  }

  private up = (e: PointerEvent): void => {
    const d = this.downs.get(e.pointerId);
    this.downs.delete(e.pointerId);
    if (!d || d.pinch || d.drag) return;
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (moved < 14 && performance.now() - d.t < 700 && e.button === 0) {
      this.setPointer(e);
      this.onTap?.({ clientX: e.clientX, clientY: e.clientY, ndc: this.pointer.clone() });
    }
  };

  private cancel = (e: PointerEvent): void => {
    this.downs.delete(e.pointerId);
  };

  private keydown = (e: KeyboardEvent): void => {
    if (e.repeat && !e.code.startsWith('Arrow') && !['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    for (let i = this.keyStack.length - 1; i >= 0; i--) {
      if (this.keyStack[i](e) === true) {
        e.preventDefault();
        return;
      }
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    this.keys.add(e.code);
  };
}
