/**
 * 回転因子を漸化式で作る基数 2 の FFT（DOM に依存しない）。PCM のスペクトルと、MP3 の心理モデル・評価が使う。
 * lib/dsp/fft.ts の fftArrays は回転因子を表から引くので、結果の下の桁が違う。MP3 の出力はこちらの値で決まる
 */
const TAU = 2 * Math.PI;

/** re・im をその場で変換する（長さは 2 の累乗） */
export function fftRecurrence(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      const a = re[i];
      re[i] = re[j];
      re[j] = a;
      const c = im[i];
      im[i] = im[j];
      im[j] = c;
    }
  }
  for (let l = 2; l <= n; l <<= 1) {
    const h = l >> 1,
      w = -TAU / l,
      c1 = Math.cos(w),
      s1 = Math.sin(w);
    for (let i = 0; i < n; i += l) {
      let c = 1,
        s = 0;
      for (let j = 0; j < h; j++) {
        const a = i + j,
          b = a + h,
          rv = re[b] * c - im[b] * s,
          iv = re[b] * s + im[b] * c;
        re[b] = re[a] - rv;
        im[b] = im[a] - iv;
        re[a] += rv;
        im[a] += iv;
        const t = c * c1 - s * s1;
        s = c * s1 + s * c1;
        c = t;
      }
    }
  }
}
