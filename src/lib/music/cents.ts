/**
 * 音の高さのずれ（セント）と、その表示（DOM に依存しない）。
 * 近い音名と丸めたセントは lib/plot/axis.ts の noteOf にある
 */

/** 周波数 f の、基準の周波数 ref に対するずれ [セント] */
export const cents = (f: number, ref: number): number => 1200 * Math.log2(f / ref);

/** 符号つきの表示: ±0.05 未満は ±、負は −（d は小数の桁） */
export const signedCents = (v: number, d = 1): string =>
  (v >= 0.05 ? '+' : v <= -0.05 ? '−' : '±') + Math.abs(v).toFixed(d);
