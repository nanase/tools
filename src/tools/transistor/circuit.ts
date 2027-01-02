/** 場面「回路例」 */
import { frameOf } from '@lib/circuit/board/frame';
import { chase, pxOf } from '@lib/circuit/board/overlay';
import type { Frame, View } from '@lib/circuit/board/view';
import type { G } from '@lib/circuit/carrier';
import { waveChart } from '@lib/circuit/charts';
import { modeOf, RC } from './bjt';
import { build, FOOT, HEAD } from './boards';
import { outChart } from './charts';
import { DEMOS, type Demo, HZ, S, signOf } from './demos';
import { timesText } from './format';
import type { El, Net } from './net';
import type { Built, Chart, Scene, State } from './scene';

/** 増幅の回路の 1 周期を分ける数 */
export const LAP = 80;
/** 増幅の回路を、コンデンサの電圧が落ち着いて波が繰り返す状態まで進める */
export function warm(n: Net): void {
  const run = (laps: number, steps: number): void => {
    for (let k = 0; k < laps * steps; k++) n.step(1 / HZ / steps);
  };
  /* バイアス抵抗が大きいと充電に 1 分以上かかる。まず 1 歩で入力のない状態を求める */
  n.step(10000);
  /* 大きな入力で波の形が崩れると、電圧の平均が数百周期かけてずれる。容量を小さくして早く近づけ、最後に元の容量で進める */
  n.rush = 0.2;
  run(60, 20);
  n.rush = 1;
  run(10, 40);
}
/** LED の電流 [A] → 明るさ */
const shine = (i: number): number => Math.min(1, Math.max(0, i / 0.009) ** 0.6);

export class Circuit implements Scene {
  top = 0;
  h = 0;
  frame: Frame = frameOf(true, 1000, 430, FOOT, HEAD);
  built: Built | null = null;
  lit: Record<string, number> = {};
  off: readonly string[] = [];
  demo: Demo = DEMOS[0];
  net: Net = DEMOS[0].net();
  /** 波形 [時刻, 値…] */
  private hist: number[][] = [];
  /** まだ計算していない時間 [s] */
  private left = 0;
  private glow: Record<string, number> = {};
  /** 音の輪を広げる時間 [s] */
  private clock = 0;
  /** 増幅の回路の 1 周期の、入力と出力の電圧 [V] */
  loop: { in: number[]; out: number[] } = { in: [], out: [] };

  get full(): number {
    return this.demo.full;
  }
  get live(): boolean {
    return this.demo.id === 'blink' || this.demo.id === 'amp';
  }
  get rate(): string {
    const { slow } = this.demo;
    return slow > 1 ? `実際の 1/${slow} の速さ` : '';
  }
  get turn(): Record<string, number> {
    return this.built?.kit.turned ?? {};
  }
  get state(): State | null {
    if (this.live) return null;
    const { net: n, demo: d } = this,
      touch = d.id === 'touch',
      /* 2 個のときは、LED の電流のほとんどを流す 2 個目の状態を示す */
      k = touch && S.two ? 1 : 0,
      e = n.els[k] as Extract<El, { t: 'q' }>,
      pol = e.pol(),
      { ic, ib } = n.q[k],
      mode = modeOf(ic, signOf(pol) * (n.x[e.b] - n.x[e.c]) + ic * RC[pol], d.least);
    if (mode === 'off') return { mode, text: 'コレクタ電流がほとんど流れない' };
    if (touch) {
      const led = n.i[n.i.length - 1];
      return { mode, text: `LED の電流は指を流れる電流の ${timesText(led / n.q[0].ib)}` };
    }
    const x = `コレクタ電流はベース電流の ${timesText(ic / ib)}`;
    return { mode, text: mode === 'sat' ? `${x}でほぼ上限` : x };
  }
  use(d: Demo): void {
    this.demo = d;
    this.glow = {};
    this.fresh();
  }
  /** 回路のつながりが変わったとき、最初から計算し直す */
  fresh(): void {
    this.net = this.demo.net();
    this.hist = [];
    this.left = 0;
  }
  place(w: number): void {
    const wide = w > 700;
    this.top = this.h = wide ? Math.round(Math.min(480, Math.max(420, w * 0.4))) : 306;
    this.frame = frameOf(wide, w, this.h, FOOT, HEAD);
    this.built = build(this.demo.id, this.net, wide, this.frame);
  }
  private run(sec: number): void {
    const { demo: d, net: n } = this;
    for (this.left += sec; this.left >= d.dt; this.left -= d.dt) {
      n.step(d.dt);
      this.hist.push([n.t, ...d.waves.map((q) => q.f(n))]);
    }
    const from = n.t - d.span * 1.02,
      keep = this.hist.findIndex(([t]) => t >= from);
    this.hist.splice(0, keep < 0 ? this.hist.length : keep);
  }
  step(dt: number): void {
    this.run(dt / this.demo.slow);
    this.pose(dt);
  }
  /** 部品の明るさと、隠す部品 */
  private pose(dt: number): void {
    const { i } = this.net,
      go = (k: string, to: number, rate: number): void => {
        this.glow[k] = chase(this.glow[k], to, dt, rate);
      };
    this.clock += dt;
    switch (this.demo.id) {
      case 'sw':
        go('fil', Math.min(1, (Math.abs(i[4]) / this.full) ** 1.3), 9);
        break;
      case 'dark':
      case 'touch':
        go('led', shine(i[i.length - 1]), 20);
        break;
      case 'blink':
        go('led1', shine(i[4]), 40);
        go('led2', shine(i[6]), 40);
    }
    this.lit = { ...this.glow, 'fil-glass': (this.glow.fil ?? 0) * 0.75 };
    this.off = [S.sw ? 'sw0' : 'sw1', ...(S.touch ? [] : ['finger'])];
  }
  settle(): void {
    const { demo: d, net: n } = this;
    if (d.id === 'amp') {
      warm(n);
      const lap = Array.from({ length: LAP }, () => {
        n.step(d.dt);
        return [n.x[2], n.x[6]];
      });
      this.loop = { in: lap.map((v) => v[0]), out: lap.map((v) => v[1]) };
      this.hist = [];
    }
    this.run(d.span * 1.05);
    this.pose(1);
  }
  over(g: G, v: View, w: number): void {
    const { ear } = this.built ?? {},
      { out } = this.loop;
    if (!ear) return;
    /* イヤホンから広がる音の輪。出力の波が大きいほど濃い */
    const k = Math.min(1, (Math.max(...out) - Math.min(...out)) / 3),
      [x, y] = pxOf(v, w, ear),
      s = (w * v.k) / (2 * v.f.hw);
    if (k < 0.03) return;
    g.lineWidth = 2;
    for (let n = 0; n < 3; n++) {
      const u = (this.clock * 0.5 + n / 3) % 1;
      g.strokeStyle = `rgba(190,226,250,${k * (1 - u) * 0.9})`;
      g.beginPath();
      g.ellipse(x, y - u * 26 * s, (12 + u * 26) * s, (6 + u * 13) * s, 0, 0, 7);
      g.stroke();
    }
  }
  charts(): readonly [Chart, Chart] {
    const { demo: d, net: n, hist } = this,
      two = d.id === 'touch' && S.two,
      at = n.els.flatMap((e, k) => (e.t === 'q' ? [{ v: Math.abs(n.x[e.c] - n.x[e.e]), i: Math.abs(n.q[k].ic) }] : []));
    return [
      {
        title: d.title,
        keys: d.waves.map((q) => [q.name, q.c] as const),
        draw: (o) => waveChart(o, { hist, now: n.t, span: d.span, range: d.range, traces: d.waves.map((q) => q.c) }),
      },
      {
        title: 'コレクタ・エミッタ間電圧とコレクタ電流',
        keys: [
          [two ? '2 個目のベース電流ごとの出力特性' : 'ベース電流ごとの出力特性', '--ch2'],
          ['負荷線', '--ink-3'],
        ],
        draw: (o) =>
          outChart(o, {
            ...d.out,
            pol: d.id === 'sw' ? S.pol : 'npn',
            at: d.id === 'blink' ? at.map((q, k) => ({ ...q, name: k ? '右' : '左' })) : at.slice(-1),
          }),
      },
    ];
  }
}
