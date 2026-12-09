/**
 * 量子化（DOM に依存しない）: 線形の N ビットと G.711（μ-law・A-law）。PCM と ADPCM のページが使う
 */

import { snrDb } from '@lib/num/db';
import { mulberry32 } from '@lib/num/rng';

export type Law = 'lin' | 'mu' | 'a';

export interface Quant {
  y: Float64Array;
  /** 誤差（y − s） */
  e: Float64Array;
  /** 2 の補数の値（G.711 は符号語を符号付きに直した順位） */
  code: Int32Array;
  /** SN 比 [dB]（誤差がなければ Infinity） */
  snr: number;
}

/* ---------- G.711（8 bit の折れ線。16 ビットの線形との変換は Sun の参照実装 g711.c と同じ手順） ---------- */
const MU_BIAS = 0x84,
  MU_CLIP = 32635;
/** μ-law の符号語（ビットは反転済み） */
export function muEncode(pcm16: number): number {
  let p = pcm16 | 0;
  const sign = p < 0 ? 0x80 : 0;
  if (sign) p = -p;
  if (p > MU_CLIP) p = MU_CLIP;
  p += MU_BIAS;
  let exp = 7;
  for (let m = 0x4000; exp > 0 && !(p & m); m >>= 1) exp--;
  const man = (p >> (exp + 3)) & 0x0f;
  return ~(sign | (exp << 4) | man) & 0xff;
}
export function muDecode(code: number): number {
  const u = ~code & 0xff,
    t = (((u & 0x0f) << 3) + MU_BIAS) << ((u & 0x70) >> 4);
  return u & 0x80 ? MU_BIAS - t : t - MU_BIAS;
}
const A_SEG = [0x1f, 0x3f, 0x7f, 0xff, 0x1ff, 0x3ff, 0x7ff, 0xfff];
/** A-law の符号語（偶数ビットは反転済み） */
export function aEncode(pcm16: number): number {
  let p = pcm16 >> 3;
  let mask = 0xd5;
  if (p < 0) {
    mask = 0x55;
    p = -p - 1;
  }
  let seg = 0;
  while (seg < 8 && p > A_SEG[seg]) seg++;
  if (seg >= 8) return 0x7f ^ mask;
  const v = (seg << 4) | ((seg < 2 ? p >> 1 : p >> seg) & 0x0f);
  return v ^ mask;
}
export function aDecode(code: number): number {
  const a = code ^ 0x55,
    seg = (a & 0x70) >> 4;
  let t = (a & 0x0f) << 4;
  if (seg === 0) t += 8;
  else t = (t + 0x108) << (seg - 1);
  return a & 0x80 ? t : -t;
}
/** G.711 の全レベル（FS = 1、昇順に 256 個） */
export function g711Levels(law: 'mu' | 'a'): Float64Array {
  const dec = law === 'mu' ? muDecode : aDecode,
    v = new Float64Array(256);
  for (let c = 0; c < 256; c++) v[c] = dec(c) / 32768;
  return v.sort();
}

const pcm16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v * 32768)));

/** ビット数 N の線形量子化のレベルの値（1 bit は ±0.5 の 2 値、2 bit 以上は 0 を含む 2 の補数） */
export const levelValue = (code: number, N: number): number =>
  N === 1 ? (code >= 0 ? 0.5 : -0.5) : code / 2 ** (N - 1);
/** 量子化ステップ（FS = 1） */
export const stepOf = (N: number): number => (N === 1 ? 1 : 2 ** (1 - N));

/** 量子化。G.711 はビット数によらず 8 bit */
export function quantize(s: ArrayLike<number>, bits: number, law: Law = 'lin', dith = false, seed = 7): Quant {
  const n = s.length,
    y = new Float64Array(n),
    e = new Float64Array(n),
    code = new Int32Array(n);
  let ps = 0,
    pe = 0;
  if (law !== 'lin') {
    const enc = law === 'mu' ? muEncode : aEncode,
      dec = law === 'mu' ? muDecode : aDecode;
    for (let i = 0; i < n; i++) {
      const v = s[i],
        c = enc(pcm16(v)),
        o = dec(c) / 32768;
      y[i] = o;
      e[i] = o - v;
      code[i] = c;
      ps += v * v;
      pe += (o - v) * (o - v);
    }
  } else {
    const L = 2 ** (bits - 1),
      r = mulberry32(seed),
      d = dith && bits > 1;
    for (let i = 0; i < n; i++) {
      const v = s[i];
      let c: number, o: number;
      if (bits === 1) {
        c = v >= 0 ? 0 : -1;
        o = c === 0 ? 0.5 : -0.5;
      } else {
        c = Math.round(v * L + (d ? r() + r() - 1 : 0));
        if (c < -L) c = -L;
        else if (c > L - 1) c = L - 1;
        o = c / L;
      }
      y[i] = o;
      e[i] = o - v;
      code[i] = c;
      ps += v * v;
      pe += (o - v) * (o - v);
    }
  }
  return { y, e, code, snr: snrDb(ps, pe) };
}
