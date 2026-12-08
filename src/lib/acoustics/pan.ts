/** 定位（DOM に依存しない）。ギター・ピアノ・オルガンで使う */

/** 定位 pan（−1 が左、0 が中央、1 が右）→ 左右の重み（中央で 1、両側の和の 2 乗は一定） */
export function panGains(pan: number): [number, number] {
  const a = (Math.PI / 4) * (1 + Math.max(-1, Math.min(1, pan)));
  return [Math.SQRT2 * Math.cos(a), Math.SQRT2 * Math.sin(a)];
}
