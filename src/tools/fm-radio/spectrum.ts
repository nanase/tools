/** 表示用のスペクトル（ハン窓、2048・4096 点の FFT） */
import { fft, plan, winData } from '@lib/dsp/fft';
import { powerDbPlus } from '@lib/num/db';

/** どちらのスペクトルも 2048 点で返す */
export const RF_POINTS = 2048;

/**
 * 電波のスペクトル [dB]。I・Q（2048 点）から、−fs/2 〜 +fs/2 を低い周波数の順に 2048 点で返す。
 * 0 dB は振幅 1 の無変調の搬送波
 */
export function rfSpectrum(I: Float32Array, Q: Float32Array): Float32Array {
  const n = I.length,
    p = plan(n),
    { w, sum } = winData('hann', n),
    out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    p.re[i] = I[i] * w[i];
    p.im[i] = Q[i] * w[i];
  }
  fft(p);
  for (let i = 0; i < n; i++) {
    const k = (i + n / 2) % n;
    out[i] = powerDbPlus((p.re[k] ** 2 + p.im[k] ** 2) / (sum * sum), 1e-14);
  }
  return out;
}

/** 多重信号のスペクトル [dB]。実数の n 点から、0 〜 fs/2 を n/2 点で返す。0 dB は振幅 1 の正弦波 */
export function mpxSpectrum(x: Float32Array): Float32Array {
  const n = x.length,
    p = plan(n),
    { w, sum } = winData('hann', n),
    out = new Float32Array(n / 2);
  for (let i = 0; i < n; i++) p.re[i] = x[i] * w[i];
  p.im.fill(0);
  fft(p);
  for (let i = 0; i < n / 2; i++) out[i] = powerDbPlus((4 * (p.re[i] ** 2 + p.im[i] ** 2)) / (sum * sum), 1e-14);
  return out;
}
