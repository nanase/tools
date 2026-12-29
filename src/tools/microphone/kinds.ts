/** マイクの種類と、周波数特性・カーボン型のひずみの計算。特性の出典は SOURCES.md */
import { dbToAmp } from '@lib/num/db';

export type MicId = 'dyn' | 'con' | 'rib' | 'mems' | 'car';
/** 種類ごとの周波数特性 [Hz, dB]。点の間は対数の周波数で直線にする */
export type Curve = readonly (readonly [number, number])[];
export interface Kind {
  id: MicId;
  name: string;
  say: string;
  /** 膜の位置が電圧に比例するか（false なら膜の速さが比例する） */
  place: boolean;
  curve: Curve;
}
export const KINDS: readonly Kind[] = [
  {
    id: 'dyn',
    name: 'ダイナミック型',
    say: '膜に付いたコイルが磁石のすき間で動くと電圧が生まれる',
    place: false,
    curve: [
      [20, -24],
      [35, -14],
      [50, -8],
      [80, -3],
      [110, 0],
      [400, 0],
      [700, -0.4],
      [1000, 0],
      [2000, 1.5],
      [3500, 4.4],
      [5000, 5],
      [6500, 4],
      [8000, 1],
      [10000, 3.6],
      [11500, 4],
      [13000, 0],
      [15000, -6.5],
      [20000, -22],
    ],
  },
  {
    id: 'con',
    name: 'コンデンサ型',
    say: '電気をためた膜と電極の間隔が変わると電圧が変わる',
    place: true,
    curve: [
      [20, -7.9],
      [30, -5],
      [50, -1.5],
      [75, 0],
      [1000, 0],
      [4500, 0],
      [6000, 0.7],
      [7500, 2],
      [9000, 2.4],
      [10500, 2],
      [12500, 0],
      [15000, -3.5],
      [20000, -9.7],
    ],
  },
  {
    id: 'rib',
    name: 'リボン型',
    say: '磁極の間で揺れる薄いアルミのリボンに電圧が生まれる',
    place: false,
    curve: [
      [20, -3],
      [40, -1],
      [200, -0.6],
      [500, -0.1],
      [1000, 0],
      [2000, -0.6],
      [2900, -1.7],
      [3600, -1.1],
      [4200, -1.3],
      [5300, -0.7],
      [6400, -1.8],
      [7000, -3.2],
      [8200, -5.7],
      [9000, -6.5],
      [10000, -6.4],
      [11700, -5],
      [12500, -5.8],
      [14000, -9.7],
      [16300, -13.5],
      [20000, -12.7],
    ],
  },
  {
    id: 'mems',
    name: 'スマートフォン',
    say: 'コンデンサ型と同じしくみを数 mm の部品に収めている',
    place: true,
    curve: [
      [20, -4.5],
      [28, -3],
      [60, -0.5],
      [200, 0],
      [5000, 0],
      [8000, 1],
      [12000, 3],
      [15000, 4.5],
      [18000, 6],
      [20000, 5],
    ],
  },
  {
    id: 'car',
    name: '昔の電話機',
    say: '炭素の粒が押されると電流が流れやすくなる',
    place: true,
    curve: [
      [20, -68],
      [140, -28],
      [200, -21],
      [300, -11],
      [380, -7],
      [440, -8.2],
      [500, -2.8],
      [600, -2.2],
      [800, -2],
      [1000, 0],
      [1100, 1.3],
      [1400, 4],
      [1700, 6.5],
      [1950, 7.3],
      [2300, 6],
      [2800, 3.6],
      [3200, 6.1],
      [3500, -1],
      [4000, -9.5],
      [5000, -24],
      [20000, -70],
    ],
  },
];
export const kind = (id: MicId): Kind => KINDS.find((k) => k.id === id) as Kind;
/** 周波数 f [Hz] の感度 [dB]。範囲の外は端の値 */
export function level(c: Curve, f: number): number {
  if (f <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++)
    if (f <= c[i][0]) {
      const [a, b] = [c[i - 1], c[i]];
      return a[1] + ((b[1] - a[1]) * Math.log(f / a[0])) / Math.log(b[0] / a[0]);
    }
  return c[c.length - 1][1];
}
/** 特性どおりの直線位相の応答（長さ n。中央が時刻 0） */
export function taps(c: Curve, rate: number, n = 2048): Float32Array<ArrayBuffer> {
  const h = new Float32Array(n),
    m = n / 2,
    g = Array.from({ length: m + 1 }, (_, k) => (k ? dbToAmp(level(c, (k * rate) / n)) : 0));
  for (let i = 0; i < n; i++) {
    const t = i - m;
    let s = g[0] + g[m] * Math.cos(Math.PI * t);
    for (let k = 1; k < m; k++) s += 2 * g[k] * Math.cos((2 * Math.PI * k * t) / n);
    h[i] = (s / n) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  }
  return h;
}
/** カーボン型のひずみ。押されたときの電流の増え方が、戻るときより大きい */
export const bendOf = (x: number): number => x / (1 - 0.5 * Math.max(-1.6, Math.min(1.3, x)));
