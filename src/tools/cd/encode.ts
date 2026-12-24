/** CD の符号化（ECMA-130 Annex C・D・E）。音の並びを輪とみなすので、くり返しても切れ目がない */
import { mod } from '@lib/num/mod';
import { EFM } from './efm-table';

/** 1 フレームのチャンネルビットの数 */
export const FRAME_BITS = 588;
/** 1 フレームに入る 16 ビットの値の数（左右 6 個ずつ） */
const WORDS = 12;
/** 符号語 C2・C1 の長さ [バイト]。C1 の 32 バイトがディスクの上の 1 フレームになる */
const C2 = 28,
  C1 = 32;

/* 256 個の数の世界（ガロア体）の、かけ算の表 */
const EXP = new Uint8Array(512),
  LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 256) x ^= 0x11d;
}
const times = (a: number, b: number): number => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** 4 つの検査値。符号語に誤りがなければ、すべて 0 になる */
export function syndromes(v: Uint8Array): [number, number, number, number] {
  const s: [number, number, number, number] = [0, 0, 0, 0];
  for (const x of v) for (let r = 0; r < 4; r++) s[r] = times(s[r], EXP[r]) ^ x;
  return s;
}
/** 符号語の at から 4 バイトを、検査値がすべて 0 になる値にする */
function fillParity(v: Uint8Array, at: number): void {
  v.fill(0, at, at + 4);
  const s = syndromes(v),
    A = s.map((x, r) => [...[0, 1, 2, 3].map((k) => EXP[(r * (v.length - 1 - at - k)) % 255]), x]);
  /* 4 元の連立方程式を掃き出し法で解く */
  for (let c = 0; c < 4; c++) {
    const p = A.findIndex((row, r) => r >= c && row[c] !== 0);
    [A[c], A[p]] = [A[p], A[c]];
    const k = EXP[255 - LOG[A[c][c]]];
    A[c] = A[c].map((x) => times(x, k));
    for (let r = 0; r < 4; r++) {
      const f = A[r][c];
      if (r !== c && f) A[r] = A[r].map((x, j) => x ^ times(f, A[c][j]));
    }
  }
  for (let k = 0; k < 4; k++) v[at + k] = A[k][4];
}

/** 符号語 C2 のデータの 24 バイトに入れる値の番号。左右と偶奇を離して並べる */
export const ORDER = [0, 4, 8, 1, 5, 9, 2, 6, 10, 3, 7, 11];

/**
 * 左右を交互に並べた 16 ビットの音を、ディスクの上の並び（1 フレーム 32 バイト）にする。
 * 長さは 12 の倍数で、値が 12 個で 1 フレームになる
 */
export function encode(pcm: Int16Array): Uint8Array {
  const n = pcm.length / WORDS,
    outer = new Uint8Array(n * C2),
    inner = new Uint8Array(n * C1),
    raw = new Uint8Array(n * C1);
  /* C2: 前半の値を 2 フレーム遅らせ、中央に検査用の 4 バイトを置く */
  for (let f = 0; f < n; f++) {
    const v = outer.subarray(f * C2, (f + 1) * C2);
    for (let k = 0; k < 24; k++) {
      const late = k < 12,
        x = pcm[mod(late ? f - 2 : f, n) * WORDS + ORDER[k >> 1]];
      v[late ? k : k + 4] = k & 1 ? x & 255 : (x >> 8) & 255;
    }
    fillParity(v, 12);
  }
  /* C1: k 番目のバイトを 4k フレーム遅らせてから、終わりに検査用の 4 バイトを置く */
  for (let f = 0; f < n; f++) {
    const u = inner.subarray(f * C1, (f + 1) * C1);
    for (let k = 0; k < C2; k++) u[k] = outer[mod(f - 4 * k, n) * C2 + k];
    fillParity(u, C2);
  }
  /* 1 バイトおきに 1 フレーム遅らせ、検査用のバイトは 0 と 1 を入れ替える */
  for (let f = 0; f < n; f++)
    for (let k = 0; k < C1; k++) {
      const x = inner[mod(k & 1 ? f : f - 1, n) * C1 + k],
        check = (k >= 12 && k < 16) || k >= C2;
      raw[f * C1 + k] = check ? x ^ 255 : x;
    }
  return raw;
}

/** フレームの初めの印 */
const SYNC = 0b100000000001000000000010;
/** つなぎの 3 ビットの候補 */
const JOINTS = [0b000, 0b001, 0b010, 0b100];
/** 並びの途中の状態 */
interface Tail {
  /** ピットと平らな所の長さの差 */
  sum: number;
  /** 今がピットなら −1、平らな所なら 1 */
  level: number;
  /** 続いている 0 の数 */
  zeros: number;
}
/** 上の桁から len ビットを足した状態。0 の続く数が 2〜10 個の決まりを破れば null */
function follow(from: Tail, v: number, len: number): Tail | null {
  let { sum, level, zeros } = from;
  for (let i = len - 1; i >= 0; i--) {
    if ((v >> i) & 1) {
      if (zeros < 2) return null;
      zeros = 0;
      level = -level;
    } else if (++zeros > 10) return null;
    sum += level;
  }
  return { sum, level, zeros };
}
/**
 * ディスクの上の並びの初めの frames フレームを、ピットの端に 1 を立てたビットの列にする。
 * つなぎの 3 ビットは、ピットと平らな所の量がそろうように選び、同じなら 1 の入る方を採る
 */
export function toChannel(raw: Uint8Array, frames: number): Uint8Array {
  const out = new Uint8Array(frames * FRAME_BITS);
  let n = 0,
    tail: Tail = { sum: 0, level: 1, zeros: 0 };
  const put = (v: number, len: number): void => {
    for (let i = len - 1; i >= 0; i--) out[n++] = (v >> i) & 1;
  };
  const add = (v: number, len: number): void => {
    let best: { joint: number; tail: Tail } | null = null;
    for (const joint of JOINTS) {
      const mid = follow(tail, joint, 3),
        end = mid && follow(mid, v, len);
      if (!end) continue;
      const less = best ? Math.abs(best.tail.sum) - Math.abs(end.sum) : 1;
      if (less > 0 || (less === 0 && !best?.joint)) best = { joint, tail: end };
    }
    if (!best) throw new Error('joint');
    put(best.joint, 3);
    put(v, len);
    tail = best.tail;
  };
  for (let f = 0; f < frames; f++) {
    add(SYNC, 24);
    /* 曲の番号などを入れる 1 バイト。ここでは 0 */
    add(EFM[0], 14);
    for (let k = 0; k < C1; k++) add(EFM[raw[f * C1 + k]], 14);
  }
  return out;
}

const BACK = new Map(EFM.map((v, i) => [v, i]));
/** at から 14 ビットを 8 ビットに戻す。表にない並びなら undefined */
export function byteAt(bits: Uint8Array, at: number): number | undefined {
  let v = 0;
  for (let k = 0; k < 14; k++) v = (v << 1) | bits[at + k];
  return BACK.get(v);
}
