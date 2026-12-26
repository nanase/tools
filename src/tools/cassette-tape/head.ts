/** 読む: ヘッドのすき間・テープとの距離・傾きで、高い音ほど読めなくなる割合（Philips Tech. Rev. 31, 1970 の式） */
import { dbToAmp } from '@lib/num/db';

const TAU = 2 * Math.PI;
/** 計算の標本化周波数 [Hz] */
export const FS = 48000;
/** テープの速さ [mm/s] と、片側のトラックの幅 [µm] */
export const SPEED = 47.6;
const TRACK = 600;

export interface Gap {
  /** ヘッドのすき間 [µm] */
  gap: number;
  /** テープとヘッドの距離 [µm] */
  space: number;
  /** ヘッドの傾き [分] */
  azi: number;
}
/** 調整の合ったヘッド */
export const HEAD: Gap = { gap: 2, space: 0.2, azi: 0 };

export const sinc = (x: number): number => (Math.abs(x) < 1e-6 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
/** 周波数 f の音の、テープの上の 1 周期の長さ [µm] */
export const wavelength = (f: number): number => (SPEED * 1000) / f;
/** 傾いたすき間が、トラックの幅の間にずれる長さ [µm] */
export const skew = (azi: number): number => TRACK * Math.tan(((azi / 60) * Math.PI) / 180);
export const gapLoss = (lam: number, gap: number): number => sinc(gap / lam);
export const spaceLoss = (lam: number, space: number): number => Math.exp((-TAU * space) / lam);
export const tiltLoss = (lam: number, azi: number): number => sinc(skew(azi) / lam);
/** 周波数 f の音を、ヘッドが読む割合 */
export function loss(f: number, h: Gap): number {
  const lam = wavelength(Math.max(1, f));
  return gapLoss(lam, h.gap) * spaceLoss(lam, h.space) * tiltLoss(lam, h.azi);
}
/** a [Hz] から b [Hz] へ向けて、なめらかに 0 にする */
const edge = (f: number, a: number, b: number): number =>
  f <= a ? 1 : f >= b ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * (f - a)) / (b - a));
/** 標準のヘッドの損失を補う回路を通した後の、周波数特性。バイアスは強いほど高い音の磁気を弱める */
export function response(f: number, h: Gap, bias = 100): number {
  const over = bias > 100 ? -0.12 * (bias - 100) : 0.04 * (100 - bias),
    high = Math.min(1, f / 10000) ** 1.3;
  return (loss(f, h) / Math.max(0.2, loss(f, HEAD))) * dbToAmp(over * high) * edge(f, 13000, 18500);
}

/** 畳み込みの係数の、片側の長さ */
export const HALF = 47;
const KEEP = 60;
const firs = new Map<string, Float32Array>();
/** 周波数特性 h から、前後対称の係数を作る。同じ key なら使い回す */
export function fir(key: string, h: (f: number) => number): Float32Array {
  let c = firs.get(key);
  if (c) return c;
  c = new Float32Array(HALF * 2 + 1);
  const bins = 256,
    gain = Float64Array.from({ length: bins }, (_, k) => h(((k + 0.5) / bins) * (FS / 2)));
  for (let n = 0; n <= HALF; n++) {
    let v = 0;
    for (let k = 0; k < bins; k++) v += gain[k] * Math.cos((Math.PI * (k + 0.5) * n) / bins);
    c[HALF + n] = c[HALF - n] = (v / bins) * (0.54 + 0.46 * Math.cos((Math.PI * n) / HALF));
  }
  if (firs.size >= KEEP) firs.clear();
  firs.set(key, c);
  return c;
}
/** 配列 x の i 番目に、係数 c を畳み込んだ値 */
export function conv(x: Float32Array, i: number, c: Float32Array): number {
  let v = c[HALF] * x[i];
  for (let k = 1; k <= HALF; k++) v += c[HALF + k] * (x[i - k] + x[i + k]);
  return v;
}
