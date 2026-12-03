import * as THREE from 'three';
import { loc } from '../loc';
import { audio } from '../audio';
import { tr, UI as T } from '../i18n';
import type { Rng } from '../math/rng';
import { fmt } from '../math/integers';
import {
  PIER_MAX,
  PIER_MIN,
  PIER_ROUNDS,
  genPierTask,
  pierAccepts,
  pierHints,
  pierInstruction,
  pierMistake,
  pierSolutionText,
  pierSolutions,
  pierStart,
  pierSuccessText,
  type PierTask,
} from '../math/pier';
import { PIER } from '../world/pier';
import { TaskCard } from '../ui/panel';
import { button, el } from '../ui/dom';
import { wait } from '../engine/tween';
import {
  CONTINUE,
  NEW_VARIANT,
  OFFER_SOLUTION,
  PiHint,
  SHOW_SOLUTION,
  TaskTracker,
  activePuzzle,
  goldToast,
  leaveButton,
  waitContinue,
  type PuzzleCtx,
  type PuzzleResult,
} from './common';

export interface PierOpts {
  rng: Rng;
  startRound?: number;
  /** Opa Tortuga's mini lessons before some rounds (dialogue). */
  lesson?: (round: number) => Promise<void>;
  /** Called after each finished round with the round to resume at (for saving). */
  onProgress?: (nextRound: number) => void;
}

type Outcome = 'solved' | 'solution' | 'left';

const clampPlank = (v: number) => Math.max(PIER_MIN, Math.min(PIER_MAX, v));

/** Opa Tortuga's number pier: Poly walks on the number line itself. */
export function runPierPuzzle(ctx: PuzzleCtx, opts: PierOpts): Promise<PuzzleResult> {
  return new PierPuzzle(ctx, opts).run();
}

class PierPuzzle {
  private card: TaskCard;
  private hint: PiHint;
  private buttons = el('div', 'pier-buttons');
  private hereBtn: HTMLButtonElement;
  private stepBtns: HTMLButtonElement[];
  private piBtn: HTMLButtonElement;
  private contBtn: HTMLButtonElement;
  private leaveBtn: HTMLButtonElement;
  private dest = 0;
  private task: PierTask | null = null;
  private tracker: TaskTracker | null = null;
  private accepting = false;
  private resolveTask: ((o: Outcome) => void) | null = null;
  private lastCur: number | null = null;
  private offKeys = () => {};
  private offUpdater = () => {};

  constructor(
    private ctx: PuzzleCtx,
    private opts: PierOpts,
  ) {
    const { ui } = ctx;
    this.card = new TaskCard(ui.root, loc('Opa Tortugas Zahlensteg', 'Grandpa Tortuga’s Number Pier'));
    this.leaveBtn = leaveButton(() => this.leave());
    this.card.el.querySelector('.row')!.append(this.leaveBtn);
    this.hint = new PiHint(ui.portraits.pi);
    this.card.el.append(this.hint.el);

    this.piBtn = button(null, () => this.askPi(), 'btn ghost icon-btn', `<img src="${ui.portraits.pi}" alt="Pi">`);
    this.piBtn.title = tr(T.askPi) + ' (H)';
    const left = button('◀', () => this.step(-1), 'btn step-btn');
    const right = button('▶', () => this.step(1), 'btn step-btn');
    this.stepBtns = [left, right];
    this.hereBtn = button(() => `${tr(T.here)}  ${fmt(this.dest)}`, () => void this.confirm(), 'btn primary here-btn');
    this.contBtn = button(CONTINUE, () => {}, 'btn primary hidden');
    this.buttons.append(this.piBtn, left, this.hereBtn, right, this.contBtn);
    this.setUiVisible(false);
    ui.root.append(this.buttons);
  }

  private get pier() {
    return this.ctx.game.world.pier;
  }

  async run(): Promise<PuzzleResult> {
    const { game, ui } = this.ctx;
    ui.hud.setVisible(false);
    const center = new THREE.Vector3(0, PIER.deckY, PIER.z + 1.2);
    game.cam.setShot(() => game.cam.fitWidth(center, 23.5, 40, 12), false, 1.8);
    if (!(await game.player.walkTo(0, PIER.z, 6))) game.player.teleport(0, PIER.z);
    game.player.faceAngle(0);
    this.dest = 0;

    this.offKeys = game.input.pushKeys((e) => this.onKey(e));
    game.tapHandler = (tap) => this.onTap(tap.ndc);
    this.offUpdater = game.addUpdater(() => this.track());
    activePuzzle.askPi = () => this.askPi();

    const total = PIER_ROUNDS.length;
    let round = this.opts.startRound ?? 0;
    for (; round < total; round++) {
      if (this.opts.lesson) {
        this.setUiVisible(false);
        await this.opts.lesson(round);
      }
      this.setUiVisible(true);
      this.card.setRound(round, total);
      const { kind, variant } = PIER_ROUNDS[round];
      let res = await this.play(genPierTask(this.opts.rng, kind, variant), false);
      if (res === 'solution') res = await this.play(genPierTask(this.opts.rng, kind, variant), true);
      if (res === 'left') break;
      this.opts.onProgress?.(round + 1);
    }
    this.cleanup();
    return { done: round >= total, round };
  }

  private setUiVisible(on: boolean): void {
    this.card.el.classList.toggle('hidden', !on);
    this.buttons.classList.toggle('hidden', !on);
  }

  private setMode(mode: 'play' | 'wait' | 'solution'): void {
    const play = mode === 'play';
    this.stepBtns.forEach((b) => (b.disabled = !play));
    this.hereBtn.disabled = !play;
    this.piBtn.disabled = !play;
    this.leaveBtn.disabled = !play;
    this.hereBtn.classList.toggle('hidden', mode === 'solution');
    this.stepBtns.forEach((b) => b.classList.toggle('hidden', mode === 'solution'));
  }

  private play(task: PierTask, isVariant: boolean): Promise<Outcome> {
    this.task = task;
    this.tracker = new TaskTracker(pierHints(task));
    this.hint.hide();
    this.pier.clearMarks();
    this.pier.hideArc();
    this.pier.setStart(pierStart(task));
    this.card.setTask(pierInstruction(task));
    this.card.status(isVariant ? NEW_VARIANT : null);
    this.setMode('wait');
    return new Promise<Outcome>((resolve) => {
      this.resolveTask = resolve;
      void this.walkTo(pierStart(task) ?? 0, 7).then(() => {
        if (this.resolveTask !== resolve) return;
        this.accepting = true;
        this.setMode('play');
      });
    });
  }

  private finish(o: Outcome): void {
    this.accepting = false;
    const r = this.resolveTask;
    this.resolveTask = null;
    r?.(o);
  }

  private async walkTo(v: number, speed: number): Promise<void> {
    const { player } = this.ctx.game;
    this.dest = clampPlank(v);
    this.refreshHere();
    if (Math.abs(player.pos.x - this.dest) < 0.02 && Math.abs(player.pos.z - PIER.z) < 0.05) {
      player.faceAngle(0);
      return;
    }
    const arrived = await player.walkPath([{ x: this.dest, z: PIER.z }], speed);
    if (arrived) player.faceAngle(0);
  }

  private refreshHere(): void {
    this.hereBtn.textContent = `${tr(T.here)}  ${fmt(this.dest)}`;
  }

  private step(d: number): void {
    if (!this.accepting) return;
    const next = clampPlank(this.dest + d);
    if (next === this.dest) return;
    void this.walkTo(next, 5.5);
  }

  private onTap(ndc: THREE.Vector2): void {
    if (!this.accepting) return;
    const { game } = this.ctx;
    game.raycaster.setFromCamera(ndc, game.cam.camera);
    const hits = game.raycaster.intersectObjects(this.pier.plankMeshes(), false);
    let v = hits.length ? this.pier.plankFromObject(hits[0].object) : null;
    if (v === null) {
      const ray = game.raycaster.ray;
      if (Math.abs(ray.direction.y) > 1e-4) {
        const t = (PIER.deckY - ray.origin.y) / ray.direction.y;
        const p = ray.at(t, new THREE.Vector3());
        if (t > 0 && Math.abs(p.z - PIER.z) < 3 && p.x > PIER_MIN - 1.5 && p.x < PIER_MAX + 1.5) v = this.pier.plankAtX(p.x);
      }
    }
    if (v !== null && v !== this.dest) {
      game.showMarker(v, PIER.z);
      void this.walkTo(v, 5.5);
    }
  }

  private onKey(e: KeyboardEvent): boolean {
    if (this.ctx.ui.dialog.open || this.ctx.ui.modals.open) return false;
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        this.step(-1);
        return true;
      case 'ArrowRight':
      case 'KeyD':
        this.step(1);
        return true;
      case 'Space':
      case 'Enter':
      case 'NumpadEnter':
      case 'KeyE':
        void this.confirm();
        return true;
    }
    return false;
  }

  /** Soft highlight under Poly's feet. */
  private track(): void {
    const p = this.ctx.game.player.pos;
    const cur = Math.abs(p.z - PIER.z) < 1 ? clampPlank(Math.round(p.x)) : null;
    if (cur !== this.lastCur) {
      this.lastCur = cur;
      this.pier.setCurrent(cur);
    }
  }

  private async confirm(): Promise<void> {
    if (!this.accepting || !this.task || !this.tracker) return;
    const { game, ui } = this.ctx;
    this.accepting = false;
    this.setMode('wait');
    while (game.player.busyWalking) await wait(0.05);
    const x = this.dest;
    const task = this.task;
    const tracker = this.tracker;
    if (pierAccepts(task, x)) {
      audio.correct();
      void this.pier.flash(x, '#56d364', 3);
      void game.poly.celebrate();
      this.hint.hide();
      this.card.status(pierSuccessText(task, x), 'ok');
      goldToast(ui, tracker.solved());
      await wait(2.2);
      this.finish('solved');
      return;
    }
    audio.wrong();
    void this.pier.flash(x, '#ff5a4a', 2);
    void game.poly.headshake();
    this.card.status(pierMistake(task, x), 'bad');
    const r = tracker.wrong();
    if (r.kind === 'hint') {
      this.hint.show(r.text);
      await wait(0.5);
      this.accepting = true;
      this.setMode('play');
    } else await this.showSolution();
  }

  private askPi(): void {
    if (!this.accepting || !this.tracker) return;
    const h = this.tracker.ask();
    if (h) this.hint.show(h);
    else
      this.hint.show(OFFER_SOLUTION, {
        action: {
          label: SHOW_SOLUTION,
          onClick: () => {
            if (!this.accepting) return;
            this.accepting = false;
            void this.showSolution();
          },
        },
      });
  }

  /** Worked solution: arc on the planks, Poly walks it, then the player continues. */
  private async showSolution(): Promise<void> {
    const task = this.task!;
    const tracker = this.tracker!;
    tracker.solutionShown = true;
    this.accepting = false;
    this.setMode('solution');
    this.hint.show(loc('Schau, so geht es:', 'Look, this is how it works:'));
    this.card.status(pierSolutionText(task));
    const sols = pierSolutions(task);
    const ans = task.kind === 'abs' ? Math.max(...sols) : sols[0];
    const from = pierStart(task) ?? 0;
    await this.walkTo(from, 6);
    if (task.kind === 'opposite') {
      this.pier.mark(task.of, '#ffd34d');
      await this.pier.showArc(0, task.of, 1.0);
      await wait(0.6);
    }
    if (task.kind === 'abs') this.pier.mark(-task.abs, '#56d364');
    await this.pier.showArc(from, ans, 1.3);
    await this.walkTo(ans, 2.6);
    void this.pier.flash(ans, '#56d364', 3);
    audio.correct();
    await waitContinue(this.ctx, this.contBtn);
    this.pier.hideArc();
    this.pier.clearMarks();
    goldToast(this.ctx.ui, tracker.solved());
    this.finish('solution');
  }

  private leave(): void {
    if (!this.accepting) return;
    this.ctx.game.player.cancel();
    this.finish('left');
  }

  private cleanup(): void {
    const { game, ui } = this.ctx;
    this.offKeys();
    this.offUpdater();
    game.tapHandler = null;
    activePuzzle.askPi = null;
    this.card.close();
    this.buttons.remove();
    this.pier.setCurrent(null);
    this.pier.setStart(null);
    this.pier.clearMarks();
    this.pier.hideArc();
    ui.hud.setVisible(true);
  }
}
