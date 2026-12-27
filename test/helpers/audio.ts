/*
 * 音のテストで何度も書かれていた小さな補助。
 * 名前が同じでも式が違うものは名前を分けてある（db と dbPower、rms と rmsSec）
 */

/** 標本化周波数 [Hz]。ほとんどの音のテストがこの値で組んである */
export const FS = 48000;

/** 周波数 a が b より何セント高いか */
export const cents = (a: number, b: number): number => 1200 * Math.log2(a / b);

/** 振幅比 [dB]（20 log10） */
export const db = (v: number): number => 20 * Math.log10(v);

/** 電力比 [dB]（10 log10） */
export const dbPower = (v: number): number => 10 * Math.log10(v);

/** 実効値。区間はサンプルの番号で [a, b)、b − a で割る。省くと全体 */
export function rms(y: ArrayLike<number>, a = 0, b = y.length): number {
  let s = 0;
  for (let i = a; i < b; i++) s += y[i] * y[i];
  return Math.sqrt(s / (b - a));
}

/** 実効値。区間を秒で渡す（サンプルの番号は FS 倍して丸める。割る数は (b − a) · FS のまま） */
export function rmsSec(y: ArrayLike<number>, a: number, b: number): number {
  let s = 0;
  for (let i = Math.round(a * FS); i < Math.round(b * FS); i++) s += y[i] * y[i];
  return Math.sqrt(s / ((b - a) * FS));
}

/** 正弦波。周波数 f [Hz]、n サンプル、振幅 amp、初期位相 ph [rad]。test/snapshot/calcs/oscilloscope.ts の sine は ph と amp の順が逆 */
export const sine = (f: number, n: number, amp = 1, ph = 0, fs = FS): Float32Array =>
  Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / fs + ph));
