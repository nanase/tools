/**
 * MIDI のベロシティ（1〜127）から、ハンマーの速さ [m/s]（DOM に依存しない）。
 * 強弱記号ごとの速さを表で決め、間は速さの対数を単調な 3 次補間でつなぐ（表の値を必ず通り、強いほど遅くならない）
 */
import { type Touch, touchOf } from '@lib/music/midi';

/** 強弱記号の目安のベロシティと、ハンマーの速さ [m/s]（ppp・pp・p・mp・mf・f・ff・fff）。聴いて決めた値 */
export const SPEEDS: readonly (readonly [number, number])[] = [
  [16, 0.45],
  [33, 0.65],
  [49, 0.95],
  [64, 1.35],
  [80, 2],
  [96, 2.95],
  [112, 4.45],
  [127, 6.3],
];

/** 端の点の傾き。隣の 2 区間の傾き s0・s1 と幅 h0・h1 から求め、行き過ぎないように抑える（Fritsch–Carlson） */
function endSlope(h0: number, h1: number, s0: number, s1: number): number {
  const d = ((2 * h0 + h1) * s0 - h0 * s1) / (h0 + h1);
  if (d * s0 <= 0) return 0;
  return s0 * s1 <= 0 || Math.abs(d) > 3 * Math.abs(s0) ? Math.min(d, 3 * s0) : d;
}
/** 点の列 pts を通る曲線。最初の点より弱い側は、最初の点の傾きのまま延ばす */
function curve(pts: readonly (readonly [number, number])[]): (vel: number) => number {
  const n = pts.length,
    x = pts.map((p) => p[0]),
    y = pts.map((p) => Math.log(p[1])),
    h = x.slice(1).map((q, i) => q - x[i]),
    s = h.map((d, i) => (y[i + 1] - y[i]) / d),
    m = x.map((_, i) => {
      if (i === 0) return endSlope(h[0], h[1], s[0], s[1]);
      if (i === n - 1) return endSlope(h[n - 2], h[n - 3], s[n - 2], s[n - 3]);
      if (s[i - 1] * s[i] <= 0) return 0;
      const a = 2 * h[i] + h[i - 1],
        b = h[i] + 2 * h[i - 1];
      return (a + b) / (a / s[i - 1] + b / s[i]);
    });
  return (vel) => {
    if (vel <= x[0]) return Math.exp(y[0] + m[0] * (vel - x[0]));
    let i = 0;
    while (i < n - 2 && vel > x[i + 1]) i++;
    const t = Math.min(1, (vel - x[i]) / h[i]),
      u = 1 - t;
    return Math.exp(
      y[i] * (1 + 2 * t) * u * u +
        m[i] * h[i] * t * u * u +
        y[i + 1] * t * t * (3 - 2 * t) -
        m[i + 1] * h[i] * t * t * u,
    );
  };
}
const at = curve(SPEEDS);
/** ハンマーの速さの範囲 [m/s] */
export const V_MIN = 0.3,
  V_MAX = 7;
/** ベロシティ vel のハンマーの速さ [m/s]。鍵盤の打鍵と同じ範囲に収める */
export const hammerSpeed = (vel: number): number => Math.min(V_MAX, Math.max(V_MIN, at(vel)));
/**
 * MIDI 機器で弾くときの速さ。「標準」は hammerSpeed のまま、「軽い」「重い」はベロシティを強い側・弱い側へ
 * ずらしてから同じ曲線に通す（最も弱い音と最も強い音は、どのタッチでも同じ）
 */
export const playedSpeed = (vel: number, touch: Touch): number => hammerSpeed(1 + 126 * touchOf(vel, touch));
