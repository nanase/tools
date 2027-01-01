/** 回路例の条件と、解く回路のつながり。図の配置は boards.ts */
import { type El, Net } from '@lib/circuit/net';

export type DemoId = 'ripple' | 'hold' | 'flash' | 'bounce' | 'treble';
export interface Wave {
  name: string;
  f: (n: Net) => number;
}
export interface Demo {
  id: DemoId;
  name: string;
  note: string;
  /** 選べる静電容量と初めの値 [µF] */
  caps: readonly number[];
  c0: number;
  /** 何倍に遅く再生するか */
  slow: number;
  /** 計算の刻み・波形の長さ・波形の 1 目盛り [s] */
  dt: number;
  span: number;
  tick: number;
  tickText: string;
  /** 見せる前に進めておく時間 [s] */
  warm: number;
  /** 波形に出る前の時間を進める刻み [s]。省くと dt。充電を待つだけの長い時間を早く計算する */
  rough?: number;
  /** 1 A の電流で、粒が画面の 1 秒に進む長さ [回路図の単位] */
  pace: number;
  title: string;
  /** 比べる元の波形（なければ省く）と、比べる波形 */
  src?: Wave;
  out: Wave;
  range: readonly [number, number];
  unit: 'V' | 'A';
}

/** 2 つの回路に共通の操作 */
export interface Ops {
  /** 静電容量 [µF] */
  c: number;
  /** 電源のスイッチ */
  on: boolean;
  /** ボタンの接点が閉じているか */
  press: boolean;
  /** ボタンの接点が開閉する時刻 [s]。閉じる時刻から始まり、開く時刻と交互に並ぶ */
  edges: readonly number[];
  /** ボタンを押した回数 */
  taps: number;
}
export const newOps = (c: number): Ops => ({ c, on: true, press: false, edges: [], taps: 0 });
/** 時刻 t に接点が閉じているか */
export const closed = (edges: readonly number[], t: number): boolean => edges.filter((e) => t >= e).length % 2 === 1;

/** 1 つの回路の状態 */
export interface Run {
  net: Net;
  /** 部品ごとに、通った電荷 [C] */
  q: number[];
  /** コンデンサがあるか */
  has: boolean;
  /** カウンタの値 */
  count: number;
  /** カウンタの入力が L か */
  low: boolean;
  /** ボタンを押してからの最大の電流 [A] */
  peak: number;
}

/* ---------- ダイオードと LED ---------- */
/** v = nV · ln(1 + i / Is) + i · Rs の定数 */
interface Curve {
  is: number;
  nv: number;
  rs: number;
}
/** 整流用（1N4007）。ほかの 2 つは、よくある順電圧に合わせた仮の値 */
export const RECT: Curve = { is: 2.33e-8, nv: 0.0478, rs: 0.05 },
  RED: Curve = { is: 1e-18, nv: 0.05, rs: 8 },
  WHITE: Curve = { is: 1e-20, nv: 0.063, rs: 1.5 };
/** 電圧 v [V] のときの電流 [A]。上の式を二分法で i について解く */
export function diode(v: number, { is, nv, rs }: Curve): number {
  if (v <= 0) return is * (Math.exp(v / nv) - 1);
  let [lo, hi] = [0, v / rs];
  for (let k = 0; k < 60; k++) {
    const i = (lo + hi) / 2;
    if (nv * Math.log1p(i / is) + i * rs > v) hi = i;
    else lo = i;
  }
  return lo;
}

/** 74HC14 を 5 V で使うときのしきい値 [V]。4.5 V での代表値 2.5 V・1.6 V を電源の電圧に比例させた */
export const VTP = (2.5 / 4.5) * 5,
  VTN = (1.6 / 4.5) * 5;
/** アンプが出す低い音と高い音 [Hz]・[V] */
const LOW = { f: 200, a: 4 },
  HIGH = { f: 5000, a: 1.5 };
const TAU = 2 * Math.PI,
  /** 開いた接点の抵抗 [Ω] */
  OPEN = 1e9;

export const DEMOS: readonly Demo[] = [
  {
    id: 'ripple',
    name: '整流後の電圧の平滑化',
    note: '電源回路の平滑コンデンサ',
    caps: [47, 100, 220, 470, 1000, 2200],
    c0: 470,
    slow: 60,
    dt: 1e-4,
    span: 0.08,
    tick: 0.008,
    tickText: '8 ms',
    warm: 0.12,
    pace: 550,
    title: '電球の電圧',
    src: { name: '交流電源', f: (n) => n.x[1] },
    out: { name: '電球', f: (n) => n.x[2] },
    range: [-13, 13],
    unit: 'V',
  },
  {
    id: 'hold',
    name: '電源を切った後の LED の点灯',
    note: '蓄えた電荷で点灯を続ける',
    caps: [470, 1000, 2200, 4700, 10000],
    c0: 2200,
    slow: 1,
    dt: 1 / 120,
    span: 10,
    tick: 1,
    tickText: '1 秒',
    warm: 14,
    pace: 12500,
    title: 'LED 回路の電圧',
    out: { name: 'LED 回路', f: (n) => n.x[2] },
    range: [0, 6],
    unit: 'V',
  },
  {
    id: 'flash',
    name: 'LED のフラッシュ発光',
    note: '蓄えた電荷で一瞬だけ強く発光させる',
    caps: [220, 470, 1000, 2200, 4700],
    c0: 2200,
    slow: 100,
    dt: 5e-5,
    span: 0.09,
    tick: 0.015,
    tickText: '15 ms',
    warm: 0.9,
    rough: 1e-3,
    pace: 450,
    title: 'LED の電流',
    out: { name: 'LED', f: (n) => n.i[3] },
    /* 上の端は、電流の大きさに合わせて circuit.ts が決める */
    range: [0, 0.1],
    unit: 'A',
  },
  {
    id: 'bounce',
    name: '押しボタンのチャタリング防止',
    note: '接点の細かいオン・オフによる数え間違いを防ぐ',
    caps: [0.01, 0.047, 0.1, 0.47, 1],
    c0: 1,
    slow: 100,
    dt: 2e-5,
    span: 0.1,
    tick: 0.01,
    tickText: '10 ms',
    warm: 0.1,
    pace: 60000,
    title: 'カウンタの入力電圧',
    out: { name: '入力', f: (n) => n.x[2] },
    range: [0, 6],
    unit: 'V',
  },
  {
    id: 'treble',
    name: '高音用スピーカの低音カット',
    note: 'コンデンサによるハイパスフィルタ',
    caps: [2.2, 4.7, 10, 22, 47],
    c0: 4.7,
    slow: 1000,
    dt: 4e-6,
    span: 0.01,
    tick: 0.002,
    tickText: '2 ms',
    warm: 0.012,
    pace: 400,
    title: 'スピーカの電圧',
    /* コンデンサなしのスピーカの電圧と重なるので、アンプの出力は描かない */
    out: { name: 'スピーカ', f: (n) => n.x[2] },
    range: [-6, 6],
    unit: 'V',
  },
];
export const demoOf = (id: DemoId): Demo => DEMOS.find((d) => d.id === id) ?? DEMOS[0];

/** 回路 id の部品と、基準を除く節点の数。c はコンデンサの静電容量 [F]。コンデンサなしの回路では、ごく小さな値にする */
function parts(id: DemoId, has: boolean, ops: Ops): [El[], number] {
  const c = (): number => (has ? ops.c * 1e-6 : 1e-12),
    led = (k: Curve) => (u: number) => diode(u, k);
  switch (id) {
    case 'ripple':
      /* 1 = 交流電源、2 = 電球の上 */
      return [
        [
          { t: 'v', a: 1, b: 0, v: (t) => 12 * Math.sin(TAU * 50 * t), rs: 4 },
          { t: 'd', a: 1, b: 2, f: led(RECT) },
          { t: 'r', a: 2, b: 0, r: 120 },
          { t: 'c', a: 2, b: 0, c },
        ],
        2,
      ];
    case 'hold':
      /* 1 = 電源、2 = スイッチの後、3 = 抵抗と LED の間。220 Ω は突入電流を抑える */
      return [
        [
          { t: 'v', a: 1, b: 0, v: () => 5, rs: 1 },
          { t: 'r', a: 1, b: 2, r: () => (ops.on ? 220 : OPEN) },
          { t: 'r', a: 2, b: 3, r: 1000 },
          { t: 'd', a: 3, b: 0, f: led(RED) },
          { t: 'c', a: 2, b: 0, c },
          /* スイッチを切った後に、どこにもつながらない点の電圧を 0 V へ落ち着かせる */
          { t: 'r', a: 2, b: 0, r: 2e6 },
        ],
        3,
      ];
    case 'flash':
      /* 1 = 電源、2 = コンデンサの上、3 = LED の上。2.2 Ω は放電の電流を抑える */
      return [
        [
          { t: 'v', a: 1, b: 0, v: () => 5, rs: 0.5 },
          { t: 'r', a: 1, b: 2, r: 47 },
          { t: 'r', a: 2, b: 3, r: () => (ops.press ? 2.2 : OPEN) },
          { t: 'd', a: 3, b: 0, f: led(WHITE) },
          { t: 'c', a: 2, b: 0, c },
        ],
        3,
      ];
    case 'bounce':
      /* 1 = 電源、2 = カウンタの入力。1 kΩ は放電の電流から接点を守る */
      return [
        [
          { t: 'v', a: 1, b: 0, v: () => 5, rs: 0.5 },
          { t: 'r', a: 1, b: 2, r: 10e3 },
          { t: 'r', a: 2, b: 0, r: () => (ops.press ? 1000 : OPEN) },
          { t: 'c', a: 2, b: 0, c },
        ],
        2,
      ];
    case 'treble':
      /* 1 = アンプの出力、2 = スピーカ */
      return [
        [
          {
            t: 'v',
            a: 1,
            b: 0,
            v: (t) => LOW.a * Math.sin(TAU * LOW.f * t) + HIGH.a * Math.sin(TAU * HIGH.f * t),
            rs: 0.1,
          },
          has ? { t: 'c', a: 1, b: 2, c } : { t: 'r', a: 1, b: 2, r: 0.01 },
          { t: 'r', a: 2, b: 0, r: 8 },
        ],
        2,
      ];
  }
}
/** 回路 id を、コンデンサあり（has）かなしで組む */
export function start(id: DemoId, has: boolean, ops: Ops): Run {
  const [els, n] = parts(id, has, ops);
  return { net: new Net(els, n), q: els.map(() => 0), has, count: 0, low: false, peak: 0 };
}
