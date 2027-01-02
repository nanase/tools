/**
 * プリズムで分けた光が当たる位置と、その位置の光の強さ。
 * 位置 u は左端（370 nm）が 0、右端（2600 nm）が 1 で、BK7 ガラスの屈折率の変化に比例させる
 */
import { cmf, xyzToRgb } from '@lib/gfx/color';
import { clamp } from '@lib/num/clamp';
import { CATALOG, sellmeier } from '@lib/optics/glass';
import { emission, type RGB, tint } from './light';

/** 図の左端と右端の波長 [nm] */
export const ENDS = [370, 2600] as const;

const BK7 = CATALOG['N-BK7'];
const index = (nm: number): number => sellmeier(BK7, nm / 1000);
const [N0, N1] = ENDS.map(index);
/** 波長 → 位置 */
export const placeOf = (nm: number): number => (N0 - index(nm)) / (N0 - N1);

const CELLS = 400;
/** 位置 → 波長の表。placeOf は単調に増えるので二分法で求める */
const TABLE = Float64Array.from({ length: CELLS + 1 }, (_, i) => {
  let [a, b]: [number, number] = [...ENDS];
  for (let k = 0; k < 40; k++) {
    const m = (a + b) / 2;
    if (placeOf(m) < i / CELLS) a = m;
    else b = m;
  }
  return a;
});
export function waveAt(u: number): number {
  const q = clamp(u * CELLS, 0, CELLS - 1e-3);
  const i = Math.floor(q);
  return TABLE[i] + (TABLE[i + 1] - TABLE[i]) * (q - i);
}

/** 波長ごとの強さを、位置ごとの強さに直す係数。赤外線の側ほど狭い所に集まる。BK7 が吸収する 2.5 µm の先は弱める */
const crowd = (nm: number): number =>
  2 / Math.abs(placeOf(nm + 1) - placeOf(nm - 1)) / (1 + Math.exp((nm - 2480) / 60));
function power(u: number, T: number): number {
  if (u < 0 || u > 1) return 0;
  const nm = waveAt(u);
  return emission(nm, T) * crowd(nm);
}
/** 強さの基準。家庭用電球の標準の温度での最大 */
const TOP = Array.from({ length: 201 }, (_, i) => power(i / 200, 2772)).reduce((a, b) => Math.max(a, b));

/** 室温と、温度計の上がり幅の最大 [℃]。上がり幅は見やすさで決めた */
export const ROOM = 20;
export const RISE = 6;
/** 温度計の球の幅。位置の差で表す */
const BULB = 0.022;
/** 位置 u に置いた温度計が落ち着く温度 [℃]。T はフィラメントの温度 [K] */
export function reading(u: number, T: number): number {
  let sum = 0;
  for (let k = -2; k <= 2; k++) sum += power(u + (k * BULB) / 2, T);
  return ROOM + (sum / 5 / TOP) * RISE;
}

/** 1 つの波長の色（線形）。画面で出せない色は、白を足して収める */
export function pure(nm: number): RGB {
  const m = cmf(nm);
  return xyzToRgb(m).map((v) => Math.max(0, v) + 0.03 * m[1]) as RGB;
}
/** 光の帯を描く分割の数 */
export const CELLS_WIDE = 1024;
const STRIP = Array.from({ length: CELLS_WIDE }, (_, i) => {
  const nm = waveAt((i + 0.5) / CELLS_WIDE);
  return {
    nm,
    k: crowd(nm) / TOP,
    c: nm < 780 ? pure(nm) : ([0, 0, 0] as RGB),
    /** 可視光の端から立ち上げる、赤外線の濃さ */
    ir: clamp((nm - 690) / 25, 0, 1),
  };
});
const INFRARED: RGB = [0.2, 0.2, 0.215];
/**
 * 左から右への光の色（線形の RGB を CELLS_WIDE 個）。ir は赤外線を灰色で見せるか。
 * gain は可視光と赤外線の明るさ
 */
export function strip(T: number, ir: boolean, gain: readonly [number, number]): Float32Array {
  const out = new Float32Array(CELLS_WIDE * 3);
  for (const [i, s] of STRIP.entries()) {
    const p = emission(s.nm, T) * s.k;
    for (let j = 0; j < 3; j++) out[i * 3 + j] = s.c[j] * p * gain[0] + (ir ? INFRARED[j] * s.ir * p * gain[1] : 0);
  }
  return out;
}
/** プリズムに入る前の光の色（線形）。いちばん強い色を 1 にし、少し白に寄せる */
export function beamColor(T: number): RGB {
  const c = tint(T);
  const top = Math.max(...c);
  return c.map((v) => 0.175 + (0.825 * v) / top) as RGB;
}
