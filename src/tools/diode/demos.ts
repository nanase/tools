/** 回路例のつながりと条件。形は boards.ts が描く */
import type { DiodeKind } from '@lib/circuit/board/shapes';
import { type El, Net } from '@lib/circuit/net';
import { current, farad, kindOf } from './device';

/** 回路例で変えられる条件の、開いたときの値 */
const FIRST = {
  src: 'ac' as 'ac' | 'dc',
  cap: false,
  pole: 'ok' as 'ok' | 'rev',
  has: true,
  sw: true,
  wave: true,
  load: true,
  vin: 12,
  amp: 5,
  lux: 1000,
  vt: 2.3,
};
/** 画面の操作で変わる条件 */
export const S = {
  ...FIRST,
  kind: kindOf('pn'),
  /** ダイオードごとの向き。1 が回路に合う向き */
  dirs: [1, 1, 1, 1] as (1 | -1)[],
  /** スイッチを切ってからの、両端の最大の電圧 [V] */
  surge: 0,
};
/** 条件を、開いたときの値に戻す */
export function restart(kind: DiodeKind): void {
  Object.assign(S, FIRST, { kind: kindOf(kind), dirs: [1, 1, 1, 1], surge: 0 });
}

export type Row = keyof typeof FIRST;
/** 波形の線。名前・値・色 */
export interface Wave {
  name: string;
  f: (n: Net) => number;
  c: '--ink-3' | '--ch1';
}
export type DemoId = 'br' | 'guard' | 'fly' | 'zener' | 'clip' | 'light' | 'tune';
export interface Demo {
  id: DemoId;
  name: string;
  /** 使う種類 */
  kind: DiodeKind;
  /** ダイオードの数。回路の部品の並びの先頭に置く */
  count: number;
  /** 出す操作の行 */
  rows: readonly Row[];
  /** 画面で何倍に遅くするか */
  slow: number;
  /** 計算の刻み [s] */
  dt: number;
  /** 波形に出す長さ [s] */
  span: number;
  /** 粒の速さを決める、上限とみなす電流 [A] */
  full: number;
  net: () => Net;
  /** 波形のグラフの名前と線。縦軸の範囲 [V] */
  title: string;
  waves: readonly Wave[];
  range: readonly [number, number];
  /** 特性曲線の縦軸の上限 [mA] */
  top: number;
}

/** 向きが dir のダイオードに、電圧 u [V] が掛かるときの電流 [A] */
const flow = (dir: 1 | -1, u: number, lx = 0): number => dir * current(S.kind, dir * u, lx),
  dio = (a: number, b: number, n: number, lx?: () => number): El => ({
    t: 'd',
    a,
    b,
    f: (u) => flow(S.dirs[n], u, lx?.()),
  }),
  /** 外せるダイオード */
  loose = (a: number, b: number): El => ({ t: 'd', a, b, f: (u) => (S.has ? flow(S.dirs[0], u) : 0) }),
  sin = (t: number): number => Math.sin(2 * Math.PI * 50 * t),
  wave = (name: string, f: (n: Net) => number, c: Wave['c'] = '--ch1'): Wave => ({ name, f, c }),
  /** 節点 k の電圧 */
  at = (k: number) => (n: Net) => n.x[k];
/** コイルのサージの例のコイル。オムロン MY 形リレーの 12 V 用 */
const COIL_R = 160,
  COIL_L = 0.73;
/** 電圧の安定化の例で、入力の電圧が上下に変わる幅 [V] */
export const SWING = 2.5;

export const DEMOS: readonly Demo[] = [
  {
    id: 'br',
    name: '交流から直流への変換',
    kind: 'pn',
    count: 4,
    rows: ['src', 'cap'],
    slow: 200,
    dt: 1e-4,
    span: 0.04,
    full: 0.1,
    /* 1 = 電源の左、0 = 電源の右、2 = 直流の +、3 = 直流の − */
    net: () =>
      new Net(
        [
          dio(1, 2, 0),
          dio(0, 2, 1),
          dio(3, 1, 2),
          dio(3, 0, 3),
          {
            t: 'v',
            a: 1,
            b: 0,
            v: (t) => (S.src === 'ac' ? 12 * sin(t) : 12),
            rs: () => (S.src === 'ac' ? 1.5 : 0.5),
          },
          { t: 'r', a: 2, b: 3, r: 120 },
          { t: 'c', a: 2, b: 3, c: () => (S.cap ? 220e-6 : 1e-12) },
        ],
        3,
      ),
    title: '電源と電球の電圧',
    waves: [wave('電源', at(1), '--ink-3'), wave('電球', (n) => n.x[2] - n.x[3])],
    range: [-13, 13],
    top: 100,
  },
  {
    id: 'guard',
    name: '電池の逆接続の防止',
    kind: 'sb',
    count: 1,
    rows: ['pole', 'has'],
    slow: 1,
    dt: 1 / 60,
    span: 6,
    full: 0.1,
    net: () =>
      new Net(
        [
          loose(1, 2),
          { t: 'v', a: 1, b: 0, v: () => (S.pole === 'ok' ? 6 : -6), rs: 0.1 },
          { t: 'r', a: 2, b: 0, r: 120 },
          { t: 'r', a: 1, b: 2, r: () => (S.has ? 1e12 : 0.02) },
        ],
        2,
      ),
    title: '電池と機器の電圧',
    waves: [wave('電池', at(1), '--ink-3'), wave('機器', at(2))],
    range: [-7, 7],
    top: 100,
  },
  {
    id: 'fly',
    name: 'コイルのサージの吸収',
    kind: 'pn',
    count: 1,
    rows: ['sw', 'has'],
    slow: 200,
    dt: 2e-5,
    span: 0.05,
    full: 0.1,
    net: () =>
      new Net(
        [
          loose(0, 2),
          { t: 'v', a: 1, b: 0, v: () => 12, rs: 0.5 },
          { t: 's', a: 1, b: 2, on: () => S.sw },
          { t: 'r', a: 2, b: 3, r: COIL_R },
          { t: 'l', a: 3, b: 0, l: COIL_L },
        ],
        3,
      ),
    title: 'スイッチの電圧',
    waves: [wave('スイッチ', (n) => Math.abs(n.v(2)))],
    range: [0, 15],
    top: 100,
  },
  {
    id: 'zener',
    name: '電圧の安定化',
    kind: 'zd',
    count: 1,
    rows: ['vin', 'wave', 'load'],
    slow: 1,
    dt: 1 / 60,
    span: 6,
    full: 0.1,
    net: () =>
      new Net(
        [
          dio(0, 2, 0),
          { t: 'v', a: 1, b: 0, v: (t) => Math.max(0, S.vin + (S.wave ? SWING * Math.sin(t * 2.4) : 0)), rs: 0.1 },
          { t: 'r', a: 1, b: 2, r: 100 },
          { t: 'r', a: 2, b: 0, r: () => (S.load ? 120 : 1e9) },
        ],
        2,
      ),
    title: '入力と出力の電圧',
    waves: [wave('入力', at(1), '--ink-3'), wave('出力', at(2))],
    range: [0, 18],
    top: 100,
  },
  {
    id: 'clip',
    name: '信号の大きさの制限',
    kind: 'pn',
    count: 2,
    rows: ['amp'],
    slow: 200,
    dt: 1e-4,
    span: 0.04,
    full: 0.012,
    net: () =>
      new Net(
        [
          dio(2, 0, 0),
          dio(0, 2, 1),
          { t: 'v', a: 1, b: 0, v: (t) => S.amp * sin(t), rs: 1 },
          { t: 'r', a: 1, b: 2, r: 1000 },
          { t: 'r', a: 2, b: 0, r: 100e3 },
        ],
        2,
      ),
    title: '入力と出力の電圧',
    waves: [wave('入力', at(1), '--ink-3'), wave('出力', at(2))],
    range: [-11, 11],
    top: 10,
  },
  {
    id: 'light',
    name: '明るさの測定',
    kind: 'ph',
    count: 1,
    rows: ['lux'],
    slow: 1,
    dt: 1 / 60,
    span: 6,
    full: 1e-4,
    net: () =>
      new Net(
        [dio(2, 1, 0, () => S.lux), { t: 'v', a: 1, b: 0, v: () => 4.5, rs: 0.5 }, { t: 'r', a: 2, b: 0, r: 100e3 }],
        2,
      ),
    title: '出力の電圧',
    waves: [wave('出力', at(2))],
    range: [0, 6],
    top: 0.1,
  },
  {
    id: 'tune',
    name: '放送局の選択',
    kind: 'vc',
    count: 1,
    rows: ['vt'],
    slow: 1,
    dt: 1 / 60,
    span: 6,
    full: 0.1,
    net: () =>
      new Net([dio(0, 2, 0), { t: 'v', a: 1, b: 0, v: () => S.vt, rs: 0.5 }, { t: 'r', a: 1, b: 2, r: 100e3 }], 2),
    title: '受信の強さ',
    waves: [],
    range: [0, 1],
    top: 100,
  },
];
export const demoOf = (id: string): Demo => DEMOS.find((d) => d.id === id) ?? DEMOS[0];

/* ---------- 放送局の選択 ---------- */
/** 1 本目のダイオードに掛かる逆方向の電圧 [V] */
export const back = (n: Net): number => Math.max(0, -S.dirs[0] * n.v(0));
/** 同調回路のコイル [H] と、可変容量ダイオードのほかの静電容量 [pF] */
const COIL = 53e-9,
  REST = 43;
/** 逆方向の電圧 vr [V] で選ぶ周波数 [MHz] */
export const tuned = (vr: number): number => 1 / (2 * Math.PI * Math.sqrt(COIL * (farad(vr) + REST) * 1e-12)) / 1e6;
/** 架空の放送局の周波数 [MHz] */
export const STATIONS = [79.5, 85, 91.5] as const;
/** f0 [MHz] に合わせたときの、周波数 f [MHz] の電波の強さ（0〜1） */
export const gain = (f: number, f0: number): number => 1 / Math.sqrt(1 + (2 * 55 * ((f - f0) / f0)) ** 2);
/** 放送局を受信できているとみなす強さ */
export const HEARD = 0.5;
/** f0 [MHz] に合わせたときに最も強い局の番号と強さ */
export function best(f0: number): { k: number; g: number } {
  const gs = STATIONS.map((s) => gain(s, f0)),
    g = Math.max(...gs);
  return { k: gs.indexOf(g), g };
}
