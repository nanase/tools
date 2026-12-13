/** 色の計算（DOM に依存しない）: sRGB の変換、等色関数と XYZ → 線形 sRGB、色温度の色、色の文字列の解析、2 色の混色 */
import type { Vec3 } from './brdf';

/** sRGB の値（0〜1）→ 線形。範囲の外は切らない（切るかどうかは呼び出し側が決める） */
export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** 線形 → sRGB の値。範囲の外は切らない（切るか 8 bit に丸めるかは呼び出し側が決める） */
export function linearToSrgb(v: number): number {
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
}

/** 表示の色（#rrggbb）→ 線形 sRGB */
export function hexToLinear(hex: string): Vec3 {
  const c = (i: number): number => srgbToLinear(Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  return [c(1), c(3), c(5)];
}

/** 等色関数の多峰ガウス 1 つ分: [重み, 中心 nm, 中心より短い側の幅, 長い側の幅]。重みが負の山は引く */
type Lobe = readonly [w: number, m: number, s1: number, s2: number];
/**
 * CIE 1931 の等色関数 x̄・ȳ・z̄ の多峰ガウスの近似（Wyman・Sloan・Shirley, 2013）。
 * GLSL の断片（glsl-color.ts）もこの表から作る
 */
export const CMF_LOBES: readonly [readonly Lobe[], readonly Lobe[], readonly Lobe[]] = [
  [
    [1.056, 599.8, 37.9, 31.0],
    [0.362, 442.0, 16.0, 26.7],
    [-0.065, 501.1, 20.4, 26.2],
  ],
  [
    [0.821, 568.8, 46.9, 40.5],
    [0.286, 530.9, 16.3, 31.1],
  ],
  [
    [1.217, 437.0, 11.8, 36.0],
    [0.681, 459.0, 26.0, 13.8],
  ],
];

/** 波長 nm の XYZ（等色関数） */
export function cmf(nm: number): [number, number, number] {
  const sum = (lobes: readonly Lobe[]): number => {
    let s = 0;
    for (const [w, m, s1, s2] of lobes) {
      const t = (nm - m) / (nm < m ? s1 : s2);
      s += w * Math.exp(-0.5 * t * t);
    }
    return s;
  };
  return [sum(CMF_LOBES[0]), sum(CMF_LOBES[1]), sum(CMF_LOBES[2])];
}

/** XYZ → 線形 sRGB の行列（行ごと）。GLSL の断片（glsl-color.ts）もこの行列から作る */
export const XYZ_TO_SRGB: [[number, number, number], [number, number, number], [number, number, number]] = [
  [3.2406, -1.5372, -0.4986],
  [-0.9689, 1.8758, 0.0415],
  [0.0557, -0.204, 1.057],
];

/** XYZ → 線形 sRGB。sRGB の外の色は負の成分になる（切るかどうかは呼び出し側が決める） */
export function xyzToRgb([X, Y, Z]: readonly [number, number, number]): [number, number, number] {
  const [r, g, b] = XYZ_TO_SRGB;
  return [r[0] * X + r[1] * Y + r[2] * Z, g[0] * X + g[1] * Y + g[2] * Z, b[0] * X + b[1] * Y + b[2] * Z];
}

/**
 * 色温度から、輝度 1 の線形 sRGB へ。プランク軌跡の xy は Kang ら 2002 の 3 次の近似（1667〜25000 K）。
 * 負になる成分は 0 にする
 */
export function kelvinRgb(T: number): Vec3 {
  const a = 1e9 / T ** 3,
    b = 1e6 / T ** 2,
    c = 1e3 / T;
  const x =
    T <= 4000
      ? -0.2661239 * a - 0.234358 * b + 0.8776956 * c + 0.17991
      : -3.0258469 * a + 2.1070379 * b + 0.2226347 * c + 0.24039;
  const y =
    T <= 2222
      ? -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683
      : T <= 4000
        ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
        : 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  const X = x / y,
    Z = (1 - x - y) / y;
  const [r0, g0, b0] = xyzToRgb([X, 1, Z]),
    r = Math.max(0, r0),
    g = Math.max(0, g0),
    bl = Math.max(0, b0),
    l = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  return [r / l, g / l, bl / l];
}

/**
 * 色の文字列（#rrggbb・#rgb・rgb()）→ [r, g, b]（0〜255）。前後の空白は除き、読めない 16 進の成分は 0 にする。
 * 空の文字列（CSS 変数を読む前など）は NaN にする。canvas は NaN を含む色の指定を無視する
 */
export function parseRgb(s: string): [number, number, number] {
  const h = s.trim();
  if (!h) return [Number.NaN, Number.NaN, Number.NaN];
  if (h.startsWith('#')) {
    const x = h.length === 4 ? [...h.slice(1)].map((c) => c + c).join('') : h.slice(1, 7);
    return [0, 2, 4].map((i) => Number.parseInt(x.slice(i, i + 2), 16) || 0) as [number, number, number];
  }
  const m = h.match(/[\d.]+/g) ?? ['0', '0', '0'];
  return [Number(m[0]), Number(m[1]), Number(m[2])];
}

/**
 * 16 進の色（#rgb・#rrggbb）→ [r, g, b]（0〜255）。読めなければ null。
 * 読めないときに元の色のまま使う・既定の色へ替えるなど、呼び出し側が分けたいときに使う（parseRgb は読めない成分を 0 にする）
 */
export function parseHex(s: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** [r, g, b] の a と b を u で混ぜた rgb(r,g,b) */
export function mixRgb(a: Vec3, b: Vec3, u: number): string {
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * u)).join(',')})`;
}

/** a と b を u で混ぜる（parseRgb が読める色の文字列。結果は rgb(r,g,b)） */
export function mix(a: string, b: string, u: number): string {
  return mixRgb(parseRgb(a), parseRgb(b), u);
}
