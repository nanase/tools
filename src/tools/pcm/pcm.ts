/**
 * PCM のページの計算（DOM に依存しない）: 入力のローパス → 標本化 → 量子化 → 再生のうち、PCM のページに残る分
 * （設定の型・折り返しの周波数・スペクトル）。標本化・再生は lib/dsp/resample.ts、量子化は lib/dsp/quantize.ts、音源は lib/audio/test-signal.ts、FFT は lib/dsp/fft-recurrence.ts にある。
 * 入力は F [Hz] の浮動小数の列で、1 周でつながるものとして扱う（端は繰り返す）
 */
import { fftRecurrence } from '@lib/dsp/fft-recurrence';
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
/** 中心 c（サンプルの番号）の M 点の振幅スペクトル [dB]（ハン窓。振幅 1 の正弦波が 0 dB） */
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
  fftRecurrence(re, im);
  const out = new Float64Array(M / 2 + 1);
  for (let k = 0; k <= M / 2; k++) out[k] = powerDbPlus(((re[k] * re[k] + im[k] * im[k]) * 4) / (sw * sw), 1e-16);
  return out;
}
