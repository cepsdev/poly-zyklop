import { joinLoc, loc } from '../loc';
import { audio } from '../audio';
import { onLangChange, tr } from '../i18n';
import { wait } from '../engine/tween';
import type { Rng } from '../math/rng';
import { fmt } from '../math/integers';
import {
  PROPHECIES,
  WHEEL_MAX,
  WHEEL_MIN,
  checkCounter,
  domainOf,
  findCounter,
  isEasyProphecy,
  pickProphecies,
  type Prophecy,
} from '../math/prophecy';
import { button, el, markup, nbspMath, numHtml, termHtml } from '../ui/dom';
import type { HintContent, PuzzleCtx, PuzzleResult } from './common';
import { Mentors } from './mentors';
import { runPanelPuzzle, type EvalResult, type PanelRound, type PanelTask, type TaskApi } from './panelPuzzle';

export interface ProphecyOpts {
  rng: Rng;
  startRound?: number;
  onProgress?: (nextRound: number) => void;
  /** Scenes before/after a round (panel hidden). */
  before?: (round: number) => Promise<void>;
  after?: (round: number) => Promise<void>;
}

/** Madame Oktavia's prophecies: claims about all numbers – disprove them with a counterexample or confirm them. */
export function runProphecyPuzzle(ctx: PuzzleCtx, opts: ProphecyOpts): Promise<PuzzleResult> {
  const { rng, before, after } = opts;
  const mentors = new Mentors(ctx, 'oktavia');
  const picks = pickProphecies(rng);
  const used = new Set(picks);
  /** After the worked solution: another prophecy that is just as true (or false) and just as easy. */
  const variant = (r: number): Prophecy => {
    const orig = picks[r];
    const free = PROPHECIES.map((_, i) => i).filter((i) => !used.has(i) && PROPHECIES[i].truth === PROPHECIES[orig].truth);
    const like = free.filter((i) => isEasyProphecy(i) === isEasyProphecy(orig));
    const pool = like.length ? like : free;
    const i = pool.length ? rng.pick(pool) : orig;
    used.add(i);
    return PROPHECIES[i];
  };
  const rounds: PanelRound[] = picks.map((i, r) => ({
    make: (isVariant) => new ProphecyTask(mentors, ctx.ui.portraits.oktavia, isVariant ? variant(r) : PROPHECIES[i], r === 0 && !isVariant),
    before: before && (() => before(r)),
    after: after && (() => after(r)),
  }));
  return runPanelPuzzle(ctx, {
    title: loc('Madame Oktavias Weissagungen', 'Madame Oktavia’s Prophecies'),
    width: 880,
    className: 'prophecy-panel',
    rounds,
    startRound: opts.startRound,
    onProgress: opts.onProgress,
  });
}

const SPAN = WHEEL_MAX - WHEEL_MIN + 1;
const wrap = (v: number): number => ((((v - WHEEL_MIN) % SPAN) + SPAN) % SPAN) + WHEEL_MIN;
const clamp = (v: number): number => Math.max(WHEEL_MIN, Math.min(WHEEL_MAX, v));
const vkey = (v: readonly number[]): string => v.join(',');

/** "a = 3, b = −2" */
const assign = (p: Prophecy, v: readonly number[]): string => p.vars.map((x, i) => `${x} = ${fmt(v[i])}`).join(', ');

/** "a − b = 7 − 3 = 4" → "a − b = 7 − 3 = ?": the ball shows the result only when the player commits. */
const hideResult = (line: string): string => `${line.split(' = ').slice(0, 2).join(' = ')} = ?`;

/** A formula or calculation as HTML: coloured numbers, italic variables, a soft "?". */
const math = (s: string): string =>
  termHtml(nbspMath(s))
    .replace(/\b([abc])\b/g, '<i>$1</i>')
    .replace(/\?/g, '<span class="q">?</span>');

type Choice = 'counter' | 'always';

/**
 * One prophecy: the claim with its formula, number wheels for a test case and Oktavia's crystal ball.
 * The ball works out the player's numbers only when they claim a counterexample – they have to calculate first.
 */
class ProphecyTask implements PanelTask {
  readonly task = loc(
    'Stimmt Madame Oktavias Weissagung für *alle* Zahlen? Stell an den Rädern Zahlen ein und rechne nach. Findest du ein *Gegenbeispiel*, ist sie widerlegt.',
    'Is Madame Oktavia’s prophecy true for *all* numbers? Set numbers on the wheels and work it out. If you find a *counterexample*, it is disproved.',
  );
  readonly hideCheck = true;
  readonly hints: (() => HintContent)[] = [() => this.idea(), () => this.tip()];
  private readonly vals: number[];
  /** Number sets the crystal ball has already worked out (Oktavia's vision from the start). */
  private readonly revealed = new Set<string>();
  /** 0 … n − 1: the wheels, n: "Disproved", n + 1: "Always true". */
  private focus = 0;
  private kbd = false;
  private negPending = false;
  private enabled = true;
  private choice: Choice | null = null;
  /** "Always true" was wrong – the button stays crossed out. */
  private alwaysOut = false;
  private api: TaskApi | null = null;
  private readonly wheelEls: HTMLElement[] = [];
  private readonly drums: HTMLElement[] = [];
  private readonly arrowBtns: HTMLButtonElement[] = [];
  private readonly ball = el('div', 'pq-ball');
  private readonly domainEl: HTMLElement;
  private readonly counterBtn = button(loc('✘ Widerlegt – Gegenbeispiel!', '✘ Disproved – counterexample!'), () => this.choose('counter'), 'btn');
  private readonly alwaysBtn = button(loc('✔ Stimmt immer!', '✔ Always true!'), () => this.choose('always'), 'btn green');
  private offLang = () => {};

  constructor(
    private mentors: Mentors,
    private portrait: string,
    private p: Prophecy,
    private first: boolean,
  ) {
    this.vals = [...p.example];
    this.revealed.add(vkey(p.example));
    this.domainEl = el('div', 'pq-domain', domainOf(p), true);
  }

  mount(content: HTMLElement, api: TaskApi): void {
    this.api = api;
    const p = this.p;
    this.mentors.hide();
    const card = el('div', 'pq-card');
    const img = el('img');
    img.src = this.portrait;
    img.alt = 'Madame Oktavia';
    const quote = el('div', 'pq-quote');
    const formula = el('div', 'pq-formula');
    formula.innerHTML = math(p.formula);
    quote.append(el('div', 'pq-text', loc(`„${p.text.de}“`, `“${p.text.en}”`), true), formula, this.domainEl);
    card.append(img, quote);

    const wheels = el('div', 'pq-wheels');
    p.vars.forEach((name, i) => {
      const w = el('div', 'pq-wheel');
      const label = el('div', 'pq-var');
      label.innerHTML = `<i>${name}</i>`;
      const up = button('▲', () => this.change(i, 1), 'btn small');
      const down = button('▼', () => this.change(i, -1), 'btn small');
      up.setAttribute('aria-label', `${name} + 1`);
      down.setAttribute('aria-label', `${name} − 1`);
      const drum = el('div', 'pq-drum');
      drum.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          if (this.enabled) this.change(i, e.deltaY < 0 ? 1 : -1);
        },
        { passive: false },
      );
      w.addEventListener('pointerdown', () => {
        this.focus = i;
        this.kbd = false;
        this.render();
      });
      w.append(label, up, drum, down);
      this.wheelEls.push(w);
      this.drums.push(drum);
      this.arrowBtns.push(up, down);
      wheels.append(w);
    });
    const main = el('div', 'pq-main');
    main.append(wheels, this.ball);
    const row = el('div', 'choice-row pq-choices');
    row.append(this.counterBtn, this.alwaysBtn);
    content.append(card, main, row, this.mentors.npc.el, this.mentors.pi.el);
    this.offLang = onLangChange(() => this.renderBall());
    if (!this.first) {
      const a = assign(p, p.example);
      this.mentors.show(
        'oktavia',
        loc(`Meine Kugel zeigt mir noch eine Weissagung! Für ${a} stimmt sie. Aber stimmt sie *immer*?`, `My ball shows me another prophecy! For ${a} it is true. But is it *always* true?`),
      );
    }
    this.render();
  }

  dispose(): void {
    this.offLang();
  }

  private render(): void {
    const n = this.p.vars.length;
    const on = this.kbd && this.enabled;
    this.vals.forEach((v, i) => {
      const cur = this.negPending && i === this.focus && v === 0 ? '<span class="num neg">−</span>' : numHtml(v);
      this.drums[i].innerHTML =
        `<span class="next">${numHtml(wrap(v + 1))}</span><span class="cur">${cur}</span><span class="prev">${numHtml(wrap(v - 1))}</span>`;
      this.wheelEls[i].classList.toggle('focus', on && i === this.focus);
    });
    this.counterBtn.classList.toggle('focus', on && this.focus === n);
    this.alwaysBtn.classList.toggle('focus', on && this.focus === n + 1);
    this.renderBall();
  }

  /** The crystal ball: the calculations with the wheel numbers – results only for numbers it has already worked out. */
  private renderBall(anim = false): void {
    const p = this.p;
    const v = this.vals;
    const fits = !p.pre || p.pre(v);
    const known = fits && this.revealed.has(vkey(v));
    const sh = p.show(v);
    const cap = vkey(v) === vkey(p.example) ? loc('Oktavias Vision', 'Oktavia’s vision') : loc('Deine Zahlen', 'Your numbers');
    const lines = known ? sh.lines : sh.lines.map(hideResult);
    let html = `<div class="pq-cap">${markup(tr(cap))}: <span class="pq-vals">${math(assign(p, v))}</span></div>`;
    html += lines.map((l, i) => `<div class="pq-line" style="--i:${i}">${math(l)}</div>`).join('');
    const verdict = (cls: string, body: string) => `<div class="pq-verdict ${cls}" style="--i:${lines.length}">${body}</div>`;
    if (!fits) html += verdict('pre', markup(tr(loc('⚠ Diese Zahlen passen nicht zur Weissagung.', '⚠ These numbers do not fit the prophecy.'))));
    else if (known) {
      const holds = p.holds(v);
      const word = holds ? loc('✓ ja – hier stimmt die Weissagung.', '✓ yes – the prophecy is true here.') : loc('✗ nein – ein *Gegenbeispiel*!', '✗ no – a *counterexample*!');
      html += verdict(holds ? 'holds' : 'fails', `<span class="chk">${math(tr(sh.check))}</span> ${markup(tr(word))}`);
    } else html += verdict('open', markup(tr(loc('Rechne nach: Stimmt die Weissagung für deine Zahlen?', 'Work it out: is the prophecy true for your numbers?'))));
    this.ball.innerHTML = html;
    this.ball.classList.toggle('anim', anim);
    this.domainEl.classList.toggle('bad', !fits);
  }

  /** The ball works out the current numbers, line by line. */
  private async reveal(): Promise<void> {
    this.revealed.add(vkey(this.vals));
    audio.magic();
    this.renderBall(true);
    await wait(0.5 * this.p.show(this.vals).lines.length + 0.7);
  }

  private change(i: number, d: number): void {
    if (!this.enabled) return;
    this.focus = i;
    this.negPending = false;
    this.vals[i] = wrap(this.vals[i] + d);
    audio.creak();
    this.render();
  }

  private setValue(i: number, v: number): void {
    // no −0 from typing 0 on a negative wheel
    this.vals[i] = clamp(v) || 0;
    audio.click();
    this.render();
  }

  private choose(c: Choice): void {
    if (!this.api?.accepting || !this.enabled || (c === 'always' && this.alwaysOut)) return;
    this.choice = c;
    this.api.submit();
  }

  key(e: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    const n = this.p.vars.length;
    const move = (d: number) => {
      this.negPending = false;
      if (this.kbd) {
        do this.focus = (this.focus + d + n + 2) % (n + 2);
        while (this.focus === n + 1 && this.alwaysOut);
      }
      this.kbd = true;
      this.render();
    };
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        move(-1);
        return true;
      case 'ArrowRight':
      case 'KeyD':
        move(1);
        return true;
      case 'Tab':
        move(e.shiftKey ? -1 : 1);
        return true;
      case 'Enter':
      case 'NumpadEnter':
      case 'Space':
        if (this.focus < n) return false;
        this.kbd = true;
        this.choose(this.focus === n ? 'counter' : 'always');
        return true;
    }
    if (this.focus >= n) return false;
    switch (e.code) {
      case 'ArrowUp':
      case 'KeyW':
        this.kbd = true;
        this.change(this.focus, 1);
        return true;
      case 'ArrowDown':
      case 'KeyS':
        this.kbd = true;
        this.change(this.focus, -1);
        return true;
    }
    if (e.code === 'Minus' || e.code === 'NumpadSubtract' || e.code === 'Slash' || e.key === '-') {
      this.kbd = true;
      const v = this.vals[this.focus];
      if (v !== 0) this.setValue(this.focus, -v);
      else {
        this.negPending = !this.negPending;
        this.render();
      }
      return true;
    }
    const d = /^(Digit|Numpad)([0-9])$/.exec(e.code);
    if (d) {
      this.kbd = true;
      const digit = Number(d[2]);
      const neg = this.negPending || this.vals[this.focus] < 0;
      this.negPending = false;
      this.setValue(this.focus, neg ? -digit : digit);
      return true;
    }
    return false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.arrowBtns.forEach((b) => (b.disabled = !on));
    this.counterBtn.disabled = !on;
    this.alwaysBtn.disabled = !on || this.alwaysOut;
    this.render();
  }

  async evaluate(): Promise<EvalResult> {
    const p = this.p;
    const choice = this.choice;
    this.choice = null;
    this.mentors.hide();
    if (!choice) return { kind: 'incomplete', msg: loc('Entscheide: Gegenbeispiel – oder stimmt immer?', 'Decide: counterexample – or always true?') };
    if (choice === 'always') {
      if (p.truth) {
        this.alwaysBtn.classList.add('right');
        return {
          kind: 'ok',
          msg: loc('*Richtig!* Diese Weissagung stimmt wirklich immer.', '*Right!* This prophecy really is always true.'),
          explain: { text: p.explain },
        };
      }
      this.alwaysOut = true;
      this.alwaysBtn.classList.add('wrong');
      if (this.focus === p.vars.length + 1) this.focus = p.vars.length;
      return {
        kind: 'wrong',
        msg: loc('Leider nein – diese Weissagung stimmt *nicht* immer. Such ein Gegenbeispiel!', 'Sorry, no – this prophecy is *not* always true. Look for a counterexample!'),
      };
    }
    const v = this.vals;
    const c = checkCounter(p, v);
    if (c === 'pre') return { kind: 'incomplete', msg: p.preText ?? loc('Diese Zahlen passen nicht zur Weissagung.', 'These numbers do not fit the prophecy.') };
    // numbers the ball has already shown are no new attempt
    if (c === 'holds' && this.revealed.has(vkey(v)))
      return {
        kind: 'incomplete',
        msg:
          vkey(v) === vkey(p.example)
            ? loc('Das ist Oktavias Vision – dafür stimmt die Weissagung. Stell andere Zahlen ein!', 'That is Oktavia’s vision – the prophecy is true for it. Set other numbers!')
            : loc('Diese Zahlen hat die Kugel schon gezeigt: Dafür stimmt die Weissagung. Stell andere Zahlen ein!', 'The ball has already shown these numbers: the prophecy is true for them. Set other numbers!'),
      };
    await this.reveal();
    if (c === 'holds') return { kind: 'wrong', msg: loc('Kein Gegenbeispiel: Für diese Zahlen stimmt die Weissagung.', 'No counterexample: the prophecy is true for these numbers.') };
    this.counterBtn.classList.add('right');
    return {
      kind: 'ok',
      msg: loc('*Widerlegt!* Ein einziges Gegenbeispiel genügt.', '*Disproved!* A single counterexample is enough.'),
      explain: { text: p.explain },
    };
  }

  private idea(): HintContent {
    this.mentors.hide();
    return {
      text: loc(
        'Eine Weissagung über *alle* Zahlen ist schon widerlegt, wenn sie bei *einem einzigen* Beispiel nicht stimmt – einem *Gegenbeispiel*. Probier verschiedene Zahlen aus, auch *negative* und die *0*. Findest du nie eines, stimmt sie vielleicht wirklich immer.',
        'A prophecy about *all* numbers is already disproved if it fails for *one single* example – a *counterexample*. Try different numbers, *negative* ones and *0* too. If you never find one, it may really be always true.',
      ),
    };
  }

  private tip(): HintContent {
    this.mentors.hide();
    return { text: this.p.tip };
  }

  /** Turns the wheels step by step to the given numbers. */
  private async spinTo(target: readonly number[]): Promise<void> {
    this.negPending = false;
    for (let i = 0; i < target.length; i++) {
      this.focus = i;
      while (this.vals[i] !== target[i]) {
        this.vals[i] += Math.sign(target[i] - this.vals[i]);
        audio.click();
        this.render();
        await wait(0.07);
      }
    }
  }

  async solve(): Promise<HintContent> {
    const p = this.p;
    this.mentors.hide();
    this.kbd = false;
    if (p.truth) {
      this.alwaysBtn.classList.add('right');
      const fits = !p.pre || p.pre(this.vals);
      if (fits && !this.revealed.has(vkey(this.vals))) await this.reveal();
      return { text: p.explain };
    }
    const target = findCounter(p)!;
    await this.spinTo(target);
    await this.reveal();
    this.counterBtn.classList.add('right');
    const a = assign(p, target);
    return {
      text: joinLoc([
        loc(`Ein Gegenbeispiel ist ${a}: Dafür stimmt die Weissagung nicht – also ist sie *widerlegt*.`, `A counterexample is ${a}: the prophecy is false for these numbers – so it is *disproved*.`),
        p.explain,
      ]),
    };
  }

  async intro(): Promise<void> {
    if (!this.first) return;
    const { mentors, p } = this;
    await mentors.say(
      'oktavia',
      loc(
        'Ich sehe … ich sehe … Zahlen! Viele Zahlen! Meine Kristallkugel verrät mir *Weissagungen*: Regeln, die für *alle* Zahlen gelten.',
        'I see … I see … numbers! Lots of numbers! My crystal ball reveals *prophecies* to me: rules that hold for *all* numbers.',
      ),
    );
    await mentors.say(
      'pi',
      loc(
        'Kraah! Vorsicht, Poly – ihre Kugel ist manchmal beschlagen. Findest du *ein einziges* Beispiel, bei dem eine Weissagung nicht stimmt, ist sie *widerlegt*. So ein Beispiel heißt *Gegenbeispiel*.',
        'Squawk! Careful, Poly – her ball is sometimes foggy. If you find *one single* example where a prophecy is false, it is *disproved*. Such an example is called a *counterexample*.',
      ),
    );
    const a = assign(p, p.example);
    mentors.show(
      'oktavia',
      loc(
        `Meine erste Weissagung! Für ${a} stimmt sie – sieh in die Kugel. Aber stimmt sie für *alle* Zahlen? Stell an den Rädern eigene Zahlen ein, rechne nach – und entscheide!`,
        `My first prophecy! For ${a} it is true – look into the ball. But is it true for *all* numbers? Set your own numbers on the wheels, work it out – and decide!`,
      ),
    );
  }
}
