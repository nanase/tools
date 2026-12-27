/**
 * 星の光の色（DOM に依存しない）。黒体放射（プランクの式）に CIE 1931 の等色関数を掛けて
 * 波長ごとの線形 sRGB の重みにし、全部の和の輝度 Y を 1 にそろえる
 */
import { cmf, xyzToRgb } from '@lib/gfx/color';
import type { Band } from './optics';

/** 黒体の分光放射輝度（相対値）。λ は nm、T は K */
export function planck(nm: number, T: number): number {
  const l = nm * 1e-9,
    c2 = 1.438777e-2;
  return 1 / (l ** 5 * (Math.exp(c2 / (l * T)) - 1));
}

/**
 * 色温度 T の星の光を、nm0〜nm1 を等分した n 個の波長域に分ける。
 * 同じ温度の星を白（D65）と見なすよう、輝度で割ったあと 6500 K の色で割る
 */
export function starBands(T: number, n: number, nm0 = 400, nm1 = 700): Band[] {
  const nms = Array.from({ length: n }, (_, i) => (n === 1 ? (nm0 + nm1) / 2 : nm0 + ((nm1 - nm0) * i) / (n - 1)));
  const xyz = (t: number) => nms.map((nm) => cmf(nm).map((v) => v * planck(nm, t)) as [number, number, number]);
  const sum = (a: [number, number, number][]) => [0, 1, 2].map((k) => a.reduce((s, v) => s + v[k], 0));
  /* 6500 K の和の sRGB を (1, 1, 1) にする係数 */
  const wp = xyzToRgb(sum(xyz(6500)) as [number, number, number]);
  const c = xyz(T),
    Y = sum(c)[1],
    wY = sum(xyz(6500))[1];
  return nms.map((nm, i) => {
    const v = xyzToRgb(c[i]);
    return { nm, rgb: [(v[0] / Y) * (wY / wp[0]), (v[1] / Y) * (wY / wp[1]), (v[2] / Y) * (wY / wp[2])] as const };
  });
}
