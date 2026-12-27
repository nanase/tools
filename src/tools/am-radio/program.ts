/** 混信の局の番組の代わりの雑音。DOM に依存しない */
import { xorshift32 } from '@lib/num/rng';
import { TAU } from '@lib/radio/dsp';
import { mix } from './random';

/** 番組の代わりの雑音の、低域通過の折れ目 [Hz] */
export const PROG_FC = 1200;
/** 番組の代わりの雑音の、高域通過の折れ目 [Hz] */
const PROG_HP = 150;
/** 番組の代わりの雑音の実効値 */
const PROG_RMS = 0.3;
/** 番組の代わりの雑音の標本化周波数 [Hz] */
const PROG_FS = 48000;

/**
 * 混信の局の番組の代わりを n 点（48 kHz）返す。決まったシードの雑音を、番組の長い時間の平均のスペクトルに似せたもの（150 Hz の 1 次の高域通過と、
 * 1.2 kHz の 1 次の低域通過 2 段で、1.2 kHz より上は −12 dB/オクターブ。実効値 0.3）
 */
export function program(n: number, seed: number): Float32Array<ArrayBuffer> {
  const r = xorshift32(mix(seed, 55)),
    o = new Float32Array(n),
    k = 1 - Math.exp((-TAU * PROG_FC) / PROG_FS),
    kh = 1 - Math.exp((-TAU * PROG_HP) / PROG_FS);
  let a = 0,
    b = 0,
    c = 0;
  for (let i = 0; i < n; i++) {
    const x = r() - 0.5;
    a += (x - a) * k;
    b += (a - b) * k;
    c += (b - c) * kh;
    o[i] = b - c;
  }
  let e = 0;
  for (const v of o) e += v * v;
  const g = PROG_RMS / Math.sqrt(e / n);
  for (let i = 0; i < n; i++) o[i] *= g;
  return o;
}
