/** 場面「回路例」 */
import { frameOf } from '@lib/circuit/board/frame';
import { chase, pxOf } from '@lib/circuit/board/overlay';
import type { Frame, View } from '@lib/circuit/board/view';
import type { G } from '@lib/circuit/carrier';
import { waveChart } from '@lib/circuit/charts';
import type { Net } from '@lib/circuit/net';
import { random } from '@lib/num/rng';
import { type Built, build, FOOT, HEAD } from './boards';
import { cvChart, ivChart, tuneChart } from './charts';
import { back, DEMOS, type Demo, S, tuned } from './demos';
import { glowAt } from './paint';
import type { Chart, Scene } from './scene';

export class Circuit implements Scene {
  top = 0;
  h = 0;
  frame: Frame = frameOf(true, 1000, 430, FOOT);
  built: Built | null = null;
  lit: Record<string, number> = {};
  off: string[] = [];
  turn: Record<string, number> = {};
  demo: Demo = DEMOS[0];
  private net: Net = DEMOS[0].net();
  /** 波形 [時刻, 値…] */
  private hist: number[][] = [];
  /** まだ計算していない時間 [s] */
  private left = 0;
  private glow = 0;
  /** 火花の線の折れ方（−0.5〜0.5） */
  private jag: number[] = [];
  /** リレーの鉄片を引き寄せている */
  private pulled = false;
  /** 図のスイッチを押した */
  onSwitch: () => void = () => {};

  get full(): number {
    return this.demo.full;
  }
  get live(): boolean {
    switch (this.demo.id) {
      case 'br':
        return S.src === 'ac';
      case 'zener':
        return S.wave;
      case 'fly':
      case 'clip':
      case 'tune':
        return true;
      default:
        return false;
    }
  }
  get rate(): string {
    const { id, slow } = this.demo;
    if (id === 'tune') return '電流の往復は実際よりずっと遅く表示';
    return slow > 1 ? `実際の 1/${slow} の速さ` : '';
  }
  use(d: Demo): void {
    this.demo = d;
    this.net = d.net();
    this.hist = [];
    this.turn = {};
  }
  place(w: number): void {
    const wide = w > 700,
      h = wide ? Math.round(Math.min(480, Math.max(410, w * 0.4))) : 330;
    this.top = this.h = h;
    this.frame = frameOf(wide, w, h, FOOT, HEAD[this.demo.id]);
    this.built = build(this.demo.id, this.net, wide, this.frame);
  }
  press(k: string): void {
    if (k === 'sw') this.onSwitch();
    else {
      const n = Number(k.slice(1));
      S.dirs[n] = S.dirs[n] === 1 ? -1 : 1;
      S.surge = 0;
    }
  }
  /** 接点の間で放電している */
  private get arc(): boolean {
    return this.demo.id === 'fly' && !S.sw && Math.abs(this.net.v(2)) > 200;
  }
  private run(sec: number): void {
    const { demo: d, net } = this;
    this.left += sec;
    for (;;) {
      /* 放電は 0.2 ms ほどで終わるので、その間だけさらに遅くする */
      const h = this.arc ? d.dt / 8 : d.dt,
        cost = this.arc ? h * 22 : h;
      if (this.left < cost) break;
      this.left -= cost;
      net.step(h);
      if (d.id === 'fly') S.surge = Math.max(S.surge, Math.abs(net.v(2)));
      this.hist.push([net.t, ...d.waves.map((q) => q.f(net))]);
    }
    const from = net.t - d.span * 1.02;
    let n = 0;
    while (n < this.hist.length && this.hist[n][0] < from) n++;
    this.hist.splice(0, n);
  }
  step(dt: number): void {
    this.run(dt / this.demo.slow);
    this.pose(dt);
  }
  /** 部品の向きと明るさ */
  private pose(dt: number): void {
    const { net, demo, turn } = this,
      go = (k: string, to: number, rate = 14): void => {
        turn[k] = chase(turn[k], to, dt, rate);
      },
      lamp = demo.id === 'br' ? net.i[5] : demo.id === 'zener' && S.load ? net.i[3] : 0;
    if (this.arc) this.jag = Array.from({ length: 14 }, () => random() - 0.5);
    this.glow = chase(this.glow, Math.min(1, (Math.abs(lamp) / 0.1) ** 1.3), dt, 9);
    S.dirs.forEach((d, n) => {
      go(`d${n}`, d === 1 ? 0 : Math.PI);
      go(`d${n}-s`, d === 1 ? 0 : Math.PI);
    });
    go('unit', demo.id === 'guard' && S.pole === 'rev' ? Math.PI : 0);
    if (demo.id === 'fly') {
      /* 75 mA を定格とし、引き寄せる電流より小さい電流で離す */
      const k = Math.abs(net.i[4]) / 0.075;
      if (k > 0.8) this.pulled = true;
      else if (k < 0.1) this.pulled = false;
      go('arm', this.pulled ? -0.03 : 0.36, 40);
    }
    this.lit = { fil: this.glow, 'fil-glass': this.glow * 0.75, sun: Math.log10(Math.max(1, S.lux)) / 4 };
    this.off = [S.sw ? 'sw0' : 'sw1', ...(S.lux ? [] : ['sun'])];
  }
  settle(): void {
    this.run(this.demo.span * 1.1);
    this.pose(1);
  }
  /** 波形を消して、最初から始める */
  fresh(): void {
    this.hist = [];
    this.net.t = 0;
    this.settle();
  }
  over(g: G, v: View, w: number): void {
    const { built: b } = this;
    if (b?.gap && this.arc) {
      const k = Math.min(1, 0.45 + Math.abs(this.net.i[4]) / 0.09),
        [x, y] = pxOf(v, w, b.gap[0]),
        [X, Y] = pxOf(v, w, b.gap[1]),
        jag = (n: number, k: 0 | 1, size: number): number => (n % 7 ? (this.jag[n + k * 7] ?? 0) * size : 0);
      glowAt(g, (x + X) / 2, (y + Y) / 2, 22, k);
      g.strokeStyle = `rgba(205,228,255,${k})`;
      g.lineWidth = 2.6;
      g.beginPath();
      for (let n = 0; n <= 7; n++)
        g.lineTo(x + ((X - x) * n) / 7 + jag(n, 0, 11), y + ((Y - y) * n) / 7 + jag(n, 1, 6));
      g.stroke();
    }
    if (b?.dish) {
      const [x, y] = pxOf(v, w, b.dish),
        s = (w * v.k) / (2 * v.f.hw);
      g.lineWidth = 1.8;
      for (let n = 0; n < 3; n++) {
        g.strokeStyle = `rgba(190,226,250,${0.85 - n * 0.22})`;
        for (const a of [0, Math.PI]) {
          g.beginPath();
          g.arc(x, y, (8 + n * 6) * s, a - 0.6, a + 0.6);
          g.stroke();
        }
      }
    }
  }
  charts(): readonly [Chart, Chart] {
    const { demo: d, net, hist } = this;
    if (d.id === 'tune')
      return [
        { title: '電圧と静電容量', keys: [], draw: (o) => cvChart(o, back(net)) },
        { title: d.title, keys: [], draw: (o) => tuneChart(o, tuned(back(net))) },
      ];
    const at = Array.from({ length: S.has ? d.count : 0 }, (_, n) => ({
        v: S.dirs[n] * net.v(n),
        i: S.dirs[n] * net.i[n],
      })),
      /* 火花が飛ぶほどの電圧が出ている間は、縦軸を広げる */
      range = d.id === 'fly' && hist.some((s) => s[1] > d.range[1]) ? ([0, 350] as const) : d.range;
    return [
      {
        title: 'ダイオードの電圧と電流',
        keys: [],
        draw: (o) => ivChart(o, { kind: S.kind, at, top: d.top, lx: d.id === 'light' ? S.lux : 0 }),
      },
      {
        title: d.title,
        keys: d.waves.length > 1 ? d.waves.map((q) => [q.name, q.c] as const) : [],
        draw: (o) => waveChart(o, { hist, now: net.t, span: d.span, range, traces: d.waves.map((q) => q.c) }),
      },
    ];
  }
}
