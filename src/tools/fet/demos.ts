/** 条件と、場面ごとの回路のつながり。図の配置は boards.ts・inside.ts にある */
import type { Load } from './charts';
import type { Kind, Pol } from './mos';
import { COIL, KE, rpmOf, VM } from './motor';
import { type El, type Junction, Net } from './net';

/** 入力欄と図の操作で決まる条件 */
export const S = {
  /** 「電球のスイッチ」の型 */
  pol: 'n' as Pol,
  /** 「中を見る」の型と、ゲート側の電源電圧 [V]。p チャネルでも大きさで持つ */
  ch: 'n' as Pol,
  vg: 2.5,
  /** 「電球のスイッチ」がオンか */
  sw: true,
  /** 触れている金属板 */
  pad: 'none' as 'none' | 'up' | 'down',
  /** インバータの入力電圧 [V] */
  vi: 0,
  /** PWM のデューティ比 */
  duty: 0.5,
  /** 電池の向きが正しいか */
  right: true,
  /** 増幅する信号の振幅 [V] */
  amp: 0.03,
};
/** 電球の回路の電源電圧 [V]・電球の抵抗 [Ω]・「中を見る」のゲートの抵抗 [Ω]・増幅する信号の周波数 [Hz] */
export const VCC = 6,
  LAMP = 60,
  RG = 2200,
  HZ = 440;
/** 赤い LED */
const LED: Junction = { is: 3e-19, nv: 0.05, rs: 3 },
  /** 電池の内部抵抗 [Ω] */
  INNER = 0.3,
  /** 開いたスイッチ・閉じたスイッチ・触れていない指・触れた指の抵抗 [Ω] */
  OPEN = 1e11,
  CLOSED = 0.05,
  AWAY = 1e15,
  FINGER = 1e6,
  /** PWM の周波数 [Hz] と、信号の電圧 [V] */
  PWM = 1000,
  VPWM = 5;
const m = (d: number, g: number, s: number, kind: Kind): El => ({ t: 'm', d, g, s, kind }),
  r = (a: number, b: number, v: number | (() => number)): El => ({ t: 'r', a, b, r: v }),
  c = (a: number, b: number, v: number): El => ({ t: 'c', a, b, c: v }),
  led = (a: number, b: number): El => ({ t: 'd', a, b, ...LED }),
  /** 節点 n を ＋ とする電池 */
  cell = (v: number | (() => number), n = 1): El => ({
    t: 'v',
    a: n,
    b: 0,
    v: () => (typeof v === 'number' ? v : v()),
    rs: INNER,
  });
export const signOf = (p: Pol): 1 | -1 => (p === 'n' ? 1 : -1);

/** 「中を見る」の回路。1 = ゲート側の電源、2 = ゲート、3 = ドレイン、4 = 電球側の電源 */
export function insideNet(): Net {
  const s = signOf(S.ch);
  return new Net(
    [
      m(3, 2, 0, S.ch),
      { t: 'v', a: 1, b: 0, v: () => s * S.vg, rs: 0.5 },
      r(1, 2, RG),
      { t: 'v', a: 4, b: 0, v: () => s * VCC, rs: INNER },
      r(4, 3, LAMP),
    ],
    4,
  );
}
/** 回転数 w() [r/min] で回っているときの、「モータの速度制御」の回路。1 = ＋、2 = 信号、3 = ゲート、4 = ドレイン */
export const pwmNet = (w: () => number): Net =>
  new Net(
    [
      m(4, 3, 0, 'pw'),
      cell(VM),
      { t: 'v', a: 2, b: 0, v: (t) => ((t * PWM) % 1 < S.duty ? VPWM : 0), rs: 1 },
      r(2, 3, 100),
      c(3, 0, 3.3e-9),
      { t: 'l', a: 1, b: 4, ...COIL, e: () => KE * w() },
      { t: 'd', a: 4, b: 1, is: 1e-12, nv: 0.0259, rs: 0.1 },
    ],
    4,
  );

export type DemoId = 'sw' | 'touch' | 'inv' | 'pwm' | 'rev' | 'amp';
export interface Demo {
  id: DemoId;
  name: string;
  tag: string;
  note: string;
  net: () => Net;
  /** 計算の刻み [s]・実際の速さの何分の 1 で見せるか */
  dt: number;
  slow: number;
  /** 波形の時間の幅 [s]・電圧の範囲 [V]・見出しと線 */
  span: number;
  range: readonly [number, number];
  title: string;
  waves: readonly { name: string; c: string; f: (n: Net) => number }[];
  /** 出す行 */
  rows: readonly string[];
  /** 粒の速さの基準にする電流と、遮断とみなす電流の上限 [A] */
  full: number;
  least: number;
  /** 右のグラフが出力特性の回路例で、曲線のゲート・ソース間電圧 [V]・電流の上限 [mA]・電圧の上限 [V]・負荷・FET の種類 */
  out?: { vgs: readonly number[]; top: number; vmax: number; load: Load; kind: Kind };
}
const both = (g: (n: Net) => number, d: (n: Net) => number): Demo['waves'] => [
    { name: 'ゲート', c: '--ch2', f: g },
    { name: 'ドレイン', c: '--ch1', f: d },
  ],
  VOLTS = 'ゲート電圧とドレイン電圧';
/** LED の入った負荷 */
const ledLoad = (v: number, R: number): Load => ({ v, r: R + INNER + LED.rs, led: LED });

export const DEMOS: readonly Demo[] = [
  {
    id: 'sw',
    name: '電球のスイッチ',
    tag: 'n・p チャネル',
    note: 'n チャネルは電球のマイナス側、p チャネルはプラス側に接続',
    /* 1 = ＋、2 = ゲート、3 = ドレイン */
    net: () => {
      const k = (): number => (S.sw ? CLOSED : OPEN);
      return S.pol === 'n'
        ? new Net([m(3, 2, 0, 'n'), cell(VCC), r(1, 2, k), r(2, 0, 100e3), r(1, 3, LAMP)], 3)
        : new Net([m(3, 2, 1, 'p'), cell(VCC), r(2, 0, k), r(1, 2, 100e3), r(3, 0, LAMP)], 3);
    },
    dt: 0.02,
    slow: 1,
    span: 6,
    range: [0, 6.5],
    title: VOLTS,
    waves: both(
      (n) => n.x[2],
      (n) => n.x[3],
    ),
    rows: ['pol', 'sw'],
    full: 0.1,
    least: 2e-4,
    out: { vgs: [], top: 120, vmax: 7, load: { v: VCC, r: LAMP + INNER }, kind: 'n' },
  },
  {
    id: 'pwm',
    name: 'モータの速度制御',
    tag: 'n チャネル',
    note: 'オンとオフを高速で切り替えて回転数を変える（PWM）',
    net: () => pwmNet(() => rpmOf(S.duty)),
    dt: 1 / PWM / 100,
    slow: 2000,
    span: 0.003,
    range: [0, 5.5],
    title: VOLTS,
    waves: both(
      (n) => n.x[3],
      (n) => n.x[4],
    ),
    rows: ['duty'],
    full: 0.8,
    least: 1e-3,
  },
  {
    id: 'inv',
    name: 'CMOS インバータ',
    tag: 'n と p の組',
    note: '入力と反対の電圧を出力する論理ゲート',
    /* 1 = ＋、2 = 入力、3 = 出力、4 = 抵抗と LED の間 */
    net: () =>
      new Net(
        [
          m(3, 2, 1, 'p'),
          m(3, 2, 0, 'n'),
          cell(VCC),
          { t: 'v', a: 2, b: 0, v: () => S.vi, rs: 1 },
          r(3, 4, 680),
          led(4, 0),
        ],
        4,
      ),
    dt: 0.02,
    slow: 1,
    span: 6,
    range: [0, 6.5],
    title: '入力電圧と出力電圧',
    waves: [
      { name: '入力', c: '--ch2', f: (n) => n.x[2] },
      { name: '出力', c: '--ch1', f: (n) => n.x[3] },
    ],
    rows: ['vi'],
    full: 0.02,
    least: 2e-5,
  },
  {
    id: 'touch',
    name: 'タッチスイッチ',
    tag: 'n チャネル',
    note: '触れる金属板によって LED を点灯・消灯',
    /* 1 = ＋、2 = ゲート、3 = ドレイン、4 = 抵抗と LED の間 */
    net: () =>
      new Net(
        [
          m(3, 2, 0, 'n'),
          cell(VCC),
          r(1, 2, () => (S.pad === 'up' ? FINGER : AWAY)),
          r(2, 0, () => (S.pad === 'down' ? FINGER : AWAY)),
          c(2, 0, 0.1e-6),
          r(1, 4, 330),
          led(4, 3),
        ],
        4,
      ),
    dt: 0.01,
    slow: 1,
    span: 6,
    range: [0, 6.5],
    title: VOLTS,
    waves: both(
      (n) => n.x[2],
      (n) => n.x[3],
    ),
    rows: ['pad'],
    full: 0.02,
    least: 2e-5,
    out: { vgs: [2.1, 2.2, 2.25, 2.3], top: 20, vmax: 7, load: ledLoad(VCC, 330), kind: 'n' },
  },
  {
    id: 'rev',
    name: '電池の逆接続保護',
    tag: 'p チャネル',
    note: '電池の向きが逆でも機器に電圧をかけない',
    /* 1 = 電池の上の端子、2 = 機器 */
    net: () => new Net([m(1, 0, 2, 'p'), cell(() => (S.right ? VCC : -VCC)), r(2, 0, 120)], 2),
    dt: 0.02,
    slow: 1,
    span: 6,
    range: [-6.5, 6.5],
    title: '電池の電圧と機器の電圧',
    waves: [
      { name: '電池', c: '--ch2', f: (n) => n.x[1] },
      { name: '機器', c: '--ch1', f: (n) => n.x[2] },
    ],
    rows: ['right'],
    full: 0.06,
    least: 2e-4,
  },
  {
    id: 'amp',
    name: '音声信号の増幅',
    tag: 'n チャネル',
    note: '飽和領域を使って小さな音声信号を増幅する',
    /* 1 = ＋、2 = 入力信号、3 = ゲート、4 = ドレイン、5 = 出力 */
    net: () =>
      new Net(
        [
          m(4, 3, 0, 'n'),
          cell(VCC),
          { t: 'v', a: 2, b: 0, v: (t) => S.amp * Math.sin(2 * Math.PI * HZ * t), rs: 1 },
          c(2, 3, 0.1e-6),
          r(4, 3, 1e6),
          r(1, 4, 1000),
          c(4, 5, 10e-6),
          r(5, 0, 10e3),
        ],
        5,
      ),
    dt: 1 / HZ / 80,
    slow: 1000,
    span: 0.007,
    range: [-3.5, 3.5],
    title: '入力電圧と出力電圧',
    waves: [
      { name: '入力', c: '--ch2', f: (n) => n.x[2] },
      { name: '出力', c: '--ch1', f: (n) => n.x[5] },
    ],
    rows: ['amp', 'ear'],
    full: 0.06,
    least: 2e-5,
    out: { vgs: [2.1, 2.14, 2.16, 2.18, 2.2], top: 7, vmax: 7, load: { v: VCC, r: 1000 }, kind: 'n' },
  },
];
export const demoOf = (id: DemoId): Demo => DEMOS.find((d) => d.id === id) as Demo;
