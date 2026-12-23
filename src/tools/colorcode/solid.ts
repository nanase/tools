/**
 * 軸のまわりに回した形（抵抗器の本体）を、軸を少し傾けて平行投影で描く補助（DOM に依存しない）。
 * 位置は軸の上の t（左の端が手前）と、軸のまわりの角度 a [°]（0 が正面、−90 が上、90 が下）で表す
 */

export const f1 = (v: number): string => String(Math.round(v * 10) / 10);
export type Pt = readonly [number, number];
export const dd = (ps: readonly Pt[]): string => `M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z`;

export interface View {
  /** 軸の中央の画面の位置 */
  cx: number;
  cy: number;
  /** 軸の向きと視線の余弦。大きいほど左の端の面が見える */
  m: number;
  /** 画面の上での軸の傾き [rad]。正で右上がり */
  tilt: number;
}

const D = Math.PI / 180;

/** rho は t での半径 */
export function solid(v: View, rho: (t: number) => number) {
  const L = Math.sqrt(1 - v.m * v.m),
    co = Math.cos(v.tilt),
    si = Math.sin(v.tilt);
  /** 軸に沿う向き u・軸に直角で下向き w から画面へ */
  const at = (u: number, w: number): Pt => [v.cx + u * co + w * si, v.cy - u * si + w * co];
  /** 見えている範囲の端の角度（正の側） */
  const lim = (t: number): number => {
    const k = (rho(t + 0.02) - rho(t - 0.02)) / 0.04,
      c = (-k * v.m) / L;
    return c <= -1 ? 180 : c >= 1 ? 0 : Math.acos(c) / D;
  };
  const pt = (t: number, a: number): Pt => {
    const q = lim(t),
      b = Math.max(-q, Math.min(q, a)) * D,
      r = rho(t);
    return at(t * L + v.m * r * Math.cos(b), r * Math.sin(b));
  };
  /** t0〜t1、a0〜a1 の見えている面 */
  const face = (t0: number, t1: number, a0 = -180, a1 = 180): string => {
    const n = Math.max(3, Math.ceil((t1 - t0) / 1.6)),
      ps: Pt[] = [],
      /* 両端の丸みが角張らないよう、端ほど細かく取る */
      tt = (i: number) => t0 + ((t1 - t0) * (1 - Math.cos((Math.PI * i) / n))) / 2;
    for (let i = 0; i <= n; i++) ps.push(pt(tt(i), a0));
    const arc = (t: number, p: number, q: number) => {
      const l = lim(t),
        x = Math.max(-l, Math.min(l, p)),
        y = Math.max(-l, Math.min(l, q));
      for (let i = 1; i < 14; i++) ps.push(pt(t, x + ((y - x) * i) / 14));
    };
    arc(t1, a0, a1);
    for (let i = n; i >= 0; i--) ps.push(pt(tt(i), a1));
    arc(t0, a1, a0);
    return dd(ps);
  };
  return { pt, face };
}

const smooth = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};
/** 本体の形: 両端はキャップの分だけふくらみ、中央は少し細い。塗料は両端でリード線（半径 l）に少し流れてつながる */
export const boneOf =
  (H: number, R: number, r: number, dome: number, cap: number, l: number) =>
  (t: number): number => {
    const d = H - Math.abs(t),
      e = 1 - Math.max(0, Math.min(1, d / dome));
    const shell = (R - (R - r) * smooth((d - cap) / (cap * 0.55))) * (1 - e ** 2.4) ** (1 / 2.4),
      neck = l + 0.3 + 3.2 * Math.exp(Math.min(0, d) / 2.2);
    return (shell ** 5 + neck ** 5) ** (1 / 5);
  };
