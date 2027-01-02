/** 「書く」の場面: 紙に線を書き、先端の拡大図を見る */
import { fitContext, pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { glFailText } from '@lib/gfx/gl';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { type BallKey, type InkKey, lipGap, mix, spin, TILT } from './ink';
import { Paper } from './paper';
import { Tip } from './tip';
import { TipOver } from './tip-over';
import { type Pt, project, type TipView } from './tip-view';
import { Replay, type Stroke, Writing } from './writing';

/** 拡大図の画素数の上限 */
const MAX_PIXELS = 9e5;

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

export class WriteScene {
  readonly pen = new Writing();
  private readonly view = $('#pen-a');
  private readonly paperEl = $<HTMLCanvasElement>('#pen-paper');
  private readonly tipEl = $<HTMLCanvasElement>('#pen-tip');
  private readonly overEl = $<HTMLCanvasElement>('#pen-over');
  private readonly linkEl = $<HTMLCanvasElement>('#pen-link');
  private readonly knob = $<HTMLButtonElement>('#pen-knob');
  private readonly paper = new Paper(this.paperEl);
  private tip: Tip | null = null;
  private over: TipOver | null = null;
  private readonly loop = frameLoop((dt) => this.frame(dt), { maxDt: 0.05 });
  private shown = true;
  private slow = false;
  private replay: Replay | null = null;
  /** 紙が左、拡大図が右の並びか。違えば上下 */
  private wide = true;
  private size: Pt = [0, 0];
  private px = 205;
  private sharp = 1;
  private roll = 0;
  private down: number | null = null;
  /** 最後に動かした時刻 [ms] */
  private last = 0;
  /** ペンを浮かせて動かしている位置 */
  private hover: { x: number; y: number } | null = null;
  /** 一度も書いていないか */
  private fresh = true;
  /** 描き直しが要るか */
  private dirty = true;

  constructor() {
    this.pen.onRoll = (dir, a) => this.tip?.roll(dir, a);
    this.startGL();
    this.bindPaper();
    this.bindTilt();
    new ResizeObserver(() => this.layout()).observe(this.view);
    this.layout();
  }

  private startGL(): void {
    const busy = $('#pen-a-busy'),
      watch = watchGLLoss(
        this.tipEl,
        { msg: $('#pen-a-msg'), view: this.view, busy },
        { kept: () => false, stop: () => this.dropTip() },
      );
    try {
      this.tip = new Tip(this.tipEl);
    } catch (e) {
      this.dropTip();
      watch.fail(e, glFailText(e, '先端の拡大図'));
      return;
    }
    this.tip.load().then(
      () => {
        busy.hidden = true;
        this.wake();
      },
      (e: unknown) => {
        this.dropTip();
        watch.fail(e, glFailText(e, '先端の拡大図'));
      },
    );
  }
  private dropTip(): void {
    this.tip = null;
    this.wake();
  }

  /* ---------- 操作 ---------- */

  setInk(v: InkKey): void {
    this.pen.choose(v);
    this.wake();
  }
  setBall(v: BallKey): void {
    this.pen.ball = v;
    this.wake();
  }
  setUp(v: boolean): void {
    this.pen.up = v;
    this.view.toggleAttribute('data-up', v);
    this.wake();
  }
  setSlow(v: boolean): void {
    this.slow = v;
    if (v) this.play();
    else this.stopReplay();
    this.wake();
  }
  clear(): void {
    this.stopReplay();
    this.pen.clear();
    this.fresh = false;
    this.paper.redraw([]);
    this.wake();
  }
  show(on: boolean): void {
    this.shown = on;
    if (on) this.wake();
    else this.loop.cancel();
  }

  private play(): void {
    const st = this.pen.strokes.findLast((s) => Replay.able(s));
    this.replay = st ? new Replay(st) : null;
    this.hover = null;
  }
  /** たどるのをやめ、ペン先を線の終わりへ戻す */
  private stopReplay(): void {
    if (!this.replay) return;
    const end = this.replay.stroke.dots.at(-1);
    this.replay = null;
    if (end) this.pen.pos = { x: end.x, y: end.y };
    this.pen.v = 0;
  }

  private bindPaper(): void {
    const el = this.paperEl,
      at = (e: PointerEvent): { x: number; y: number } => {
        const r = el.getBoundingClientRect(),
          { w, h, k } = this.paper;
        return { x: clamp(e.clientX - r.left, 0, w) / k, y: clamp(e.clientY - r.top, 0, h) / k };
      };
    el.addEventListener('pointerdown', (e) => {
      if (this.down !== null || e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      this.down = e.pointerId;
      this.last = e.timeStamp;
      this.stopReplay();
      this.fresh = false;
      this.hover = null;
      const p = at(e);
      this.pen.begin(p.x, p.y);
      this.wake();
    });
    el.addEventListener('pointermove', (e) => {
      if (this.down === e.pointerId) {
        const all = e.getCoalescedEvents?.() ?? [];
        for (const q of all.length ? all : [e]) this.write(at(q), q.timeStamp);
      } else if (this.down === null && e.pointerType === 'mouse' && !this.replay) this.hover = at(e);
      this.wake();
    });
    const up = (e: PointerEvent): void => {
      if (this.down !== e.pointerId) return;
      this.down = null;
      const st = this.pen.strokes.at(-1),
        from = this.pen.dot();
      if (st && from > 0) this.paper.ink(st, from);
      if (this.slow) this.play();
      this.wake();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', () => {
      if (!this.hover) return;
      this.hover = null;
      this.wake();
    });
  }
  private write({ x, y }: { x: number; y: number }, now: number): void {
    const st = this.pen.strokes.at(-1),
      from = this.pen.draw(x, y, (now - this.last) / 1000);
    if (!st || from < 0) return;
    this.last = now;
    this.paper.ink(st, from);
  }

  private bindTilt(): void {
    const { pen, knob, tipEl } = this,
      both: readonly HTMLElement[] = [knob, tipEl];
    let held: number | null = null;
    const set = (a: number): void => {
        pen.tilt = clamp(a, TILT.min, TILT.max);
        this.wake();
      },
      turn = (e: PointerEvent): void => {
        if (held !== e.pointerId) return;
        const r = tipEl.getBoundingClientRect(),
          [x, y] = project(this.look(), ...this.size)(0, pen.radius, 0),
          side = pen.up ? -1 : 1,
          a = Math.atan2(side * (y - (e.clientY - r.top)), side * (e.clientX - r.left - x));
        /* 垂直を越えて紙より下まで動かしても、寝かせた向きへ飛ばさない */
        set(a < -Math.PI / 2 ? a + 2 * Math.PI : a);
      },
      grab = (el: HTMLElement) => (e: PointerEvent) => {
        if (held !== null || e.button !== 0) return;
        el.setPointerCapture(e.pointerId);
        held = e.pointerId;
      },
      drop = (e: PointerEvent): void => {
        if (held === e.pointerId) held = null;
      };
    knob.addEventListener('pointerdown', grab(knob));
    /* 指では拡大図の上からもスクロールできるよう、図の全体でつかめるのはマウスだけにする */
    tipEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') grab(tipEl)(e);
    });
    for (const el of both) {
      el.addEventListener('pointermove', turn);
      el.addEventListener('pointerup', drop);
      el.addEventListener('pointercancel', drop);
    }
    knob.addEventListener('keydown', (e) => {
      const deg = Math.PI / 180,
        to: Record<string, number> = {
          ArrowUp: pen.tilt + deg,
          ArrowRight: pen.tilt + deg,
          ArrowDown: pen.tilt - deg,
          ArrowLeft: pen.tilt - deg,
          PageUp: pen.tilt + 10 * deg,
          PageDown: pen.tilt - 10 * deg,
          Home: TILT.min,
          End: TILT.max,
        };
      if (!(e.key in to)) return;
      e.preventDefault();
      set(to[e.key]);
    });
  }

  /* ---------- 描画 ---------- */

  private wake(): void {
    this.dirty = true;
    if (this.shown) this.loop.resume();
  }

  private layout(): void {
    const W = this.view.clientWidth,
      H = this.view.clientHeight,
      tip = this.tipEl.getBoundingClientRect(),
      pap = this.paperEl.getBoundingClientRect();
    if (!W || !H) return;
    const dpr = pixelRatio(2),
      tw = tip.width,
      th = tip.height;
    this.wide = pap.width < W - 1;
    this.size = [tw, th];
    this.px = clamp(tw * 0.366, 150, 205);
    this.sharp = Math.min(Math.max(1.6, dpr), Math.sqrt(MAX_PIXELS / (tw * th)));
    resizeCanvas(this.tipEl, tw, th, this.sharp);
    const oc = fitContext(this.overEl, tw, th, dpr);
    if (oc && !this.over) this.over = new TipOver(oc);
    fitContext(this.linkEl, W, H, dpr);
    this.view.style.setProperty('--scale', `${this.px * 0.3}px`);
    if (this.fresh) {
      this.pen.sample(
        this.wide
          ? { left: 4.2, base: 16.5, wide: Math.min(25, pap.width / 16 - 9), turns: 6, k: 1 }
          : { left: 3.2, base: 12.2, wide: Math.min(19.5, pap.width / 13 - 8), turns: 4.4, k: 0.78 },
      );
      if (this.replay) this.play();
    }
    this.paper.size(pap.width, pap.height, dpr, this.wide ? 16 : 13, this.pen.strokes);
    this.wake();
  }

  private look(): TipView {
    const t = this.roll / Math.PI;
    return {
      px: this.px,
      roll: this.roll,
      at: this.wide ? [0.4, mix(0.26, 0.7, t)] : [0.42, mix(0.28, 0.72, t)],
    };
  }

  private frame(dt: number): boolean {
    const { pen } = this,
      goal = pen.up ? Math.PI : 0;
    if (this.replay) {
      const { x, y, jump } = this.replay.step(dt);
      if (jump) pen.pos = { x, y };
      else if (!pen.move(x, y, dt)) pen.v *= 0.8;
    } else if (this.down === null || performance.now() - this.last > 60) pen.v *= 0.8;
    if (pen.v < 0.02) pen.v = 0;
    const turning = Math.abs(this.roll - goal) > 0.002;
    this.roll = turning && !RM.matches ? mix(this.roll, goal, 1 - Math.exp(-dt * 7)) : goal;
    const live = !!this.replay || this.down !== null || pen.v > 0 || turning;
    if (this.dirty || live) this.paint(dt);
    this.dirty = false;
    return live;
  }

  private paint(dt: number): void {
    const { pen, replay } = this,
      view = this.look(),
      settled = Math.abs(this.roll - (pen.up ? Math.PI : 0)) < 0.1,
      lines: readonly Stroke[] = replay
        ? pen.strokes.map((s) => (s === replay.stroke ? replay.part(pen.pos) : s))
        : pen.strokes;
    this.tip?.draw(pen, lines, view, this.sharp, RM.matches ? 0 : clamp((pen.v / 60) * 0.16 - 0.01, 0, 0.35));
    const end = this.over?.draw(pen, view, this.size, dt, settled, !this.tip?.ready);
    this.paper.draw({ ...(this.hover ?? pen.pos), lift: !!this.hover, tilt: pen.tilt, turn: this.roll });
    this.link();
    const { knob } = this,
      deg = Math.round((pen.tilt * 180) / Math.PI);
    if (end) knob.style.translate = `${end[0]}px ${end[1]}px`;
    knob.toggleAttribute('data-off', !settled);
    if (knob.ariaValueNow !== String(deg)) {
      knob.ariaValueNow = String(deg);
      knob.ariaValueText = `${deg}°`;
    }
    const n = spin(pen.v, Number(pen.ball)) * pen.turning;
    setText('#pen-spin', pen.v > 0.3 ? `ボール 毎秒 ${n < 10 ? n.toFixed(1) : Math.round(n)} 回転` : '');
    setText(
      '#pen-say',
      pen.air > 0.3
        ? 'ボールの周りに空気が入った'
        : lipGap(pen.tilt) < 0
          ? 'チップの縁が紙に当たっている'
          : this.fresh && !replay
            ? 'ドラッグして書く'
            : '',
    );
  }

  /** 紙の上の、拡大している所の丸 */
  private link(): void {
    const c = this.linkEl.getContext('2d');
    if (!c) return;
    const W = this.view.clientWidth,
      H = this.view.clientHeight;
    c.clearRect(0, 0, W, H);
    if (this.hover) return;
    const { paper, pen } = this,
      r = 13,
      x = pen.pos.x * paper.k,
      y = pen.pos.y * paper.k + (this.wide ? 0 : H - paper.h);
    c.strokeStyle = 'rgb(191 67 8/.9)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.stroke();
    if (!this.wide) return;
    const g = c.createLinearGradient(x, 0, paper.w, 0);
    g.addColorStop(0, 'rgb(191 67 8/.10)');
    g.addColorStop(1, 'rgb(191 67 8/.02)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x + r * 0.3, y - r);
    c.lineTo(paper.w, 0);
    c.lineTo(paper.w, H);
    c.lineTo(x + r * 0.3, y + r);
    c.closePath();
    c.fill();
  }
}
