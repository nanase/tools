/** 場面「回路例」。コンデンサなしとありの回路を、同じ操作と同じ時刻で動かす */
import { frameOf } from '@lib/circuit/board/frame';
import { chase } from '@lib/circuit/board/overlay';
import type { Frame } from '@lib/circuit/board/view';
import { random } from '@lib/num/rng';
import { build, FOOT, HEAD } from './boards';
import { closed, type Demo, type DemoId, demoOf, newOps, type Ops, type Run, start, VTN, VTP } from './demos';
import type { Built, Chart, Scene } from './scene';

/** ボタンを押してから接点が閉じ始めるまでと、離れ始めるまで [s] */
const DOWN = 0.001,
  UP = 0.022,
  /** フラッシュのボタンが離れる時刻 [s] */
  FLASH = 0.045;
/** 時刻 from から接点がはずむ。開閉する時刻を返す。回数と間隔は仮の値 */
function hop(from: number): number[] {
  const out = [from],
    times = 2 + Math.floor(random() * 3);
  let t = from;
  for (let k = 0; k < times; k++) {
    t += 0.0002 + random() * 0.0007;
    out.push(t);
    t += 0.0002 + random() * 0.0006;
    out.push(t);
  }
  return out;
}

/** 2 つの回路に共通の時計 */
export class Clock {
  demo: Demo = demoOf('ripple');
  ops: Ops = newOps(this.demo.c0);
  /** コンデンサなし・ありの順 */
  runs: Run[] = [];
  /** 波形: [時刻, 比べる元の値, なしの値, ありの値] */
  private hist: number[][] = [];
  /** 刻みに満たない、残りの時間 [s] */
  private left = 0;
  /** 回路例 id を、静電容量 c [µF] で始める */
  use(id: DemoId, c: number): void {
    this.demo = demoOf(id);
    this.ops = newOps(c);
    this.runs = [false, true].map((has) => start(id, has, this.ops));
    this.hist = [];
    this.left = 0;
    const { warm, span, rough } = this.demo,
      shown = span * 1.1;
    if (rough) this.run(warm - shown, rough);
    this.run(rough ? shown : warm);
    this.zero();
  }
  /** 押した回数とカウンタを 0 に戻す */
  zero(): void {
    this.ops.taps = 0;
    for (const r of this.runs) r.count = 0;
  }
  get t(): number {
    return this.runs[0]?.net.t ?? 0;
  }
  /** 前に押したボタンの動作が続いているか。カウンタは、入力電圧が戻るまで次を数えられない */
  get busy(): boolean {
    return this.ops.edges.some((e) => e > this.t) || this.runs.some((r) => r.low);
  }
  /** スイッチかボタンを操作する。ボタンは、前の動作が終わるまで受け付けない */
  act(): void {
    const { ops, t } = this,
      { id } = this.demo;
    if (id === 'hold') ops.on = !ops.on;
    if ((id !== 'flash' && id !== 'bounce') || this.busy) return;
    ops.taps++;
    if (id === 'bounce') ops.edges = [...hop(t + DOWN), ...hop(t + UP)];
    else {
      ops.edges = [t + DOWN, t + FLASH];
      for (const r of this.runs) r.peak = 0;
    }
  }
  /** 回路の時間を sec [s] 進める。dt は計算の刻み [s] */
  run(sec: number, dt = this.demo.dt): void {
    const { demo: d, ops, runs, hist } = this;
    this.left += sec;
    while (this.left >= dt) {
      this.left -= dt;
      ops.press = closed(ops.edges, this.t);
      for (const r of runs) {
        r.net.step(dt);
        r.net.i.forEach((i, k) => {
          r.q[k] += i * dt;
        });
        if (d.id === 'flash') r.peak = Math.max(r.peak, r.net.i[3]);
        else if (d.id === 'bounce') count(r);
      }
      hist.push([this.t, d.src?.f(runs[0].net) ?? 0, ...runs.map((r) => d.out.f(r.net))]);
    }
    const from = this.t - d.span * 1.02,
      n = hist.findIndex((p) => p[0] >= from);
    if (n > 0) hist.splice(0, n);
  }
  chart(): Chart {
    const { demo: d, hist, runs } = this,
      col = (k: number) => hist.map((p) => [p[0], p[k]] as const),
      [lo, hi] = d.range;
    return {
      title: d.title,
      now: this.t,
      span: d.span,
      tick: d.tick,
      tickText: d.tickText,
      range: d.id === 'flash' ? [0, hist.reduce((m, p) => Math.max(m, p[2], p[3]), hi) * 1.15] : [lo, hi],
      unit: d.unit,
      traces: [
        ...(d.src ? [{ name: d.src.name, color: '--ink-3', hist: col(1) }] : []),
        ...runs.map((r, k) => ({
          name: `コンデンサ${r.has ? 'あり' : 'なし'}`,
          color: r.has ? '--ch1' : '--ch2',
          hist: col(2 + k),
        })),
      ],
    };
  }
}
/** 入力がしきい値を下回るたびにカウンタを進める */
function count(r: Run): void {
  const v = r.net.x[2];
  if (!r.low && v < VTN) {
    r.low = true;
    r.count++;
  } else if (r.low && v > VTP) r.low = false;
}

export class Circuit implements Scene {
  top = 0;
  h = 0;
  frame: Frame = frameOf(false, 480, 400, FOOT, HEAD);
  built: Built | null = null;
  readonly lit: Record<string, number> = {};
  readonly turn: Record<string, number> = {};
  /** 図のスイッチかボタンを押した */
  onAct: () => void = () => {};
  /** k は回路の番号（0 がコンデンサなし）。時計は 0 番の回路だけが進める */
  constructor(
    private readonly clock: Clock,
    private readonly k: 0 | 1,
  ) {}
  get gain(): number {
    return this.clock.demo.pace * this.clock.demo.slow;
  }
  get rate(): string {
    const { slow } = this.clock.demo;
    return slow > 1 ? `実際の 1/${slow} の速さ` : '実際の速さ';
  }
  get off(): readonly string[] {
    return [this.clock.ops.on ? 'sw0' : 'sw1'];
  }
  place(w: number): void {
    const h = w > 460 ? 400 : 280;
    this.top = this.h = h;
    this.frame = frameOf(false, w, h, FOOT, HEAD);
    this.built = build(this.clock.demo.id, this.clock.runs[this.k], this.clock.ops, this.frame);
  }
  press(k: string): void {
    if (k === 'sw' || k === 'go') this.onAct();
  }
  step(dt: number): void {
    if (this.k === 0) this.clock.run(dt / this.clock.demo.slow);
  }
  /** 部品の明るさ（1 が最大）。指数は見やすさで決めた */
  pose(dt: number): void {
    const { i } = this.clock.runs[this.k].net,
      { lit } = this,
      glow = (a: number, full: number, p: number): number => Math.min(1, Math.max(0, a / full) ** p);
    switch (this.clock.demo.id) {
      case 'ripple':
        /* フィラメントの温度の遅れは入れない。遅く再生しているので、入れると明るさの変化が見えない */
        lit.fil = glow(i[2], 0.095, 1.4);
        lit['fil-glass'] = lit.fil * 0.75;
        break;
      case 'hold':
        lit.led = glow(i[2], 0.003, 0.6);
        break;
      case 'flash':
        lit.fl = chase(lit.fl, glow(i[3], 0.55, 0.85), dt, 30);
    }
  }
  charts(): readonly Chart[] {
    return [this.clock.chart()];
  }
}
