/** 段ごとの波形: 横の位置から電圧を求める式と、縦の範囲と、値の表示 */
import { clamp } from '@lib/num/clamp';
import { mod } from '@lib/num/mod';
import { hf, NR, type Opt, peak, type Run, VB, VF } from './model';

/** スイッチの波形に出す周期の数 */
export const CYCLES = 3;
export interface Wave {
  /** 横の位置 0〜1 での電圧 [V] */
  y: (x: number) => number;
  /** 縦の範囲 [V] */
  lo: number;
  hi: number;
  /** スイッチの周期で見る波（切なら、コンセントの 1 周期で見る） */
  fast: boolean;
  /** 値の表示 */
  text: string;
}
const n0 = (v: number): string => String(Math.round(v));
const range = (a: number, b: number): string => (b - a < 1 ? `${n0((a + b) / 2)} V` : `${n0(a)}〜${n0(b)} V`);
/** コンセントの 1 周期の列 a の、位置 u（0〜1）での値 */
export const sample = (a: Float32Array, u: number): number =>
  a[clamp(Math.floor(mod(u, 1) * a.length), 0, a.length - 1)];

export function wavesOf(o: Opt, r: Run): Wave[] {
  const top = peak(o.vac),
    p = top * 1.12,
    /* 平滑コンデンサがなければ電圧が 0 まで下がるので、山での波を見せる */
    bus = o.cap ? (r.busMin + r.busMax) / 2 : r.busMax,
    vo = r.outAvg,
    s = Math.max(p / NR, 7),
    slow = (a: Float32Array, lo: number, hi: number, text: string): Wave => ({
      y: (x) => sample(a, x),
      lo,
      hi,
      fast: false,
      text,
    }),
    fast = (k: 'vp' | 'vs', lo: number, hi: number, text: string): Wave => ({
      y: (x) => hf(x * CYCLES, bus, r.ton, vo)[k],
      lo,
      hi,
      fast: true,
      text,
    });
  return [
    slow(r.ac, -p, p, `±${n0(top)} V`),
    slow(r.rect, -p * 0.12, p, `0〜${n0(top - VB)} V`),
    slow(r.bus, -p * 0.12, p, range(r.busMin, r.busMax)),
    fast('vp', -p, p, `+${n0(bus)} V / −${n0(NR * (vo + VF))} V`),
    fast('vs', -s * 1.3, s, `+${(vo + VF).toFixed(1)} V / −${n0(bus / NR)} V`),
    slow(
      r.out,
      -0.8,
      Math.max(7.5, r.outMax * 1.2),
      r.outMax - r.outMin < 0.15 ? `${vo.toFixed(1)} V` : `${r.outMin.toFixed(1)}〜${r.outMax.toFixed(1)} V`,
    ),
  ];
}
/** 図の今の時点の、波形の上の位置（0〜1）。u はコンセントの、h はスイッチの 1 周期の中の位置 */
export const cursor = (w: Wave, u: number, h: number): number => (w.fast ? (h + 1) / CYCLES : u);
