/**
 * PCM のページの計算（DOM に依存しない）: 入力のローパス → 標本化 → 量子化 → 再生のうち、PCM のページに残る分
 * （設定の型・折り返しの周波数・スペクトル。スペクトルの FFT は MP3 のページも使う）。標本化・再生は lib/dsp/resample.ts、量子化は lib/dsp/quantize.ts、音源は lib/audio/test-signal.ts にある。
 * 入力は F [Hz] の浮動小数の列で、1 周でつながるものとして扱う（端はくり返す）
 */
import type { Law } from '@lib/dsp/quantize';
import type { Rc } from '@lib/dsp/resample';
import { powerDbPlus } from '@lib/num/db';
import { mod } from '@lib/num/mod';

export interface PcmSet {
  /** 標本化周波数 [Hz] */
  fs: number;
  /** ビット数。null は量子化しない */
  bits: number | null;
  law: Law;
  /** TPDF のディザ（線形のときだけ） */
  dith: boolean;
  /** 入力のローパス */
  aa: boolean;
  /** 出力のローパス（smooth）か階段のままか（stair） */
  rc: Rc;
}

const TAU = 2 * Math.PI;

/** 折り返したあとの周波数 [Hz] */
export const aliasOf = (f: number, fs: number): number => {
  const m = mod(f, fs);
  return m > fs / 2 ? fs - m : m;
};

/** 正弦波をフルスケールで量子化したときの SN 比の理論値 [dB] */
export const idealSnr = (bits: number): number => 6.02 * bits + 1.76;

/* ---------- スペクトル ---------- */
/** 基数 2 の FFT（その場で） */
export function fft(re: Float64Array, im: Float64Array): void {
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
/** 中心 c（標本の番号）の M 点の振幅スペクトル [dB]（ハン窓。振幅 1 の正弦波が 0 dB） */
export function specAt(x: ArrayLike<number>, c: number, M: number): Float64Array {
  const re = new Float64Array(M),
    im = new Float64Array(M),
    n = x.length,
    c0 = Math.floor(c - M / 2);
  let sw = 0;
  for (let i = 0; i < M; i++) {
    const w = 0.5 - 0.5 * Math.cos((TAU * i) / M);
    sw += w;
    re[i] = x[mod(c0 + i, n)] * w;
  }
  fft(re, im);
  const out = new Float64Array(M / 2 + 1);
  for (let k = 0; k <= M / 2; k++) out[k] = powerDbPlus(((re[k] * re[k] + im[k] * im[k]) * 4) / (sw * sw), 1e-16);
  return out;
}
