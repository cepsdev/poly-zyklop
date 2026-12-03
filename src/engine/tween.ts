export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  in: (t: number) => t * t * t,
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  sine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
};

/** A per-frame job; return true when finished. */
type Task = (dt: number) => boolean | void;

class TaskList {
  private list: Task[] = [];

  add(t: Task): () => void {
    this.list.push(t);
    return () => {
      const i = this.list.indexOf(t);
      if (i >= 0) this.list.splice(i, 1);
    };
  }

  update(dt: number): void {
    const current = this.list.slice();
    for (const t of current) {
      if (t(dt) === true) {
        const i = this.list.indexOf(t);
        if (i >= 0) this.list.splice(i, 1);
      }
    }
  }
}

/** Global task list, advanced by the game loop (and paused with it). */
export const tasks = new TaskList();

export function tween(duration: number, fn: (k: number) => void, e: Ease = ease.inOut): Promise<void> {
  return new Promise((resolve) => {
    let t = 0;
    fn(e(0));
    tasks.add((dt) => {
      t += dt;
      const k = duration <= 0 ? 1 : Math.min(1, t / duration);
      fn(e(k));
      if (k >= 1) {
        resolve();
        return true;
      }
      return false;
    });
  });
}

/** Game-time wait (stops while the game is paused). */
export function wait(seconds: number): Promise<void> {
  return tween(seconds, () => {}, ease.linear);
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Frame-rate independent exponential smoothing. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  return current + wrapAngle(target - current) * (1 - Math.exp(-lambda * dt));
}
