/** 条件と、場面ごとの回路のつながり。図の配置は boards.ts と inside.ts にある */
import type { Pol } from './bjt';
import type { Load } from './charts';
import { type El, type Junction, Net } from './net';

/** 入力欄と図の操作で決まる条件 */
export const S = {
  pol: 'npn' as Pol,
  /** 「中を見る」の、ベース側の電源電圧の大きさ [V] と、ベースの厚さ（標準の何倍か） */
  vb: 1.4,
  w: 1,
  /** 「電球のスイッチ」のスイッチ */
  sw: true,
  /** 周囲の明るさ [lx] */
  lux: 5,
  /** 指が触れているか、トランジスタが 2 個か */
  touch: true,
  two: true,
  /** 点滅の回路のコンデンサの容量 [F] */
  cap: 22e-6,
  /** 増幅の回路の、バイアス抵抗 [Ω] と入力信号の振幅 [V] */
  rb: 330e3,
  amp: 0.03,
};

/** 「中を見る」の、コレクタ側の電源 [V]・電球 [Ω]・ベースの抵抗 [Ω] */
export const VCC = 6,
  LAMP = 60,
  RB = 2200;
/** 増幅の回路の、入力信号の周波数 [Hz] */
export const HZ = 440;
/** 増幅の回路の入力と出力のコンデンサ [F] */
export const COUPLING = 10e-6;
/** 赤い LED */
export const LED: Junction = { is: 3e-19, nv: 0.05, rs: 3 };
/** 開いたスイッチと、閉じたスイッチの抵抗 [Ω] */
const OPEN = 1e10,
  CLOSED = 0.05,
  /** 電池の内部抵抗 [Ω] */
  INNER = 0.3,
  /** 指の抵抗 [Ω] */
  FINGER = 1e6;
/** 光センサ（CdS）の抵抗 [Ω]。10 lx で 20 kΩ になる */
export const cds = (lx: number): number => Math.min(2e6, 20e3 * (10 / Math.max(0.05, lx)) ** 0.7);

const NPN = (): Pol => 'npn',
  PNP = (): Pol => 'pnp',
  q = (c: number, b: number, e: number, pol = NPN): El => ({ t: 'q', c, b, e, pol }),
  r = (a: number, b: number, v: number | (() => number)): El => ({ t: 'r', a, b, r: v }),
  c = (a: number, b: number, v: number | (() => number)): El => ({ t: 'c', a, b, c: v }),
  led = (a: number, b: number): El => ({ t: 'd', a, b, ...LED }),
  /** 節点 1 を ＋ とする電池 */
  cell = (v: number): El => ({ t: 'v', a: 1, b: 0, v: () => v, rs: INNER }),
  knife = (): number => (S.sw ? CLOSED : OPEN);

/** pnp 型では、電源の向きが逆になる */
export const signOf = (pol: Pol): 1 | -1 => (pol === 'npn' ? 1 : -1);
/** 「中を見る」の回路。1 = ベース側の電源、2 = ベース、3 = コレクタ、4 = コレクタ側の電源 */
export function insideNet(): Net {
  const s = signOf(S.pol);
  return new Net(
    [
      { t: 'q', c: 3, b: 2, e: 0, pol: () => S.pol, w: () => S.w },
      { t: 'v', a: 1, b: 0, v: () => s * S.vb, rs: 0.5 },
      r(1, 2, RB),
      { t: 'v', a: 4, b: 0, v: () => s * VCC, rs: INNER },
      r(4, 3, LAMP),
    ],
    4,
  );
}

export type DemoId = 'sw' | 'dark' | 'touch' | 'blink' | 'amp';
export interface Demo {
  id: DemoId;
  name: string;
  /** 一覧の右に出す型と、2 行目の説明 */
  tag: string;
  note: string;
  net: () => Net;
  /** 計算の刻み [s] と、画面の時間が実際の何倍遅いか */
  dt: number;
  slow: number;
  /** 波形の横軸の長さ [s]・縦軸の範囲 [V]・題・線（名前・色・値） */
  span: number;
  range: readonly [number, number];
  title: string;
  waves: readonly { name: string; c: string; f: (n: Net) => number }[];
  /** 入力の行 */
  rows: readonly string[];
  /** 粒の速さと、遮断とみなす電流の基準 [A] */
  full: number;
  least: number;
  /** 出力特性のグラフ: 曲線のベース電流 [A] とその単位・縦軸の上端 [mA]・横軸の右端 [V]・負荷 */
  out: { ibs: readonly number[]; unit: 'mA' | 'µA'; top: number; vmax: number; load: Load };
}
/** ベースとコレクタの電圧の線 */
const both = (b: (n: Net) => number, k: (n: Net) => number): Demo['waves'] => [
    { name: 'ベース', c: '--ch2', f: b },
    { name: 'コレクタ', c: '--ch1', f: k },
  ],
  VOLTS = 'ベース電圧とコレクタ電圧';

export const DEMOS: readonly Demo[] = [
  {
    id: 'sw',
    name: '電球のスイッチ',
    tag: 'npn 型・pnp 型',
    note: 'npn 型は電球のマイナス側、pnp 型はプラス側に接続',
    /* 1 = ＋、2 = スイッチと抵抗の間、3 = ベース、4 = コレクタ */
    net: () =>
      S.pol === 'npn'
        ? new Net([q(4, 3, 0), cell(6), r(1, 2, knife), r(2, 3, 1000), r(1, 4, LAMP)], 4)
        : new Net([q(4, 3, 1, PNP), cell(6), r(2, 0, knife), r(3, 2, 1000), r(4, 0, LAMP)], 4),
    dt: 0.02,
    slow: 1,
    span: 6,
    range: [0, 6.5],
    title: VOLTS,
    waves: both(
      (n) => n.x[3],
      (n) => n.x[4],
    ),
    rows: ['pol', 'sw'],
    full: 0.1,
    least: 2e-4,
    out: {
      ibs: [1e-4, 2e-4, 3e-4, 4e-4, 5e-4, 6e-4],
      unit: 'mA',
      top: 120,
      vmax: 7,
      load: { v: 6, r: LAMP + INNER },
    },
  },
  {
    id: 'dark',
    name: '暗くなると光る LED',
    tag: 'npn 型',
    note: '光センサで明るさを検出',
    /* 1 = ＋、2 = ベース、3 = コレクタ、4 = 抵抗と LED の間 */
    net: () => new Net([q(3, 2, 0), cell(4.5), r(1, 2, 47e3), r(2, 0, () => cds(S.lux)), r(1, 4, 150), led(4, 3)], 4),
    dt: 0.02,
    slow: 1,
    span: 6,
    range: [0, 5],
    title: VOLTS,
    waves: both(
      (n) => n.x[2],
      (n) => n.x[3],
    ),
    rows: ['lux'],
    full: 0.02,
    least: 2e-5,
    out: {
      ibs: [2e-5, 4e-5, 6e-5, 8e-5],
      unit: 'µA',
      top: 20,
      vmax: 5,
      load: { v: 4.5, r: 150 + INNER + LED.rs, led: LED },
    },
  },
  {
    id: 'touch',
    name: 'さわると光る LED',
    tag: 'npn 型 2 個',
    note: 'ダーリントン接続で小さな電流を大きく増幅',
    /* 1 = ＋、2 = 指の先、3 = 1 個目のベース、4 = 1 個目のエミッタ、5 = コレクタ、6 = 抵抗と LED の間 */
    net: () =>
      new Net(
        [
          q(5, 3, S.two ? 4 : 0),
          ...(S.two ? [q(5, 4, 0)] : []),
          cell(6),
          r(1, 2, () => (S.touch ? FINGER : 1e11)),
          r(2, 3, 100e3),
          r(1, 6, 330),
          led(6, 5),
        ],
        6,
      ),
    dt: 0.02,
    slow: 1,
    span: 6,
    range: [0, 6.5],
    title: VOLTS,
    waves: both(
      (n) => n.x[S.two ? 4 : 3],
      (n) => n.x[5],
    ),
    rows: ['touch', 'two'],
    full: 0.02,
    least: 2e-5,
    out: {
      ibs: [2e-5, 4e-5, 6e-5],
      unit: 'µA',
      top: 14,
      vmax: 7,
      load: { v: 6, r: 330 + INNER + LED.rs, led: LED },
    },
  },
  {
    id: 'blink',
    name: '交互に点滅する LED',
    tag: 'npn 型 2 個',
    note: 'コンデンサの充放電で点灯する側が切り替わる',
    /* 1 = ＋、2・3 = コレクタ、4・5 = ベース、6・7 = 抵抗と LED の間 */
    net: () => {
      const cap = (): number => S.cap,
        n = new Net(
          [
            q(2, 4, 0),
            q(3, 5, 0),
            cell(4.5),
            r(1, 6, 220),
            led(6, 2),
            r(1, 7, 220),
            led(7, 3),
            r(1, 4, 47e3),
            r(1, 5, 47e3),
            c(2, 5, cap),
            c(3, 4, cap),
            /* 切り替わる瞬間の計算を安定させる。図には出していない */
            c(2, 0, 1e-8),
            c(3, 0, 1e-8),
          ],
          7,
        );
      /* 左右の対称を崩して、点滅を始める */
      n.x[2] = 2;
      return n;
    },
    dt: 0.002,
    slow: 1,
    span: 4,
    range: [-3, 5],
    title: '左のトランジスタのベース電圧とコレクタ電圧',
    waves: both(
      (n) => n.x[4],
      (n) => n.x[2],
    ),
    rows: ['cap'],
    full: 0.02,
    least: 2e-5,
    out: {
      ibs: [2e-5, 4e-5, 6e-5],
      unit: 'µA',
      top: 14,
      vmax: 5,
      load: { v: 4.5, r: 220 + INNER + LED.rs, led: LED },
    },
  },
  {
    id: 'amp',
    name: '音声信号の増幅',
    tag: 'npn 型',
    note: '小さな音声信号を大きくする',
    /* 1 = ＋、2 = 入力信号、3 = 抵抗とコンデンサの間、4 = ベース、5 = コレクタ、6 = 出力 */
    net: () =>
      new Net(
        [
          q(5, 4, 0),
          cell(6),
          { t: 'v', a: 2, b: 0, v: (t) => S.amp * Math.sin(2 * Math.PI * HZ * t), rs: 1 },
          r(2, 3, 2200),
          c(3, 4, COUPLING),
          r(1, 4, () => S.rb),
          r(1, 5, 1000),
          c(5, 6, COUPLING),
          r(6, 0, 10e3),
        ],
        6,
      ),
    dt: 1 / HZ / 80,
    slow: 1000,
    span: 0.007,
    range: [-3.5, 3.5],
    title: '入力電圧と出力電圧',
    waves: [
      { name: '入力', c: '--ch2', f: (n) => n.x[2] },
      { name: '出力', c: '--ch1', f: (n) => n.x[6] },
    ],
    rows: ['amp', 'rb', 'ear'],
    full: 0.06,
    least: 2e-5,
    out: {
      ibs: [5e-6, 1e-5, 1.5e-5, 2e-5, 2.5e-5, 3e-5],
      unit: 'µA',
      top: 7,
      vmax: 7,
      load: { v: 6, r: 1000 },
    },
  },
];
export const demoOf = (id: DemoId): Demo => DEMOS.find((d) => d.id === id) as Demo;
