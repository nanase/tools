/** 場面「回路例」。どれも定常の式で解き、電荷の累積で粒を進める */

import { frameOf } from '@lib/circuit/board/frame';
import { TAIL } from '@lib/circuit/board/kit';
import { chase } from '@lib/circuit/board/overlay';
import { ICZ } from '@lib/circuit/board/parts';
import { snap } from '@lib/circuit/board/segments';
import type { Frame } from '@lib/circuit/board/view';
import { ampText, degText, ohmText, voltText } from './format';
import { Parts } from './parts';
import { AMP, type Built, br, type Chart, type Scene } from './scene';

export type DemoId = 'led' | 'divide' | 'pull' | 'shunt' | 'volume' | 'ntc';
export interface DemoDef {
  id: DemoId;
  name: string;
  note: string;
}
export const DEMOS: readonly DemoDef[] = [
  { id: 'led', name: 'LED の電流制限', note: '電流を抑えて LED を守る' },
  { id: 'divide', name: '分圧', note: '5 V の信号を 3.3 V のマイコンへ渡す' },
  { id: 'pull', name: 'プルアップ抵抗', note: 'ボタンを離したときの電圧を決める' },
  { id: 'shunt', name: '電流の測定', note: '抵抗器の両端の電圧から電流を求める' },
  { id: 'volume', name: '音量の調整', note: '可変抵抗器で信号の大きさを変える' },
  { id: 'ntc', name: '温度の測定', note: '温度で変わるサーミスタの抵抗値を使う' },
];
/** すべての回路例の条件 */
export interface Ops {
  /** LED の抵抗・分圧の 2 つの抵抗 [Ω] */
  led: number;
  r1: number;
  r2: number;
  /** プルアップ抵抗があるか・ボタンを押しているか */
  has: boolean;
  down: boolean;
  /** 電球の数と、測定用の抵抗 [Ω] */
  n: number;
  rs: number;
  /** つまみの位置 0〜1 */
  vol: number;
  /** 気温 [℃] */
  temp: number;
}
/** 電源の電圧 [V] */
const E = 5;
/** 回路図の上の線・下の線・中ほどの高さ、電源の長さの半分と位置 */
const T = 32,
  B = 200,
  M = 116,
  H = 40,
  L = 32;
const at = (x: number): number => snap(L, x);

/** 赤い LED の順電圧。コンデンサのページと同じ式 */
const RED = { is: 1e-18, nv: 0.05, rs: 8 };
const ledV = (i: number): number => RED.nv * Math.log1p(i / RED.is) + i * RED.rs;
/** 抵抗 r を直列に入れた LED の電流 [A] */
export function ledI(r: number): number {
  let [lo, hi] = [0, E / r];
  for (let k = 0; k < 50; k++) {
    const i = (lo + hi) / 2;
    if (i * r + ledV(i) > E) hi = i;
    else lo = i;
  }
  return lo;
}
/** 電球 1 個の抵抗 [Ω]（5 V で約 0.3 A） */
const LAMP = 16.6;
/** サーミスタの抵抗値 [Ω]。25 ℃で 10 kΩ、B 定数 3435 K */
export const ntc = (t: number): number => 10e3 * Math.exp(3435 * (1 / (t + 273.15) - 1 / 298.15));
/** 音量の回路: 信号の振幅 [V]・周波数 [Hz]・大きさをゆっくり変える周波数 [Hz]、可変抵抗器 [Ω] */
const SIG = { a: 2, f: 500, am: 90, r: 10e3 };
/** プルアップ抵抗と、サーミスタに直列の抵抗 [Ω] */
const R10K = 10e3;
/** 信号の変化を見せるときに、時間を遅くする倍率 */
const SLOW = 1000;

export class Demos implements Scene {
  id: DemoId = 'led';
  ops: Ops = { led: 330, r1: 1800, r2: 3300, has: true, down: false, n: 1, rs: 0.1, vol: 0.6, temp: 25 };
  top = 0;
  h = 0;
  frame: Frame = frameOf(false, 480, 400, 226, -24);
  built: Built | null = null;
  readonly lit: Record<string, number> = {};
  readonly off: string[] = [];
  readonly turn: Record<string, number> = {};
  /** 通った電荷 [C]・時刻 [s]・音源の電圧 [V] */
  private q = 0;
  private t = 0;
  private x = 0;
  /** 取り出す電圧と、音源の電圧の記録 */
  private out: [number, number][] = [];
  private src: [number, number][] = [];

  get live(): boolean {
    return this.id === 'pull' || this.id === 'volume';
  }
  get rate(): string {
    return this.id === 'volume' ? `信号の変化は実際の 1/${SLOW} の速さ` : '';
  }
  get gain(): number {
    return { led: 6500, divide: 70000, pull: 130000, shunt: 130, volume: 350000, ntc: 220000 }[this.id];
  }
  /** 回路例を替え、グラフが埋まるまで進める */
  use(id: DemoId): void {
    this.id = id;
    this.q = this.t = 0;
    this.out = [];
    this.src = [];
    this.ops.down = false;
    for (const k of Object.keys(this.lit)) delete this.lit[k];
    for (let k = 0; k < 320; k++) this.step(1 / 60);
  }
  /** 回路を流れる電流 [A] */
  get i(): number {
    return this.current();
  }
  /** 取り出す電圧 [V]。LED では LED の両端、電流の測定では電球の両端の電圧 */
  get v(): number {
    return this.output();
  }
  private current(): number {
    const { ops: o } = this;
    switch (this.id) {
      case 'led':
        return ledI(o.led);
      case 'divide':
        return E / (o.r1 + o.r2);
      case 'pull':
        return o.has && o.down ? E / R10K : 0;
      case 'shunt':
        return E / (LAMP / o.n + o.rs);
      case 'volume':
        return this.x / SIG.r;
      case 'ntc':
        return E / (R10K + ntc(o.temp));
    }
  }
  private output(): number {
    const { ops: o } = this;
    switch (this.id) {
      case 'led':
        return ledV(this.i);
      case 'divide':
        return this.i * o.r2;
      case 'pull':
        return o.down ? 0 : o.has ? E : this.noise;
      case 'shunt':
        return E - this.i * o.rs;
      case 'volume':
        return this.x * o.vol;
      case 'ntc':
        return this.i * ntc(o.temp);
    }
  }
  /** どこにもつながらない入力の電圧。まわりの雑音で揺れる様子の例で、値に意味はない */
  private get noise(): number {
    const { t } = this;
    return 2.3 + 1.1 * Math.sin(t * 1.7) + 0.8 * Math.sin(t * 4.3 + 1) + 0.35 * Math.sin(t * 19);
  }
  step(dt: number): void {
    this.t += this.id === 'volume' ? dt / SLOW : dt;
    if (this.id === 'volume')
      this.x = SIG.a * Math.sin(2 * Math.PI * SIG.f * this.t) * (0.72 + 0.28 * Math.sin(2 * Math.PI * SIG.am * this.t));
    this.q += this.i * dt;
    if (!this.live) return;
    this.out.push([this.t, this.v]);
    this.src.push([this.t, this.x]);
    const from = this.t - this.span * 1.02;
    for (const h of [this.out, this.src]) while (h.length && h[0][0] < from) h.shift();
  }
  /** グラフの長さ [s] */
  private get span(): number {
    return this.id === 'volume' ? 0.005 : 5;
  }
  pose(dt: number): void {
    const { lit } = this;
    if (this.id === 'led') lit.led = chase(lit.led, Math.min(1, (this.i / 0.021) ** 0.75), dt, 12);
    if (this.id === 'shunt')
      for (let k = 0; k < this.ops.n; k++) {
        lit[`f${k}`] = 0.8;
        lit[`f${k}-glass`] = 0.55;
      }
  }
  place(w: number): void {
    const h = w > 700 ? 430 : w > 460 ? 400 : 300;
    this.top = this.h = h;
    this.frame = frameOf(false, w, h, 228, -22);
    const b = new Parts(this.frame),
      { ops: o } = this,
      e = H + TAIL,
      /* 左の電源 */
      source = (x: number, x2 = x): void => {
        b.wire('vcc', `M${L} ${M - e}V${T}H${x}`).wire('gnd', `M${L} ${M + e}V${B}H${x2}`);
        b.supply('unit', 'v', L, M, H, -1);
        b.t('s-v', L + 9, T + 21, '5 V', 'start').hue('vcc');
        b.t('s-v', L + 9, B - 11, '0 V', 'start').hue('gnd');
      },
      /* from は 0 V の線につなぐ位置。under なら、ほかの線の手前を通る */
      chip = (x: number, s: string, from: number, under = false): void => {
        b.chip(x - 35, M - 34, x + 35, M + 34, [
          [x - 35, M, 'l'],
          [x, M + 34, 'b'],
        ]);
        b.wire('gnd', `M${x} ${M + 34}V${under ? B + 20 : B}H${from}${under ? `V${B}` : ''}`);
        b.t('ic', x, M - 7, s, 'middle', '', ICZ);
      };
    let volts = (): Record<string, number> => ({ vcc: E, gnd: 0, out: this.v });
    let texts = (): Record<string, string> => ({});
    let moved = (): Record<string, number | null> => ({ i: this.q });
    let vmax = E;
    switch (this.id) {
      case 'led': {
        const [xr, xl] = [166, at(298)];
        source(xr - 26, xl);
        b.wire('out', `M${xr + 26} ${T}H${xl}V${M}`).wire('gnd', `M${xl} ${M}V${B}`);
        b.resistor('h', xr, T, 26, 'vcc', 'out', o.led).t('s-n', xr, T + 26, ohmText(o.led), 'middle');
        b.led('led', xl, M, 'out', 'gnd')
          .read(xl - 32, M - 4, 'LED の電流', 'amp', 'end')
          .tint(AMP);
        b.flow([
          br('i', [
            [L, M],
            [L, T],
            [xl, T],
            [xl, B],
            [L, B],
            [L, M],
          ]),
        ]);
        texts = () => ({ amp: ampText(this.i) });
        break;
      }
      case 'divide': {
        const xd = at(158),
          xo = 292;
        source(xd);
        b.wire('vcc', `M${xd} ${T}V46`)
          .wire('out', `M${xd} 94V138M${xd} ${M}H${xo - 35}`)
          .wire('gnd', `M${xd} 186V${B}H${xo}`);
        b.res(xd, 46, 94, 'vcc', 'out', o.r1).t('s-n', xd - 15, 75, `R1 ${ohmText(o.r1)}`, 'end');
        b.res(xd, 138, 186, 'out', 'gnd', o.r2).t('s-n', xd - 15, 167, `R2 ${ohmText(o.r2)}`, 'end');
        b.jn([xd, M]);
        chip(xo, 'マイコン', xd);
        b.t('ic', xo, M + 15, '電源 3.3 V', 'middle', '', ICZ);
        b.read(xd + 46, M + 22, '入力', 'out', 'middle').hue('out');
        b.flow([
          br('i', [
            [L, M],
            [L, T],
            [xd, T],
            [xd, B],
            [L, B],
            [L, M],
          ]),
        ]);
        texts = () => ({ out: voltText(this.v, 2) });
        break;
      }
      case 'pull': {
        const [xr, xs, xo] = [106, at(174), 292];
        source(o.has ? xr - 26 : L + 24, xs);
        if (o.has) {
          b.wire('out', `M${xr + 26} ${T}H${xs}`);
          b.resistor('h', xr, T, 26, 'vcc', 'out', R10K).t('s-n', xr, T + 26, '10 kΩ', 'middle');
        }
        b.wire('out', `M${xs} ${T}V158M${xs} ${M}H${xo - 35}`).wire('gnd', `M${xs} 158V${B}H${xo}`);
        b.btn('go', xs, 158, 'ボタン').jn([xs, M]);
        b.labels.pop();
        b.t('act', xs - 19, 163, 'ボタン', 'end');
        chip(xo, 'マイコン', xs);
        b.t('ic', xo, M + 15, '', 'middle', 'hl', ICZ);
        b.read(xs + 42, M - 34, '入力', 'out', 'middle').hue('out');
        b.flow(
          o.has
            ? [
                br('i', [
                  [L, M],
                  [L, T],
                  [xs, T],
                  [xs, B],
                  [L, B],
                  [L, M],
                ]),
              ]
            : [],
        );
        moved = () => ({ i: o.down ? this.q : null });
        texts = () => ({ out: o.has || o.down ? voltText(this.v) : '不定', hl: o.down ? 'L' : o.has ? 'H' : '不定' });
        break;
      }
      case 'shunt': {
        const xr = 118,
          xs = [at(214), at(256), at(298)].slice(0, o.n),
          last = xs[xs.length - 1];
        source(xr - 26, last);
        b.wire('out', `M${xr + 26} ${T}H${last}${xs.map((x) => `M${x} ${T}V${M - 24}`).join('')}`).wire(
          'gnd',
          xs.map((x) => `M${x} ${M + 24}V${B}`).join(''),
        );
        b.resistor('h', xr, T, 26, 'vcc', 'out', o.rs).t('s-n', xr, T - 17, ohmText(o.rs), 'middle');
        /* 両端の電圧を読む IC */
        b.wire('vcc', `M${xr - 26} ${T}V82`).wire('out', `M${xr + 26} ${T}V82`);
        b.chip(xr - 42, 82, xr + 42, 156, [
          [xr - 26, 82, 't'],
          [xr + 26, 82, 't'],
        ]);
        b.t('ic', xr, 104, '両端の電圧', 'middle', '', ICZ)
          .t('ic', xr, 121, '', 'middle', 'mv', ICZ)
          .t('ic', xr, 144, '', 'middle', 'amp', ICZ);
        xs.forEach((x, k) => {
          b.bulb(`f${k}`, x, M, 'out', 'gnd');
        });
        b.flow([
          ...xs.map((x, k) =>
            br(`b${k}`, [
              [x, T],
              [x, B],
            ]),
          ),
          br(
            'i',
            [
              [xs[0], B],
              [L, B],
              [L, M],
            ],
            [
              [L, M],
              [L, T],
              [xs[0], T],
            ],
          ),
          ...xs.slice(1).map((x, k) =>
            br(
              `s${k}`,
              [
                [xs[k], T],
                [x, T],
              ],
              [
                [x, B],
                [xs[k], B],
              ],
            ),
          ),
        ]);
        moved = () => ({
          i: this.q,
          ...Object.fromEntries(xs.map((_, k) => [`b${k}`, this.q / o.n])),
          ...Object.fromEntries(xs.slice(1).map((_, k) => [`s${k}`, (this.q * (o.n - 1 - k)) / o.n])),
        });
        texts = () => ({ mv: `${(this.i * o.rs * 1000).toFixed(1)} mV`, amp: `電流 ${this.i.toFixed(2)} A` });
        break;
      }
      case 'volume': {
        const [p, q, xo] = [150, 178, 292],
          [a, z] = [56, 176],
          y = z - (z - a) * o.vol;
        b.chip(L - 24, M - 34, L + 40, M + 36, [
          [L, M - 34, 't'],
          [L, M + 36, 'b'],
        ]).t('ic', L + 8, M + 6, '音源', 'middle', '', ICZ);
        b.wire('vcc', `M${L} ${M - 34}V${T}H${p}V${a}`)
          .wire('gnd', `M${L} ${M + 36}V${B}H${p}V${z}`)
          .wire('out', `M${q} ${M}H${xo - 35}`);
        b.slide('v', p, q, a, z, y, M, 'vcc', 'gnd', 'つまみ');
        chip(xo, 'アンプ', p);
        b.read(q + 42, M + 22, 'アンプの入力', 'out', 'middle').hue('out');
        b.t('s-v', L + 9, T + 21, '', 'start', 'src').hue('vcc');
        b.t('s-v', L + 9, B - 11, '0 V', 'start').hue('gnd');
        b.flow([
          br('i', [
            [L, M],
            [L, T],
            [p, T],
            [p, B],
            [L, B],
            [L, M],
          ]),
        ]);
        vmax = 2;
        volts = () => ({ vcc: this.x, gnd: 0, out: this.v });
        texts = () => ({ src: voltText(this.x), out: voltText(this.v) });
        break;
      }
      case 'ntc': {
        const [xr, xn, xo] = [112, at(186), 292];
        b.wire('vcc', `M${L} ${M - e}V${T}H${xr - 26}`).wire('gnd', `M${L} ${M + e}V${B}H${xr - 26}`);
        b.supply('unit', 'v', L, M, H, -1);
        b.t('s-v', L + 9, T + 21, '5 V', 'start').hue('vcc');
        b.wire('out', `M${xr + 26} ${T}H${xn}V${B}H${xr + 26}M${xn} ${M}H${xo - 35}`);
        b.resistor('h', xr, T, 26, 'vcc', 'out', R10K).t('s-n', xr, T + 26, '10 kΩ', 'middle');
        b.ntc(xr, B, 26, 'gnd', 'out').read(xr + 4, B - 42, 'サーミスタ', 'rt', 'middle');
        b.jn([xn, M]);
        chip(xo, 'マイコン', L, true);
        b.t('ic', xo, M + 15, '', 'middle', 'deg', ICZ);
        b.read(xn + 36, M + 22, '入力', 'out', 'middle').hue('out');
        b.flow([
          br('i', [
            [L, M],
            [L, T],
            [xn, T],
            [xn, B],
            [L, B],
            [L, M],
          ]),
        ]);
        texts = () => ({
          rt: ohmText(Number(ntc(o.temp).toPrecision(3))),
          deg: degText(o.temp),
          out: voltText(this.v, 2),
        });
      }
    }
    this.built = { kit: b, vmax, volts, moved, texts };
  }
  charts(): readonly Chart[] {
    const { ops: o } = this,
      curve = (a: number, b: number, f: (x: number) => number): [number, number][] =>
        Array.from({ length: 81 }, (_, k) => {
          const x = a + ((b - a) * k) / 80;
          return [x, f(x)];
        });
    switch (this.id) {
      case 'led':
        return [
          {
            kind: 'xy',
            title: '抵抗値と LED の電流',
            x: [0, 1000],
            y: [0, 25],
            xu: 'Ω',
            yu: 'mA',
            pts: curve(120, 1000, (r) => ledI(r) * 1000),
            dot: [o.led, this.i * 1000],
          },
        ];
      case 'divide':
        return [
          {
            kind: 'xy',
            title: 'R2 と入力の電圧',
            x: [0, 10],
            y: [0, 5],
            xu: 'kΩ',
            yu: 'V',
            pts: curve(0, 10, (r) => (E * r) / (r + o.r1 / 1000)),
            dot: [o.r2 / 1000, this.v],
            rule: [3.3, 'マイコンの電源電圧 3.3 V', true],
          },
        ];
      case 'shunt':
        return [
          {
            kind: 'xy',
            title: '電流と両端の電圧',
            x: [0, 1],
            y: [0, 200],
            xu: 'A',
            yu: 'mV',
            pts: curve(0, 1, (i) => i * o.rs * 1000),
            dot: [this.i, this.i * o.rs * 1000],
          },
        ];
      case 'ntc':
        return [
          {
            kind: 'xy',
            title: '温度と入力の電圧',
            x: [-10, 60],
            y: [0, 5],
            xu: '℃',
            yu: 'V',
            pts: curve(-10, 60, (t) => (E * ntc(t)) / (R10K + ntc(t))),
            dot: [o.temp, this.v],
          },
        ];
      case 'pull':
        return [
          {
            kind: 'wave',
            title: '入力の電圧',
            now: this.t,
            span: this.span,
            tick: 1,
            tickText: '1 秒',
            range: [0, 6],
            unit: 'V',
            traces: [{ name: '', color: '--ch1', hist: this.out }],
          },
        ];
      case 'volume':
        return [
          {
            kind: 'wave',
            title: '音の信号',
            now: this.t,
            span: this.span,
            tick: 0.001,
            tickText: '1 ms',
            range: [-2.5, 2.5],
            unit: 'V',
            traces: [
              { name: '音源', color: '--ink-3', hist: this.src },
              { name: 'アンプの入力', color: '--ch1', hist: this.out },
            ],
          },
        ];
    }
  }
}
