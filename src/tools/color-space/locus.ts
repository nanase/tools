/**
 * スペクトルの軌跡と主波長（DOM に依存しない）。
 * 軌跡は CIE 1931 2° 標準観測者の色度座標 x, y（CIE 15:2004 の表、380〜700 nm を 5 nm ごと。SOURCES.md）。
 * 間の 1 nm ごとは Catmull-Rom の曲線で補う
 */
import { W65 } from './color';

const LOCUS5: readonly (readonly [number, number])[] = [
  [0.1741, 0.005],
  [0.174, 0.005],
  [0.1738, 0.0049],
  [0.1736, 0.0049],
  [0.1733, 0.0048],
  [0.173, 0.0048],
  [0.1726, 0.0048],
  [0.1721, 0.0048],
  [0.1714, 0.0051],
  [0.1703, 0.0058],
  [0.1689, 0.0069],
  [0.1669, 0.0086],
  [0.1644, 0.0109],
  [0.1611, 0.0138],
  [0.1566, 0.0177],
  [0.151, 0.0227],
  [0.144, 0.0297],
  [0.1355, 0.0399],
  [0.1241, 0.0578],
  [0.1096, 0.0868],
  [0.0913, 0.1327],
  [0.0687, 0.2007],
  [0.0454, 0.295],
  [0.0235, 0.4127],
  [0.0082, 0.5384],
  [0.0039, 0.6548],
  [0.0139, 0.7502],
  [0.0389, 0.812],
  [0.0743, 0.8338],
  [0.1142, 0.8262],
  [0.1547, 0.8059],
  [0.1929, 0.7816],
  [0.2296, 0.7543],
  [0.2658, 0.7243],
  [0.3016, 0.6923],
  [0.3373, 0.6589],
  [0.3731, 0.6245],
  [0.4087, 0.5896],
  [0.4441, 0.5547],
  [0.4788, 0.5202],
  [0.5125, 0.4866],
  [0.5448, 0.4544],
  [0.5752, 0.4242],
  [0.6029, 0.3965],
  [0.627, 0.3725],
  [0.6482, 0.3514],
  [0.6658, 0.334],
  [0.6801, 0.3197],
  [0.6915, 0.3083],
  [0.7006, 0.2993],
  [0.7079, 0.292],
  [0.714, 0.2859],
  [0.719, 0.2809],
  [0.723, 0.277],
  [0.726, 0.274],
  [0.7283, 0.2717],
  [0.73, 0.27],
  [0.7311, 0.2689],
  [0.732, 0.268],
  [0.7327, 0.2673],
  [0.7334, 0.2666],
  [0.734, 0.266],
  [0.7344, 0.2656],
  [0.7346, 0.2654],
  [0.7347, 0.2653],
];

/** 軌跡の最短・最長の波長 [nm] */
export const NM0 = 380,
  NM1 = 700;

/** 1 nm ごとの軌跡 [x, y, 波長 nm]（380〜700 nm の 321 点） */
export const LOCUS: readonly (readonly [number, number, number])[] = (() => {
  const out: [number, number, number][] = [];
  const P = (i: number) => LOCUS5[Math.max(0, Math.min(LOCUS5.length - 1, i))];
  for (let l = NM0; l <= NM1; l++) {
    const k = Math.min(Math.floor((l - NM0) / 5), LOCUS5.length - 2),
      t = (l - NM0) / 5 - k;
    const p0 = P(k - 1),
      p1 = P(k),
      p2 = P(k + 1),
      p3 = P(k + 2);
    const cr = (j: 0 | 1): number =>
      0.5 *
      (2 * p1[j] +
        (-p0[j] + p2[j]) * t +
        (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t +
        (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t * t * t);
    out.push([cr(0), cr(1), l]);
  }
  return out;
})();

/** 5 nm ごとの表の値（テストで補間が表を通るかを見る） */
export const locusTable = (nm: number): readonly [number, number] | undefined =>
  (nm - NM0) % 5 === 0 ? LOCUS5[(nm - NM0) / 5] : undefined;

/** 主波長の結果。comp は純紫軌跡に当たり、逆向きに引いた補色主波長であること。x・y は軌跡に当たった点 */
export interface Dominant {
  nm: number;
  comp: boolean;
  x: number;
  y: number;
}

/**
 * 主波長（CIE 15:2004 §9.1）: 白色点 D65 から色の点へ引いた半直線が軌跡に当たる波長。
 * 純紫軌跡（両端を結ぶ線）に当たるときは、逆向きに引いた補色主波長。白色点に近すぎる色（差 0.002 未満）は null
 */
export function dominant(x: number, y: number): Dominant | null {
  const dx = x - W65[0],
    dy = y - W65[1];
  if (Math.hypot(dx, dy) < 2e-3) return null;
  for (const s of [1, -1]) {
    let best: { t: number; nm: number; u: number; i: number } | null = null;
    for (let i = 0; i < LOCUS.length - 1; i++) {
      const [ax, ay, al] = LOCUS[i],
        [bx, by] = LOCUS[i + 1],
        ex = bx - ax,
        ey = by - ay;
      const den = s * dx * ey - s * dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const wx = ax - W65[0],
        wy = ay - W65[1];
      const t = (wx * ey - wy * ex) / den,
        u = (wx * s * dy - wy * s * dx) / den;
      if (t > 0 && u >= 0 && u <= 1 && (!best || t < best.t)) best = { t, nm: al + u, u, i };
    }
    if (best) {
      const [ax, ay] = LOCUS[best.i],
        [bx, by] = LOCUS[best.i + 1];
      return { nm: best.nm, comp: s < 0, x: ax + (bx - ax) * best.u, y: ay + (by - ay) * best.u };
    }
  }
  return null;
}
