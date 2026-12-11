/** 双2次の縦続（SOS。DOM に依存しない）。iir・pole-zero が使う */

/** 1 段: (b0 + b1 z⁻¹ + b2 z⁻²) / (1 + a1 z⁻¹ + a2 z⁻²)。a = [1, a1, a2] */
export interface Biquad {
  b: [number, number, number];
  a: [number, number, number];
}

/**
 * 縦続（転置直接形 II）に単位インパルスを入れた応答 h[0 … n − 1]。
 * limit を渡すと、各段の出力を ±limit で頭打ちにする（発散しても描けるようにする）
 */
export function sosImpulse(S: readonly Biquad[], n: number, limit = Infinity): Float64Array {
  const x = new Float64Array(n);
  if (n) x[0] = 1;
  for (const { b, a } of S) {
    let z1 = 0,
      z2 = 0;
    for (let i = 0; i < n; i++) {
      const u = x[i],
        y = Math.max(-limit, Math.min(limit, b[0] * u + z1));
      z1 = b[1] * u - a[1] * y + z2;
      z2 = b[2] * u - a[2] * y;
      x[i] = y;
    }
  }
  return x;
}
