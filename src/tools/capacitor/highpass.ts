/** スピーカの抵抗 [Ω] */
export const OHM = 8;

/** コンデンサ c [F] とスピーカの 1 次のハイパスフィルタ。双一次変換した IIR フィルタの [分子, 分母] */
export function highpass(c: number, fs: number): [[number, number], [number, number]] {
  const k = 2 * fs * OHM * c;
  return [
    [k, -k],
    [k + 1, 1 - k],
  ];
}
