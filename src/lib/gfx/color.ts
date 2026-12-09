/** 色の計算（DOM に依存しない）: 色温度の色、2 色の混色 */
import type { Vec3 } from './brdf';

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
  const r = Math.max(0, 3.2406 * X - 1.5372 - 0.4986 * Z),
    g = Math.max(0, -0.9689 * X + 1.8758 + 0.0415 * Z),
    bl = Math.max(0, 0.0557 * X - 0.204 + 1.057 * Z),
    l = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  return [r / l, g / l, bl / l];
}

/** a と b を u で混ぜる（#rrggbb か #rgb。結果は rgb(r,g,b)） */
export function mix(a: string, b: string, u: number): string {
  const p = (h: string) => {
    const x = h.replace('#', '');
    return x.length === 3
      ? [...x].map((ch) => Number.parseInt(ch + ch, 16))
      : [0, 2, 4].map((i) => Number.parseInt(x.slice(i, i + 2), 16));
  };
  const A = p(a),
    B = p(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * u)).join(',')})`;
}
