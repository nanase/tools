/** 場面「回路例」 */
import { frameOf } from '@lib/circuit/board/frame';
import { chase, pxOf } from '@lib/circuit/board/overlay';
import type { Frame, View } from '@lib/circuit/board/view';
import type { G } from '@lib/circuit/carrier';
import { type P, waveChart } from '@lib/circuit/charts';
import { voltText } from '@lib/circuit/format';
import { build, FOOT, HEAD } from './boards';
import { ampChart, outChart, relChart, steps } from './charts';
import { DEMOS, type Demo, HZ, S, VCC } from './demos';
import { drain, KIND, modeOf } from './mos';
import { rpmOf } from './motor';
import type { El, Net } from './net';
import type { Built, Chart, Scene, State } from './scene';

/** 増幅の回路の 1 周期を分ける数 */
export const LAP = 80;
/** ファンの回転を、実際の速さの何分の 1 で見せるか */
const FAN = 100;
/** 増幅の回路を、コンデンサの電圧が落ち着いて波が繰り返す状態まで進める */
export function warm(n: Net): void {
  const run = (laps: number, k: number): void => {
    for (let i = 0; i < laps * k; i++) n.step(1 / HZ / k);
  };
  /* まず 1 歩で、信号のない状態を求める */
  n.step(10000);
  /* 電圧の平均は、コンデンサの容量が小さいほど早く落ち着く。最後に元の容量で進める */
  n.rush = 0.2;
  run(60, 20);
  n.rush = 1;
  run(10, 40);
}
/** LED の電流 [A] → 明るさ */
const shine = (i: number): number => Math.min(1, Math.max(0, i / 0.009) ** 0.6);
/** CMOS インバータの入力電圧と出力電圧。初めて出すときに求めて覚える */
let invLine: P[] = [];
function inverter(): readonly P[] {
  if (invLine.length) return invLine;
  const was = S.vi,
    n = (DEMOS.find((d) => d.id === 'inv') as Demo).net();
  invLine = Array.from({ length: 121 }, (_, k): P => {
    S.vi = (k / 120) * VCC;
    n.step(1);
    n.step(1);
    return [S.vi, n.x[3]];
  });
  S.vi = was;
  return invLine;
}
/** 電流 i [A] が流れているときの、p チャネルの FET とシリコンダイオードの電圧降下 [V] */
const lossFet = (i: number): number => {
    let [a, b] = [0, 3];
    for (let n = 0; n < 40; n++) {
      const v = (a + b) / 2;
      if (drain(KIND.p, VCC - v - i * 0.3, v) < i) a = v;
      else b = v;
    }
    return a;
  },
  lossDiode = (i: number): number => 0.0259 * 1.8 * Math.log1p(i / 4e-9) + i * 0.3;
let lossLines: readonly (readonly P[])[] = [];
const losses = (): readonly (readonly P[])[] => {
  if (!lossLines.length)
    lossLines = [lossFet, lossDiode].map((f) =>
      Array.from({ length: 101 }, (_, k): P => [(k / 100) ** 2 * 60, f(((k / 100) ** 2 * 60) / 1000)]),
    );
  return lossLines;
};

export class Circuit implements Scene {
  top = 0;
  h = 0;
  frame: Frame = frameOf(true, 1000, 430, FOOT, HEAD);
  built: Built | null = null;
  lit: Record<string, number> = {};
  off: readonly string[] = [];
  /** 動く部品の角度 */
  private spin: Record<string, number> = {};
  demo: Demo = DEMOS[0];
  net: Net = DEMOS[0].net();
  /** 増幅の回路の 1 周期の、入力と出力の電圧 [V] */
  loop: { in: number[]; out: number[] } = { in: [], out: [] };
  /** 波形 [時刻, 値…] */
  private hist: number[][] = [];
  /** まだ計算していない時間 [s] */
  private left = 0;
  private glow: Record<string, number> = {};
  /** 音の輪を広げる時間 [s] */
  private clock = 0;

  get full(): number {
    return this.demo.full;
  }
  get live(): boolean {
    return this.demo.id === 'pwm' || this.demo.id === 'amp';
  }
  get rate(): readonly string[] {
    const { slow, id } = this.demo;
    if (id === 'pwm') return [`電圧と電流の変化は実際の 1/${slow}、`, `ファンの回転は 1/${FAN} の速さ`];
    return slow > 1 ? [`実際の 1/${slow} の速さ`] : [];
  }
  /** コンデンサの向きは、置いたときのまま変わらない */
  get turn(): Record<string, number> {
    return { ...this.built?.kit.turned, ...this.spin };
  }
  /** 1 個目の FET のドレイン・ソース間電圧 [V]（大きさ） */
  private get lost(): number {
    const e = this.net.els[0] as Extract<El, { t: 'm' }>;
    return Math.abs((e.d ? this.net.x[e.d] : 0) - (e.s ? this.net.x[e.s] : 0));
  }
  get state(): State | null {
    const { net: n, demo: d } = this,
      { id, vgs, vds } = n.m[0],
      lost = this.lost;
    switch (d.id) {
      case 'sw': {
        const mode = modeOf(KIND[S.pol], vgs, vds, id, d.least);
        return {
          mode,
          text: mode === 'off' ? 'ドレイン電流がほとんど流れない' : `FET の電圧降下は ${voltText(lost, 2)}`,
        };
      }
      case 'touch':
        if (id < 1e-4) return { mode: null, text: 'ゲート電圧が低いため電流が流れない' };
        return {
          mode: null,
          text:
            S.pad === 'none'
              ? '指を離してもゲート電圧が保たれて点灯が続く'
              : '指を通るわずかな電流でゲート電圧が上がる',
        };
      case 'inv': {
        const [p, q] = [n.m[0].id, n.m[1].id];
        if (q > 1e-4 && p > 1e-4) return { mode: null, text: '両方の FET に電流が流れる' };
        return {
          mode: null,
          text: n.x[3] > 3 ? 'p チャネルがオンで、出力の電圧が高い' : 'n チャネルがオンで、出力の電圧が低い',
        };
      }
      case 'rev':
        return {
          mode: null,
          text: S.right ? `FET の電圧降下は ${voltText(n.x[1] - n.x[2], 2)}` : '機器に電圧がかからず電流も流れない',
        };
    }
    return null;
  }
  use(d: Demo): void {
    this.demo = d;
    this.glow = {};
    this.spin = {};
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
  /** sec [s] 分の計算を進め、波形を残す */
  private run(sec: number): void {
    const { demo: d, net: n } = this;
    for (this.left += sec; this.left >= d.dt; this.left -= d.dt) {
      n.step(d.dt);
      const more = d.id === 'pwm' ? [n.i[5], n.m[0].id] : [];
      this.hist.push([n.t, ...d.waves.map((q) => q.f(n)), ...more]);
    }
    const from = n.t - d.span * 1.02,
      keep = this.hist.findIndex(([t]) => t >= from);
    this.hist.splice(0, keep < 0 ? this.hist.length : keep);
  }
  step(dt: number): void {
    this.run(dt / this.demo.slow);
    this.pose(dt);
  }
  /** 部品の明るさ・角度と、隠す部品 */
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
      case 'touch':
        go('led', shine(i[6]), 20);
        break;
      case 'inv':
        go('led', shine(i[5] * 1.3), 20);
        break;
      case 'rev':
        go('dev', this.net.x[2] > 3 ? 1 : 0, 12);
        this.spin.cell = chase(this.spin.cell, S.right ? 0 : Math.PI, dt, 13);
        break;
      case 'pwm':
        this.spin.fan = ((this.spin.fan ?? 0) + ((rpmOf(S.duty) / 60) * 2 * Math.PI * dt) / FAN) % (2 * Math.PI);
    }
    this.lit = { ...this.glow, 'fil-glass': (this.glow.fil ?? 0) * 0.75 };
    this.off = [S.sw ? 'sw0' : 'sw1', ...(S.pad === 'up' ? [] : ['up-f']), ...(S.pad === 'down' ? [] : ['down-f'])];
  }
  settle(): void {
    const { demo: d, net: n } = this;
    if (d.id === 'amp') {
      warm(n);
      const lap = Array.from({ length: LAP }, () => {
        n.step(d.dt);
        return [n.x[2], n.x[5]];
      });
      this.loop = { in: lap.map((v) => v[0]), out: lap.map((v) => v[1]) };
      this.hist = [];
    } else if (d.id === 'pwm') {
      this.hist = [];
      this.run(0.02);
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
  /** 右のグラフ */
  private second(): Chart {
    const { demo: d, net: n, hist } = this,
      { id } = n.m[0];
    switch (d.id) {
      case 'pwm':
        return {
          title: 'モータとドレインの電流',
          keys: [
            ['モータの電流', '--fet-3'],
            ['ドレイン電流', '--ch1'],
          ],
          draw: (o) =>
            ampChart(o, {
              hist,
              now: n.t,
              span: d.span,
              top: 0.8,
              traces: [
                { k: 3, c: '--fet-3' },
                { k: 4, c: '--ch1' },
              ],
            }),
        };
      case 'inv':
        return {
          title: '入力電圧に対する出力電圧',
          keys: [],
          draw: (o) =>
            relChart(o, {
              xs: steps(0, 6, 1),
              ys: steps(0, 6, 1),
              xn: '入力電圧（V）',
              yn: '出力電圧（V）',
              lines: [{ ps: inverter(), c: '--ch1' }],
              at: [n.x[2], n.x[3]],
            }),
        };
      case 'rev':
        return {
          title: '電流と電圧降下',
          keys: [
            ['FET', '--ch1'],
            ['ダイオードで保護した場合', '--ink-3'],
          ],
          draw: (o) => {
            const [a, b] = losses(),
              i = Math.max(0, n.i[2]) * 1000;
            relChart(o, {
              xs: steps(0, 60, 10),
              ys: steps(0, 1, 0.2),
              xn: '機器の電流（mA）',
              yn: '電圧降下（V）',
              lines: [
                { ps: b, c: '--ink-3' },
                { ps: a, c: '--ch1' },
              ],
              at: [i, S.right ? n.x[1] - n.x[2] : 0],
            });
          },
        };
    }
    const q = d.out as NonNullable<Demo['out']>,
      kind = d.id === 'sw' ? S.pol : q.kind;
    return {
      title: 'ドレイン・ソース間電圧とドレイン電流',
      keys: [
        ['ゲート・ソース間電圧ごとの出力特性', '--ch2'],
        ['負荷線', '--ink-3'],
      ],
      draw: (o) =>
        outChart(o, {
          ...q,
          kind,
          vgs: d.id === 'sw' ? (S.pol === 'n' ? [2.4, 2.5, 2.6, 2.7, 6] : [3.6, 3.8, 4, 4.2, 6]) : q.vgs,
          at: { v: this.lost, i: Math.abs(id) },
        }),
    };
  }
  charts(): readonly Chart[] {
    const { demo: d, net: n, hist } = this;
    return [
      {
        title: d.title,
        keys: d.waves.map((q) => [q.name, q.c] as const),
        draw: (o) => waveChart(o, { hist, now: n.t, span: d.span, range: d.range, traces: d.waves.map((q) => q.c) }),
      },
      this.second(),
    ];
  }
}
