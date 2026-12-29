/** 先端の拡大図の視点と、部品の形。シェーダ（tip-shader.ts）と同じ値を使う */

export type Pt = readonly [number, number];

/** 視点の下向きの角度 [rad]、見る点の高さ、見る点までの距離 [mm] */
const PITCH = 0.4,
  AIM = 0.35,
  DIST = 11;

export interface TipView {
  /** 1 mm の長さ [CSS px] */
  px: number;
  /** 画面を回す角度 [rad]。π で上下が逆になる */
  roll: number;
  /** 見る点の位置（図の左下を 0、右上を 1 とする） */
  at: Pt;
}

/** 図の座標 [mm] を、幅 w・高さ h の図の位置 [CSS px] にする関数 */
export function project(q: TipView, w: number, h: number): (x: number, y: number, z: number) => Pt {
  const s = Math.sin(PITCH),
    c = Math.cos(PITCH),
    cr = Math.cos(q.roll),
    sr = Math.sin(q.roll);
  return (x, y, z) => {
    const Y = y - AIM,
      k = DIST / (DIST - (Y * s + z * c)),
      u = x * k,
      v = (Y * c - z * s) * k;
    return [q.at[0] * w + (cr * u - sr * v) * q.px, (1 - q.at[1]) * h - (sr * u + cr * v) * q.px];
  };
}

/** チップの内側の半径。s は軸に沿う位置で、どちらもボールの半径を 1 とする */
export function bore(s: number): number {
  const m = (a: number, b: number, t: number): number => a + (b - a) * t;
  if (s < -0.1) return 0.99;
  if (s < 0.62) return 1.045;
  if (s < 0.98) return m(1.045, 0.62, (s - 0.62) / 0.36);
  if (s < 1.12) return m(0.62, 0.4, (s - 0.98) / 0.14);
  if (s < 2.5) return 0.4;
  return Math.min(1.35, m(0.4, 1.35, (s - 2.5) / 0.8));
}
