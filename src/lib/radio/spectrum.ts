/** 表示用のスペクトル（ハン窓の FFT）。FM ラジオと AM ラジオで使う */
import { fft, plan, winData } from '@lib/dsp/fft';
import { powerDbPlus } from '@lib/num/db';

/**
 * 電波のスペクトル [dB]。I・Q（n 点、n は 2 の累乗）から、−fs/2 〜 +fs/2 を低い周波数の順に n 点で返す。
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

/** 実数の波のスペクトル [dB]。n 点（2 の累乗）から、0 〜 fs/2 を n/2 点で返す。0 dB は振幅 1 の正弦波 */
export function audioSpectrum(x: Float32Array): Float32Array {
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
