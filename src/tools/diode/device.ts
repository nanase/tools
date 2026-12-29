/** ダイオード 5 種類の電圧・電流・空乏層・静電容量（25 ℃）。値はデータシートの表と特性曲線に合わせた */
import type { DiodeKind } from '@lib/circuit/board/shapes';
import { minus } from '@lib/num/format';

export interface Kind {
  id: DiodeKind;
  name: string;
  /** 値を合わせた製品 */
  part: string;
  /** 飽和電流 [A] */
  is: number;
  /** 電流が e 倍になる電圧 [V] */
  nv: number;
  /** 直列の抵抗 [Ω] */
  rs: number;
  /** 逆方向 5 V で漏れる電流 [A] */
  leak: number;
  /** 0 V のときの空乏層の幅。図の横幅に対する割合で、実際の幅ではない */
  w0: number;
  /** 0 V のときの接合の障壁 [V] */
  vbi: number;
  /** 図とグラフで上限とみなす電流 [A] */
  full: number;
}
export const KINDS: readonly Kind[] = [
  {
    id: 'pn',
    name: '整流用',
    part: '1N4007',
    is: 2.33e-8,
    nv: 0.0478,
    rs: 0.05,
    leak: 2e-8,
    w0: 0.085,
    vbi: 0.85,
    full: 0.1,
  },
  {
    id: 'sb',
    name: 'ショットキー',
    part: '1N5819',
    is: 9.84e-6,
    nv: 0.026,
    rs: 0.08,
    leak: 1e-5,
    w0: 0.06,
    vbi: 0.5,
    full: 0.1,
  },
  {
    id: 'zd',
    name: 'ツェナー',
    part: '1N4733A',
    is: 2.94e-13,
    nv: 0.0319,
    rs: 0.23,
    leak: 1e-8,
    w0: 0.036,
    vbi: 0.98,
    full: 0.1,
  },
  {
    id: 'ph',
    name: 'フォトダイオード',
    part: 'BPW21R',
    is: 1.1e-9,
    nv: 0.05,
    rs: 2.4,
    leak: 2e-9,
    w0: 0.12,
    vbi: 0.8,
    full: 1e-4,
  },
  /* 順方向の特性は資料にないので、ふつうのシリコンの値にした */
  {
    id: 'vc',
    name: '可変容量ダイオード',
    part: 'MV209',
    is: 2.3e-9,
    nv: 0.047,
    rs: 1,
    leak: 1e-10,
    w0: 0.055,
    vbi: 0.8,
    full: 0.1,
  },
];
export const kindOf = (id: string): Kind => KINDS.find((k) => k.id === id) ?? KINDS[0];

/** フォトダイオードの感度 [A/lx] */
export const LUX = 9e-9;
/** ツェナー電圧 [V] とそのときの電流 [A]。nz は曲線の立ち上がりで、49 mA で 7 Ω になる値 */
const VZ = 5.1,
  IZT = 0.049,
  NZ = 0.343;

/** 静電容量を資料で読める下限の、逆方向の電圧 [V] */
export const CV_MIN = 1.3;
/** MV209 の逆方向の電圧 [V] と静電容量 [pF]。データシートの図 1 から読んだ点を、電圧の対数でつなぐ */
const CV: readonly (readonly [number, number])[] = [
  [CV_MIN, 40],
  [2, 35],
  [3, 29],
  [5, 21],
  [7, 16],
  [10, 10],
  [15, 6],
];
/** 逆方向の電圧 vr [V] のときの静電容量 [pF]。CV_MIN 未満は、接合の容量の式で延ばした推定 */
export function farad(vr: number): number {
  if (vr <= CV_MIN) return CV[0][1] * ((CV_MIN + 0.8) / (Math.max(0, vr) + 0.8)) ** 0.35;
  const n = CV.findIndex(([v]) => v >= vr),
    m = n < 0 ? CV.length - 1 : n,
    [a, c] = CV[m - 1],
    [b, d] = CV[m];
  return c + ((d - c) * Math.log(vr / a)) / Math.log(b / a);
}

/** 増える関数 f が 0 になる所を [a, b] で探す */
function root(f: (x: number) => number, a: number, b: number): number {
  for (let i = 0; i < 48; i++) {
    const m = (a + b) / 2;
    if (f(m) > 0) b = m;
    else a = m;
  }
  return (a + b) / 2;
}
/** 降伏の指数の曲線。大きい所は接線でつなぐ */
const steep = (u: number): number => (u < 3.5 ? Math.exp(u) : Math.exp(3.5) * (u - 2.5));
/** 順方向に電流 i [A] が流れる電圧 [V] */
export const forwardV = (k: Kind, i: number): number => k.nv * Math.log1p(i / k.is) + i * k.rs;

/** 電圧 v [V]・明るさ lx のときの電流 [A]。逆方向は負 */
export function current(k: Kind, v: number, lx = 0): number {
  if (lx) return current(k, v) - LUX * lx;
  /* 回路の計算の途中で大きすぎる電圧が来るので、直列の抵抗だけの直線でつなぐ */
  if (v > 2) return current(k, 2) + (v - 2) / k.rs;
  if (v > 0) return Math.exp(root((x) => forwardV(k, Math.exp(x)) - v, -32, 7));
  if (v === 0) return 0;
  const leak = k.leak * Math.min(1, -v / 0.05) * (0.7 + 0.3 * Math.sqrt(-v / 5)),
    zener = k.id === 'zd' ? IZT * (steep((-v - VZ) / NZ) - Math.exp(-VZ / NZ)) : 0;
  return -leak - zener;
}
/** 電源 e [V] と抵抗 r [Ω] につないだときの、ダイオードの電圧と電流 */
export function series(k: Kind, e: number, r: number, lx = 0): { v: number; i: number } {
  if (!e && !lx) return { v: 0, i: 0 };
  const v = root((x) => current(k, x, lx) - (e - x) / r, Math.min(0, e), Math.max(lx ? 0.8 : 0, e));
  return { v, i: (e - v) / r };
}
/** 空乏層の幅。図の横幅に対する割合 */
export const depletion = (k: Kind, v: number): number =>
  k.id === 'vc' && v < 0 ? (k.w0 * farad(0)) / farad(-v) : k.w0 * Math.sqrt(Math.max(0.06, (k.vbi - v) / k.vbi));

/** 有効 n 桁。小数は 3 桁まで */
const digits = (x: number, n: number): string => x.toFixed(Math.min(3, Math.max(0, n - 1 - Math.floor(Math.log10(x)))));
/** 電流の表記。10 nA 未満は「ほぼ 0」 */
export function ampText(i: number): string {
  const a = Math.abs(i),
    s = i < 0 ? '−' : '';
  if (a === 0) return '0 mA';
  if (a < 1e-8) return 'ほぼ 0';
  if (a < 9.95e-7) return `${s}${digits(a * 1e6, 1)} µA`;
  if (a < 9.95e-5) return `${s}${digits(a * 1e6, 2)} µA`;
  if (a < 0.9995) return `${s}${digits(a * 1e3, a < 0.00995 ? 2 : 3)} mA`;
  return `${s}${a.toFixed(2)} A`;
}
/** 電圧の表記。d は小数の桁数で、丸めて 0 になる負の値には − を付けない */
export function voltText(v: number, d = 1): string {
  const s = v.toFixed(d);
  return `${minus(Number(s) === 0 ? s.replace('-', '') : s)} V`;
}
