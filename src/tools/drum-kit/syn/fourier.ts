/** 音の計算の標本化周波数と、フィルタ作りに使うフーリエ変換 */
import { fft, plan } from '@lib/dsp/fft';

export const RATE = 48000;

/** re・im をその場で変換する */
export const transform = (re: Float64Array, im: Float64Array): void => fft({ ...plan(re.length), re, im });

/** 大きさの対数（自然対数）が ln(f) のフィルタを、先走りのない（最小位相の）インパルス応答にする */
export function minPhase(N: number, ln: (f: number) => number): Float64Array {
  const re = new Float64Array(N),
    im = new Float64Array(N);
  for (let i = 0; i <= N / 2; i++) re[i] = re[(N - i) % N] = ln((i * RATE) / N);
  transform(re, im);
  /* ケプストラムの負の時刻を正の側へ折り返す */
  for (let i = 0; i < N; i++) {
    re[i] *= (i === 0 || i === N / 2 ? 1 : i < N / 2 ? 2 : 0) / N;
    im[i] = 0;
  }
  transform(re, im);
  for (let i = 0; i < N; i++) {
    const m = Math.exp(re[i]),
      p = im[i];
    re[i] = m * Math.cos(p);
    im[i] = -m * Math.sin(p);
  }
  transform(re, im);
  return re.map((v) => v / N);
}

/** 変換した a + jb に hr + j hi を掛けて共役をとる（もう一度 transform すると逆変換の共役になる） */
export function multiply(a: Float64Array, b: Float64Array, hr: Float64Array, hi: Float64Array): void {
  for (let i = 0; i < a.length; i++) {
    const p = a[i] * hr[i] - b[i] * hi[i];
    b[i] = -(a[i] * hi[i] + b[i] * hr[i]);
    a[i] = p;
  }
}
