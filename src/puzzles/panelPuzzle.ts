import { loc, type Loc } from '../loc';
import { audio } from '../audio';
import { tr, UI as T } from '../i18n';
import { Panel } from '../ui/panel';
import { clear, setText, type Text } from '../ui/dom';
import { wait } from '../engine/tween';
import {
  CONTINUE,
  NEW_VARIANT,
  OFFER_SOLUTION,
  PRAISE,
  PiHint,
  SHOW_SOLUTION,
  TaskTracker,
  activePuzzle,
  goldToast,
  leaveButton,
  waitContinue,
  type HintContent,
  type PuzzleCtx,
  type PuzzleResult,
} from './common';

export type EvalResult =
  /** Not a real attempt (e.g. not all fields filled in). */
  | { kind: 'incomplete'; msg: Text }
  /** Partly right, the task continues (e.g. "now find a counterexample"); `step`: a new step with its own hints begins. */
  | { kind: 'progress'; msg: Text; step?: boolean }
  | { kind: 'ok'; msg?: Text; explain?: HintContent }
  /** instant: skip the hint ladder and show the solution right away (yes/no questions). */
  | { kind: 'wrong'; msg: Text; instant?: boolean };

export interface TaskApi {
  /** For tasks that are checked right on selection. */
  submit(): void;
  readonly accepting: boolean;
  /** Hides Pi's hint (when Pi says something else in the task's own bubbles). */
  hideHint(): void;
}

export interface PanelTask {
  /** Instruction (supports *bold*). */
  task: Text;
  /** Two hints, built when shown so they can refer to the current state. */
  hints: (() => HintContent)[];
  mount(content: HTMLElement, api: TaskApi): void;
  evaluate(): EvalResult | Promise<EvalResult>;
  /** Puts the solution into the widget and explains it. */
  solve(): HintContent | Promise<HintContent>;
  key?(e: KeyboardEvent): boolean;
  checkLabel?: Text;
  /** No Check button (answers are checked on tap); read again after each progress step, so it may be a getter. */
  hideCheck?: boolean;
  /** Where Pi's hint bubble goes (default: below the content), e.g. a side column next to a tall picture. */
  hintSlot?: HTMLElement;
  /** A short demo before the player's turn (controls disabled), e.g. a mentor shows something in the widget. Not for variants. */
  intro?(): Promise<void>;
  setEnabled?(on: boolean): void;
  dispose?(): void;
}

export interface PanelRound {
  make(variant: boolean): PanelTask;
  /** Dialogue before the round (panel hidden). */
  before?(): Promise<void>;
  /** Scene after the round, e.g. the raft sails on (panel hidden). */
  after?(): Promise<void>;
  /** New variants after shown solutions until the round is solved (a duel only ends when it is won). */
  untilSolved?: boolean;
}

export interface PanelPuzzleOpts {
  title: Loc;
  width?: number;
  rounds: PanelRound[];
  startRound?: number;
  /** Stop before this round (default: all rounds), e.g. one round per visit; `done` then means this round was reached. */
  endRound?: number;
  /** One or more classes for the panel box, separated by spaces. */
  className?: string;
  /** Called after each finished round with the round to resume at (for saving). */
  onProgress?: (nextRound: number) => void;
}

type Outcome = 'solved' | 'solution' | 'left';

const praise = (): Loc => PRAISE[Math.floor(Math.random() * PRAISE.length)];

function prefixed(prefix: Loc, t: Text): Text {
  return () => `${tr(prefix)} ${typeof t === 'function' ? t() : tr(t)}`;
}

export function runPanelPuzzle(ctx: PuzzleCtx, opts: PanelPuzzleOpts): Promise<PuzzleResult> {
  return new PanelPuzzle(ctx, opts).run();
}

class PanelPuzzle {
  private panel: Panel;
  private hint: PiHint;
  private piBtn: HTMLButtonElement;
  private checkBtn: HTMLButtonElement;
  private contBtn: HTMLButtonElement;
  private leaveBtn: HTMLButtonElement;
  private task: PanelTask | null = null;
  private tracker: TaskTracker<() => HintContent> | null = null;
  private accepting = false;
  private resolveTask: ((o: Outcome) => void) | null = null;
  private offKeys = () => {};

  constructor(
    private ctx: PuzzleCtx,
    private opts: PanelPuzzleOpts,
  ) {
    const { ui } = ctx;
    this.panel = new Panel(ui.root, opts.title, { width: opts.width });
    if (opts.className) this.panel.box.classList.add(...opts.className.split(' '));
    this.leaveBtn = leaveButton(() => this.leave());
    this.panel.box.querySelector('.panel-head')!.append(this.leaveBtn);
    this.hint = new PiHint(ui.portraits.pi);
    this.panel.body.append(this.hint.el);
    this.piBtn = this.panel.addPiButton(ui.portraits.pi, () => this.askPi());
    this.piBtn.title = tr(T.askPi) + ' (H)';
    this.panel.foot.prepend(this.piBtn);
    this.checkBtn = this.panel.addButton(T.check, () => void this.check(), 'btn primary');
    this.contBtn = this.panel.addButton(CONTINUE, () => {}, 'btn primary hidden');
    this.panel.setVisible(false);
  }

  async run(): Promise<PuzzleResult> {
    const { ui, game } = this.ctx;
    ui.hud.setVisible(false);
    this.offKeys = game.input.pushKeys((e) => this.onKey(e));
    activePuzzle.askPi = () => this.askPi();
    const rounds = this.opts.rounds;
    const end = Math.min(this.opts.endRound ?? rounds.length, rounds.length);
    let r = this.opts.startRound ?? 0;
    for (; r < end; r++) {
      const round = rounds[r];
      if (round.before) {
        this.panel.setVisible(false);
        await round.before();
      }
      this.panel.setRound(r, rounds.length);
      this.panel.setVisible(true);
      let res = await this.play(round.make(false), false);
      if (res === 'solution') res = await this.play(round.make(true), true);
      while (res === 'solution' && round.untilSolved) res = await this.play(round.make(true), true);
      if (res === 'left') break;
      if (round.after) {
        this.panel.setVisible(false);
        await round.after();
      }
      this.opts.onProgress?.(r + 1);
    }
    this.cleanup();
    return { done: r >= end, round: r };
  }

  private async play(task: PanelTask, isVariant: boolean): Promise<Outcome> {
    this.task?.dispose?.();
    this.task = task;
    this.tracker = new TaskTracker(task.hints);
    this.hint.hide();
    // the previous task may have put the hint bubble into its own layout
    this.panel.body.append(this.hint.el);
    clear(this.panel.content);
    this.panel.setTask(task.task);
    this.panel.feedback(isVariant ? NEW_VARIANT : null, 'info');
    setText(this.checkBtn, task.checkLabel ?? T.check);
    const self = this;
    task.mount(this.panel.content, {
      submit: () => void self.check(),
      hideHint: () => self.hint.hide(),
      get accepting() {
        return self.accepting;
      },
    });
    if (task.hintSlot) task.hintSlot.append(this.hint.el);
    this.panel.body.scrollTop = 0;
    const outcome = new Promise<Outcome>((resolve) => (this.resolveTask = resolve));
    if (task.intro && !isVariant) {
      this.setBusy(true);
      this.checkBtn.classList.add('hidden');
      await task.intro();
    }
    this.checkBtn.classList.toggle('hidden', !!task.hideCheck);
    this.setBusy(false);
    return outcome;
  }

  private setBusy(busy: boolean): void {
    this.accepting = !busy;
    this.checkBtn.disabled = busy;
    this.piBtn.disabled = busy;
    this.leaveBtn.disabled = busy;
    this.task?.setEnabled?.(!busy);
  }

  private finish(o: Outcome): void {
    this.setBusy(true);
    const r = this.resolveTask;
    this.resolveTask = null;
    r?.(o);
  }

  private async check(): Promise<void> {
    if (!this.accepting || !this.task || !this.tracker) return;
    const task = this.task;
    const tracker = this.tracker;
    this.setBusy(true);
    // a stale message must not stay up while the evaluation animates (a cannon shot)
    this.panel.feedback(null, 'info');
    const r = await task.evaluate();
    if (this.task !== task) return;
    switch (r.kind) {
      case 'incomplete':
        this.panel.feedback(r.msg, 'info');
        this.setBusy(false);
        return;
      case 'progress':
        audio.correct();
        if (r.step) tracker.nextStep();
        this.hint.hide();
        // the next step may be answered differently (a tap instead of the Check button)
        this.checkBtn.classList.toggle('hidden', !!task.hideCheck);
        this.panel.feedback(r.msg, 'ok');
        this.setBusy(false);
        return;
      case 'ok':
        audio.correct();
        this.panel.feedback(r.msg ?? praise(), 'ok');
        goldToast(this.ctx.ui, tracker.solved());
        if (r.explain) {
          this.hint.showContent(r.explain);
          this.checkBtn.classList.add('hidden');
          await waitContinue(this.ctx, this.contBtn);
        } else {
          this.hint.hide();
          await wait(1.6);
        }
        this.finish('solved');
        return;
      case 'wrong': {
        audio.wrong();
        this.panel.feedback(r.msg, 'bad');
        if (r.instant) {
          await this.showSolution();
          return;
        }
        const w = tracker.wrong();
        if (w.kind === 'hint') {
          this.hint.showContent(w.text());
          this.setBusy(false);
        } else await this.showSolution();
      }
    }
  }

  private askPi(): void {
    if (!this.accepting || !this.tracker) return;
    const h = this.tracker.ask();
    if (h) this.hint.showContent(h());
    else
      this.hint.show(OFFER_SOLUTION, {
        action: {
          label: SHOW_SOLUTION,
          onClick: () => {
            if (this.accepting) void this.showSolution();
          },
        },
      });
  }

  private async showSolution(): Promise<void> {
    const task = this.task!;
    const tracker = this.tracker!;
    tracker.solutionShown = true;
    this.setBusy(true);
    this.hint.hide();
    const s = await task.solve();
    if (this.task !== task) return;
    this.hint.show(prefixed(loc('*So geht es:*', '*This is how it works:*'), s.text), { svg: s.svg });
    this.checkBtn.classList.add('hidden');
    await waitContinue(this.ctx, this.contBtn);
    goldToast(this.ctx.ui, tracker.solved());
    this.finish('solution');
  }

  private leave(): void {
    if (!this.accepting) return;
    this.finish('left');
  }

  private onKey(e: KeyboardEvent): boolean {
    const { ui } = this.ctx;
    if (ui.dialog.open || ui.modals.open || !this.accepting || !this.task) return false;
    if (this.task.key?.(e)) return true;
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !this.task.hideCheck) {
      void this.check();
      return true;
    }
    return false;
  }

  private cleanup(): void {
    this.task?.dispose?.();
    this.task = null;
    this.offKeys();
    activePuzzle.askPi = null;
    this.panel.close();
    this.ctx.ui.hud.setVisible(true);
  }
}
