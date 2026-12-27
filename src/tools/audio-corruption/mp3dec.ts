/**
 * 壊れていても読み続ける MP3 デコーダ（MPEG-1 Layer III・44.1 kHz・モノラル）。
 * 同期の探し直し・借りたデータが足りないとき・サイド情報の値がおかしいときの扱いは minimp3（CC0）に合わせた。
 * 違うのは、目印が見つかっても中身を読めないフレームで、音を詰めずに無音を置く所だけ（後ろの時刻を動かさないため）。
 * 目印を見失ったフレームは出力から抜ける
 */
import { HUFF, SYNTH_D } from '@lib/mp3/tables';

const SFB_L = [0, 4, 8, 12, 16, 20, 24, 30, 36, 44, 52, 62, 74, 90, 110, 134, 162, 196, 238, 288, 342, 418, 576];
const SFB_S = [0, 4, 8, 12, 16, 22, 30, 40, 52, 66, 84, 106, 136, 192];
const S1 = [0, 0, 0, 0, 3, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4],
  S2 = [0, 1, 2, 3, 0, 1, 2, 3, 1, 2, 3, 1, 2, 3, 2, 3];
const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const LIN = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 6, 8, 10, 13, 4, 5, 6, 7, 8, 9, 11, 13];
const PRE = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 3, 2, 0];
const PI = Math.PI;
export const GR = 576;
export const FRAME = 1152;
/** 符号化と復号を合わせた遅れ [サンプル] */
export const DELAY = 1057;

/** 符号の木。節 n の子は [2n], [2n+1]。葉は −1 − 値 */
const TREE: Int16Array[] = [];
for (const [k, e] of Object.entries(HUFF)) {
  const t: number[] = [0, 0];
  for (let i = 0; i < e.length; i += 3) {
    let n = 0;
    for (let b = e[i + 2] - 1; b >= 0; b--) {
      const s = n * 2 + ((e[i + 1] >> b) & 1);
      if (b === 0) t[s] = -1 - e[i];
      else {
        if (!t[s]) {
          t[s] = t.length / 2;
          t.push(0, 0);
        }
        n = t[s];
      }
    }
  }
  TREE[Number(k)] = Int16Array.from(t);
}
const treeOf = (t: number): Int16Array | undefined =>
  t >= 32 ? TREE[t] : t >= 24 ? TREE[24] : t >= 16 ? TREE[16] : TREE[t];

class Bits {
  p = 0;
  constructor(
    readonly b: Uint8Array,
    readonly end: number,
  ) {}
  bit(): number {
    const v = this.p < this.end ? (this.b[this.p >> 3] >> (7 - (this.p & 7))) & 1 : 0;
    this.p++;
    return v;
  }
  bits(n: number): number {
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 2 + this.bit();
    return v;
  }
  code(t: Int16Array): number {
    let n = 0;
    for (let g = 0; g < 32; g++) {
      n = t[n * 2 + this.bit()];
      if (n < 0) return -1 - n;
      if (n === 0) return 0;
    }
    return 0;
  }
}

export const valid = (b: Uint8Array, o: number): boolean =>
  b[o] === 0xff &&
  ((b[o + 1] & 0xf0) === 0xf0 || (b[o + 1] & 0xfe) === 0xe2) &&
  ((b[o + 1] >> 1) & 3) !== 0 &&
  b[o + 2] >> 4 !== 15 &&
  ((b[o + 2] >> 2) & 3) !== 3;
/** このデコーダが鳴らせる形（MPEG-1 Layer III・44.1 kHz・モノラル・ビットレートの指定あり） */
const mine = (b: Uint8Array, o: number): boolean =>
  valid(b, o) && (b[o + 1] & 0xfe) === 0xfa && (b[o + 2] & 0x0c) === 0 && b[o + 2] >> 4 !== 0;
const same = (b: Uint8Array, a: number, o: number): boolean =>
  valid(b, o) && ((b[a + 1] ^ b[o + 1]) & 0xfe) === 0 && ((b[a + 2] ^ b[o + 2]) & 0x0c) === 0 && b[o + 2] >> 4 !== 0;
export const sizeOf = (b: Uint8Array, o: number): number =>
  Math.floor((144000 * KBPS[b[o + 2] >> 4]) / 44100) + ((b[o + 2] >> 1) & 1);

interface Gran {
  len: number;
  bv: number;
  gg: number;
  comp: number;
  type: number;
  mixed: number;
  t: number[];
  r0: number;
  r1: number;
  sbg: number[];
  pre: number;
  scale: number;
  c1t: number;
  scfsi: number;
}
/** サイド情報。値がおかしければ null */
function side(b: Uint8Array, o: number, size: number): { begin: number; g: Gran[] } | null {
  const crc = b[o + 1] & 1 ? 0 : 16,
    r = new Bits(b, (o + size) * 8);
  r.p = (o + 4) * 8 + crc;
  const begin = r.bits(9);
  r.bits(5);
  const scfsi = r.bits(4),
    g: Gran[] = [];
  let sum = 0;
  for (let i = 0; i < 2; i++) {
    const len = r.bits(12),
      bv = r.bits(9);
    if (bv > 288) return null;
    const gg = r.bits(8),
      comp = r.bits(4),
      t = [0, 0, 0],
      sbg = [0, 0, 0];
    let type = 0,
      mixed = 0,
      r0 = 7,
      r1 = 36;
    if (r.bit()) {
      type = r.bits(2);
      if (!type) return null;
      mixed = r.bit();
      t[0] = r.bits(5);
      t[1] = r.bits(5);
      for (let k = 0; k < 3; k++) sbg[k] = r.bits(3);
    } else {
      for (let k = 0; k < 3; k++) t[k] = r.bits(5);
      r0 = r.bits(4);
      r1 = r.bits(3);
    }
    g.push({
      len,
      bv,
      gg,
      comp,
      type,
      mixed,
      t,
      r0,
      r1,
      sbg,
      pre: r.bit(),
      scale: r.bit(),
      c1t: r.bit(),
      scfsi: i ? scfsi : 0,
    });
    sum += len;
  }
  if (sum + r.p > (o + size) * 8 + begin * 8) return null;
  return { begin, g };
}

const P43 = Float64Array.from({ length: 8207 }, (_, i) => i ** (4 / 3));
const CI = [-0.6, -0.535, -0.33, -0.185, -0.095, -0.041, -0.0142, -0.0037],
  CS = CI.map((c) => 1 / Math.sqrt(1 + c * c)),
  CA = CI.map((c) => c / Math.sqrt(1 + c * c));
const C36 = new Float64Array(36 * 18),
  C12 = new Float64Array(12 * 6),
  W: Float64Array[] = [];
for (let i = 0; i < 36; i++)
  for (let k = 0; k < 18; k++) C36[i * 18 + k] = Math.cos((PI / 72) * (2 * i + 19) * (2 * k + 1));
for (let i = 0; i < 12; i++)
  for (let k = 0; k < 6; k++) C12[i * 6 + k] = Math.cos((PI / 24) * (2 * i + 7) * (2 * k + 1));
const sn = (n: number, i: number) => Math.sin((PI / n) * (i + 0.5));
W[0] = Float64Array.from({ length: 36 }, (_, i) => sn(36, i));
W[1] = Float64Array.from({ length: 36 }, (_, i) => (i < 18 ? sn(36, i) : i < 24 ? 1 : i < 30 ? sn(12, i - 18) : 0));
W[3] = Float64Array.from({ length: 36 }, (_, i) => (i < 6 ? 0 : i < 12 ? sn(12, i - 6) : i < 18 ? 1 : sn(36, i)));
const N = new Float64Array(64 * 32);
for (let i = 0; i < 64; i++) for (let k = 0; k < 32; k++) N[i * 32 + k] = Math.cos(((16 + i) * (2 * k + 1) * PI) / 64);

const FIND = 10;
/** 次のフレームのヘッダを探す。続く最大 10 個のヘッダまで見て、偶然の並びを除く */
function find(b: Uint8Array, from: number): number {
  for (let o = from; o < b.length - 4; o++) {
    if (!mine(b, o)) continue;
    let p = o,
      ok = true;
    for (let m = 0; m < FIND; m++) {
      p += sizeOf(b, p);
      if (p + 4 > b.length) {
        ok = m > 0 || p === b.length;
        break;
      }
      if (!same(b, o, p)) {
        ok = false;
        break;
      }
    }
    if (ok) return o;
  }
  return -1;
}

export type Why = 'ok' | 'side' | 'borrow';
export interface Mp3Frame {
  at: number;
  size: number;
  /** 出力の先頭のサンプル */
  out: number;
  /** 前のフレームから借りるバイト数 */
  borrow: number;
  why: Why;
}
export interface Mp3Out {
  y: Float32Array;
  frames: Mp3Frame[];
  /** ヘッダを見つけられず飛ばしたバイト数 */
  skipped: number;
}

export function decodeMp3(b: Uint8Array): Mp3Out {
  const frames: Mp3Frame[] = [],
    chunks: Float32Array[] = [],
    prev = new Float64Array(576),
    V = new Float64Array(1024),
    xr = new Float64Array(576),
    raw = new Float64Array(576),
    sf = new Float64Array(39);
  let o = 0,
    last = -1,
    skipped = 0,
    res = new Uint8Array(0),
    out = 0;
  const reset = () => {
    prev.fill(0);
    V.fill(0);
    res = new Uint8Array(0);
  };
  for (;;) {
    let good = last >= 0 && o + 4 <= b.length && mine(b, o) && same(b, last, o);
    if (good) {
      const s = sizeOf(b, o);
      if (o + s !== b.length && (o + s + 4 > b.length || !same(b, o, o + s))) good = false;
    }
    if (!good) {
      reset();
      const q = find(b, o);
      if (q < 0) {
        skipped += Math.max(0, b.length - o);
        break;
      }
      skipped += q - o;
      o = q;
    }
    const size = sizeOf(b, o);
    if (o + size > b.length) break;
    const y = new Float32Array(FRAME),
      f: Mp3Frame = { at: o, size, out, borrow: 0, why: 'ok' },
      si = side(b, o, size);
    chunks.push(y);
    frames.push(f);
    out += FRAME;
    last = o;
    const head = o + 4 + (b[o + 1] & 1 ? 0 : 2) + 17,
      body = b.subarray(head, o + size);
    o += size;
    if (!si) {
      f.why = 'side';
      reset();
      continue;
    }
    f.borrow = si.begin;
    const have = Math.min(res.length, si.begin),
      main = new Uint8Array(have + body.length);
    main.set(res.subarray(res.length - have));
    main.set(body, have);
    let pos = 0;
    if (res.length >= si.begin) {
      const r = new Bits(main, main.length * 8);
      sf.fill(0);
      for (let g = 0; g < 2; g++) {
        const end = r.p + si.g[g].len;
        values(r, si.g[g], end, sf, xr);
        r.p = end;
        hybrid(si.g[g], xr, prev, raw);
        synth(raw, V, y, g * GR);
      }
      pos = (r.p + 7) >> 3;
    } else f.why = 'borrow';
    res = main.slice(Math.max(Math.min(pos, main.length), main.length - 511));
  }
  const y = new Float32Array(out);
  for (const [i, c] of chunks.entries()) y.set(c, i * FRAME);
  return { y, frames, skipped };
}

const ix = new Int32Array(576);
function values(r: Bits, g: Gran, end: number, sf: Float64Array, xr: Float64Array): void {
  const s1 = S1[g.comp],
    s2 = S2[g.comp],
    short = g.type === 2;
  if (short) {
    for (let s = 0; s < 12; s++) for (let w = 0; w < 3; w++) sf[s * 3 + w] = r.bits(s <= 5 ? s1 : s2);
    sf[36] = sf[37] = sf[38] = 0;
  } else {
    const cut = [0, 6, 11, 16, 21];
    for (let k = 0; k < 4; k++) {
      if (g.scfsi & (8 >> k)) continue;
      for (let s = cut[k]; s < cut[k + 1]; s++) sf[s] = r.bits(s <= 10 ? s1 : s2);
    }
    sf[21] = 0;
  }
  ix.fill(0);
  const e0 = short ? 36 : SFB_L[Math.min(g.r0 + 1, 22)],
    e1 = g.type ? 576 : SFB_L[Math.min(g.r0 + g.r1 + 2, 22)],
    big = Math.min(576, g.bv * 2);
  let i = 0;
  while (i < big && r.p <= end) {
    const t = i < e0 ? g.t[0] : i < e1 ? g.t[1] : g.t[2],
      T = treeOf(t);
    if (!T) {
      i += 2;
      continue;
    }
    const v = r.code(T),
      lin = LIN[t];
    let x = v >> 4,
      y = v & 15;
    if (lin && x === 15) x += r.bits(lin);
    if (x && r.bit()) x = -x;
    if (lin && y === 15) y += r.bits(lin);
    if (y && r.bit()) y = -y;
    ix[i++] = x;
    ix[i++] = y;
  }
  const T = treeOf(g.c1t ? 33 : 32) as Int16Array;
  while (r.p < end && i + 3 < 576) {
    const v = r.code(T);
    if (r.p > end) break;
    for (const m of [8, 4, 2, 1]) ix[i++] = v & m ? (r.bit() ? -1 : 1) : 0;
  }
  const mul = g.scale ? 1 : 0.5,
    base = 2 ** ((g.gg - 210) / 4),
    rq = (v: number, k: number) => (v < 0 ? -P43[Math.min(8206, -v)] : P43[Math.min(8206, v)]) * k;
  if (short) {
    let p = 0;
    for (let s = 0; s < 13; s++)
      for (let w = 0; w < 3; w++) {
        const k = base * 2 ** (-2 * g.sbg[w] - mul * sf[s * 3 + w]);
        for (let q = SFB_S[s]; q < SFB_S[s + 1]; q++) {
          const sb = Math.floor(q / 6);
          xr[sb * 18 + 3 * (q - sb * 6) + w] = rq(ix[p++], k);
        }
      }
  } else
    for (let s = 0; s < 22; s++) {
      const k = base * 2 ** (-mul * (sf[s] + (g.pre ? PRE[s] : 0)));
      for (let q = SFB_L[s]; q < SFB_L[s + 1]; q++) xr[q] = rq(ix[q], k);
    }
}
const o36 = new Float64Array(36);
function hybrid(g: Gran, xr: Float64Array, prev: Float64Array, raw: Float64Array): void {
  if (g.type !== 2)
    for (let sb = 1; sb < 32; sb++)
      for (let i = 0; i < 8; i++) {
        const a = sb * 18 - 1 - i,
          d = sb * 18 + i,
          u = xr[a],
          l = xr[d];
        xr[a] = u * CS[i] - l * CA[i];
        xr[d] = l * CS[i] + u * CA[i];
      }
  for (let sb = 0; sb < 32; sb++) {
    const z = sb * 18;
    o36.fill(0);
    let any = false;
    for (let k = 0; k < 18; k++) if (xr[z + k]) any = true;
    if (any) {
      if (g.type === 2) {
        for (let w = 0; w < 3; w++)
          for (let i = 0; i < 12; i++) {
            let s = 0;
            for (let k = 0; k < 6; k++) s += xr[z + 3 * k + w] * C12[i * 6 + k];
            o36[6 + 6 * w + i] += s * sn(12, i);
          }
      } else {
        const win = W[g.type];
        for (let i = 0; i < 36; i++) {
          let s = 0;
          for (let k = 0; k < 18; k++) s += xr[z + k] * C36[i * 18 + k];
          o36[i] = s * win[i];
        }
      }
    }
    for (let i = 0; i < 18; i++) {
      raw[z + i] = o36[i] + prev[z + i];
      prev[z + i] = o36[i + 18];
    }
  }
}
function synth(raw: Float64Array, V: Float64Array, y: Float32Array, at: number): void {
  for (let t = 0; t < 18; t++) {
    V.copyWithin(64, 0, 960);
    for (let i = 0; i < 64; i++) {
      let s = 0;
      for (let k = 0; k < 32; k++) {
        const q = raw[k * 18 + t];
        s += N[i * 32 + k] * (k & 1 && t & 1 ? -q : q);
      }
      V[i] = s;
    }
    for (let j = 0; j < 32; j++) {
      let s = 0;
      for (let i = 0; i < 8; i++)
        s += V[i * 128 + j] * SYNTH_D[i * 64 + j] + V[i * 128 + 96 + j] * SYNTH_D[i * 64 + 32 + j];
      y[at + t * 32 + j] = s < -1 ? -1 : s > 1 ? 1 : s;
    }
  }
}
