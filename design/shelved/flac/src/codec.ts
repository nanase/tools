/**
 * FLAC の圧縮と復元（RFC 9639）。16 ビット・1〜2 チャンネル・固定のブロックの長さ。DOM に依存しない。
 * 括弧の番号は RFC 9639 の節
 */
import { BitReader, BitWriter, crc8, crc16, md5 } from './bits';

export const DEPTH = 16;

/** 予測の方法: 固定の係数（0〜4 次）・ブロックごとに計算した係数（1〜32 次）・短くなるものを選ぶ */
export type Method = { kind: 'fixed'; order: number } | { kind: 'lpc'; order: number } | { kind: 'auto' };
/** 2 つのチャンネルの書き方（4.2） */
export type Pairing = 'lr' | 'ls' | 'sr' | 'ms';

export interface Options {
  fs: number;
  block: number;
  method: Method;
  /** 左右の似た分をまとめるか */
  pair: boolean;
}

export interface Rice {
  /** 区切りの数は 2 の po 乗 */
  po: number;
  /** 区切りごとのライス符号のパラメータ。-1 は決まった桁数で書く（9.2.7.1） */
  k: number[];
  /** k が -1 の区切りの桁数 */
  raw: number[];
  bits: number;
}
export interface Sub {
  kind: 'constant' | 'verbatim' | 'fixed' | 'lpc';
  order: number;
  /** 直前の標本に掛ける係数から順に並べる */
  coef: number[];
  shift: number;
  /** 係数 1 つの桁数 */
  prec: number;
  depth: number;
  /** 書き込む列（左・右・平均・差のどれか） */
  x: Int32Array;
  /** 予測の残り。はじめの order 個は 0 */
  res: Int32Array;
  rice: Rice;
  bits: number;
}
export interface Frame {
  start: number;
  n: number;
  pairing: Pairing | 'mono';
  subs: Sub[];
  bytes: number;
}
export interface Encoded {
  bytes: Uint8Array;
  frames: Frame[];
}

/** 固定の予測の係数（9.2.5 の表 20） */
export const FIXED: readonly (readonly number[])[] = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]];

/** x[i] の予測。整数で計算するので、圧縮と復元で同じ値になる */
export function predict(x: ArrayLike<number>, i: number, coef: readonly number[], shift: number): number {
  let s = 0;
  for (let j = 0; j < coef.length; j++) s += coef[j] * x[i - 1 - j];
  return Math.floor(s / 2 ** shift);
}
/** 正負の値を 0 以上の値へ移す（9.2.7.2） */
export const fold = (r: number): number => (r >= 0 ? 2 * r : -2 * r - 1);
export const unfold = (u: number): number => (u & 1 ? -((u + 1) / 2) : u / 2);
/** ライス符号の桁数 */
export const riceLen = (r: number, k: number): number => Math.floor(fold(r) / 2 ** k) + 1 + k;

const signedBits = (lo: number, hi: number): number => {
  let n = 0;
  while (n < 32 && (lo < -(2 ** (n - 1)) || hi > 2 ** (n - 1) - 1) && (n > 0 || lo !== 0 || hi !== 0)) n++;
  return n;
};

/** 残りの区切り方と、区切りごとのパラメータを選ぶ（9.2.7） */
function rice(res: Int32Array, order: number): Rice {
  const n = res.length;
  let maxPo = 0;
  while (maxPo < 8 && n % 2 ** (maxPo + 1) === 0 && n >> (maxPo + 1) > order) maxPo++;
  let best: Rice | null = null;
  const K = 31;
  /* いちばん細かい区切りで、k ごとの桁数を数えておき、隣どうしを足して粗い区切りの桁数にする */
  const parts = 2 ** maxPo,
    size = n >> maxPo;
  let cost: Float64Array[] = [],
    lo: number[] = [],
    hi: number[] = [],
    cnt: number[] = [];
  for (let p = 0; p < parts; p++) {
    const c = new Float64Array(K),
      a = Math.max(order, p * size),
      b = (p + 1) * size;
    let l = 0,
      h = 0;
    for (let i = a; i < b; i++) {
      const r = res[i];
      if (r < l) l = r;
      if (r > h) h = r;
      let u = fold(r);
      for (let k = 0; k < K && u > 0; k++) {
        c[k] += u;
        u = Math.floor(u / 2);
      }
    }
    for (let k = 0; k < K; k++) c[k] += (b - a) * (1 + k);
    cost.push(c);
    lo.push(l);
    hi.push(h);
    cnt.push(b - a);
  }
  for (let po = maxPo; po >= 0; po--) {
    const ks: number[] = [],
      raw: number[] = [];
    let body = 0;
    for (let p = 0; p < cost.length; p++) {
      let bk = 0;
      for (let k = 1; k < K; k++) if (cost[p][k] < cost[p][bk]) bk = k;
      const w = signedBits(lo[p], hi[p]),
        esc = 5 + w * cnt[p];
      if (w < 32 && esc < cost[p][bk]) {
        ks.push(-1);
        raw.push(w);
        body += esc;
      } else {
        ks.push(bk);
        raw.push(0);
        body += cost[p][bk];
      }
    }
    const wide = ks.some((k) => k > 14),
      bits = 6 + ks.length * (wide ? 5 : 4) + body;
    if (!best || bits < best.bits) best = { po, k: ks, raw, bits };
    if (po) {
      const c2: Float64Array[] = [],
        l2: number[] = [],
        h2: number[] = [],
        n2: number[] = [];
      for (let p = 0; p < cost.length; p += 2) {
        c2.push(cost[p].map((v, i) => v + cost[p + 1][i]));
        l2.push(Math.min(lo[p], lo[p + 1]));
        h2.push(Math.max(hi[p], hi[p + 1]));
        n2.push(cnt[p] + cnt[p + 1]);
      }
      cost = c2;
      lo = l2;
      hi = h2;
      cnt = n2;
    }
  }
  return best as Rice;
}

function residual(x: Int32Array, coef: readonly number[], shift: number): Int32Array | null {
  const r = new Int32Array(x.length),
    p = coef.length,
    k = 2 ** -shift;
  for (let i = p; i < x.length; i++) {
    let s = 0;
    for (let j = 0; j < p; j++) s += coef[j] * x[i - 1 - j];
    const v = x[i] - Math.floor(s * k);
    /* 残りは 32 ビットに収める（9.2.7.3） */
    if (Math.abs(v) >= 2 ** 31) return null;
    r[i] = v;
  }
  return r;
}

/** 自己相関と Levinson-Durbin 法で、1〜max 次の係数をまとめて求める */
export function lpcCoefs(x: Int32Array, max: number): { a: Float64Array; err: number }[] {
  const n = x.length,
    w = new Float64Array(n),
    ac = new Float64Array(max + 1),
    m = (n - 1) / 2;
  /* 両端だけを落とす窓（Tukey 窓、落とす幅は全体の半分） */
  const tp = Math.max(1, Math.floor(n / 4));
  for (let i = 0; i < n; i++) {
    const e = m - Math.abs(i - m);
    w[i] = x[i] * (e < tp ? 0.5 - 0.5 * Math.cos((Math.PI * (e + 0.5)) / tp) : 1);
  }
  for (let l = 0; l <= max; l++) {
    let s = 0;
    for (let i = l; i < n; i++) s += w[i] * w[i - l];
    ac[l] = s;
  }
  const out: { a: Float64Array; err: number }[] = [];
  let a = new Float64Array(0),
    err = ac[0];
  for (let o = 1; o <= max && err > 0; o++) {
    let r = ac[o];
    for (let j = 0; j < o - 1; j++) r -= a[j] * ac[o - 1 - j];
    r /= err;
    const b = new Float64Array(o);
    for (let j = 0; j < o - 1; j++) b[j] = a[j] - r * a[o - 2 - j];
    b[o - 1] = r;
    err *= 1 - r * r;
    a = b;
    if (!a.every(Number.isFinite)) break;
    out.push({ a, err });
  }
  return out;
}
/** 係数を整数にする。丸めた端数は次の係数へ回す */
export function quantCoefs(a: Float64Array, prec: number): { coef: number[]; shift: number } | null {
  let m = 0;
  for (const v of a) m = Math.max(m, Math.abs(v));
  if (!(m > 0)) return null;
  const lim = 2 ** (prec - 1),
    shift = Math.max(0, Math.min(15, prec - 1 - Math.floor(Math.log2(m)) - 1));
  let e = 0;
  const coef = Array.from(a, (v) => {
    const t = v * 2 ** shift + e,
      q = Math.max(-lim, Math.min(lim - 1, Math.round(t)));
    e = t - q;
    return q;
  });
  return { coef, shift };
}

const HEAD = 8;
function subframe(x: Int32Array, depth: number, method: Method, block: number): Sub {
  const n = x.length,
    none: Rice = { po: 0, k: [], raw: [], bits: 0 },
    base = { coef: [], shift: 0, prec: 0, depth, x, res: new Int32Array(n), rice: none };
  if (x.every((v) => v === x[0])) return { ...base, kind: 'constant', order: 0, bits: HEAD + depth };
  let best: Sub = { ...base, kind: 'verbatim', order: 0, bits: HEAD + depth * n };
  const take = (kind: 'fixed' | 'lpc', coef: readonly number[], shift: number, prec: number) => {
    const order = coef.length;
    if (order >= n) return;
    const res = residual(x, coef, shift);
    if (!res) return;
    const rc = rice(res, order),
      bits = HEAD + order * depth + (kind === 'lpc' ? 9 + order * prec : 0) + rc.bits;
    if (bits < best.bits) best = { kind, order, coef: [...coef], shift, prec, depth, x, res, rice: rc, bits };
  };
  if (method.kind === 'fixed') take('fixed', FIXED[method.order], 0, 0);
  if (method.kind === 'auto') for (const c of FIXED) take('fixed', c, 0, 0);
  if (method.kind !== 'fixed') {
    const max = Math.min(method.kind === 'lpc' ? method.order : 12, n - 1),
      all = lpcCoefs(x, max),
      prec = block <= 1152 ? 10 : block <= 2304 ? 11 : block <= 4608 ? 12 : 13;
    /* 決めた次数だけを使う。自動では 12 次まで（7 の streamable subset）のうち、誤差の見積もりがいちばん短いものと 12 次を試す */
    const last = all.length - 1,
      orders = new Set([last]);
    if (method.kind === 'auto') {
      const cost = all.map((v, i) => (n / 2) * Math.log2(Math.max(v.err / n, 0.1)) + (i + 1) * (prec + depth));
      orders.add(cost.indexOf(Math.min(...cost)));
      /* 誤差がほとんど残らない音は見積もりが効かないので、少ない個数も試す */
      if (last >= 0 && all[last].err / n < 30) for (const o of [1, 3, 5, 7, 9]) orders.add(Math.min(last, o));
    }
    for (const o of orders) {
      const q = all[o] && quantCoefs(all[o].a, prec);
      if (q) take('lpc', q.coef, q.shift, prec);
    }
  }
  return best;
}

function writeSub(w: BitWriter, s: Sub): void {
  const type = s.kind === 'constant' ? 0 : s.kind === 'verbatim' ? 1 : s.kind === 'fixed' ? 8 + s.order : 31 + s.order;
  w.put(type << 1, 8);
  if (s.kind === 'constant') return w.put(s.x[0], s.depth);
  if (s.kind === 'verbatim') {
    for (const v of s.x) w.put(v, s.depth);
    return;
  }
  for (let i = 0; i < s.order; i++) w.put(s.x[i], s.depth);
  if (s.kind === 'lpc') {
    w.put(s.prec - 1, 4);
    w.put(s.shift, 5);
    for (const c of s.coef) w.put(c, s.prec);
  }
  const { po, k, raw } = s.rice,
    pb = k.some((v) => v > 14) ? 5 : 4,
    size = s.res.length >> po;
  w.put(pb - 4, 2);
  w.put(po, 4);
  k.forEach((kk, p) => {
    w.put(kk < 0 ? 2 ** pb - 1 : kk, pb);
    if (kk < 0) w.put(raw[p], 5);
    for (let i = Math.max(s.order, p * size); i < (p + 1) * size; i++) {
      const r = s.res[i];
      if (kk < 0) w.put(r, raw[p]);
      else {
        const u = fold(r);
        w.unary(Math.floor(u / 2 ** kk));
        w.put(u, kk);
      }
    }
  });
}

const RATES: Record<number, number> = { 8000: 4, 16000: 5, 22050: 6, 24000: 7, 32000: 8, 44100: 9, 48000: 10, 96000: 11 };
/** フレームの番号を UTF-8 と同じ形で書く（9.1.5） */
function putNumber(w: BitWriter, v: number): void {
  if (v < 0x80) return w.put(v, 8);
  let m = 2;
  while (v >= 2 ** (5 * m + 1)) m++;
  w.put((0xff00 >> m) | (v >>> (6 * (m - 1))), 8);
  for (let i = m - 2; i >= 0; i--) w.put(0x80 | ((v >>> (6 * i)) & 63), 8);
}

/** 16 ビットの標本を並べたバイト列（MD5 と WAV の中身） */
export function interleave(ch: readonly Int32Array[]): Uint8Array {
  const n = ch[0].length,
    o = new DataView(new ArrayBuffer(n * ch.length * 2));
  for (let i = 0, p = 0; i < n; i++) for (const c of ch) o.setInt16((p++) * 2, c[i], true);
  return new Uint8Array(o.buffer);
}

const PAIR: Record<Pairing, number> = { lr: 1, ls: 8, sr: 9, ms: 10 };
export function encode(ch: readonly Int32Array[], o: Options): Encoded {
  const n = ch[0].length,
    w = new BitWriter(),
    frames: Frame[] = [];
  let fmin = Infinity,
    fmax = 0;
  /* 先頭の 42 バイト: 印 4・見出し 4・全体の情報 34（8.2）。大きさが決まってから書き直す */
  for (let i = 0; i < 42; i++) w.put(0, 8);
  for (let s = 0, no = 0; s < n; s += o.block, no++) {
    const m = Math.min(o.block, n - s),
      cut = ch.map((c) => c.slice(s, s + m)),
      sub = (x: Int32Array, d: number) => subframe(x, d, o.method, o.block);
    let pairing: Frame['pairing'] = 'mono',
      subs = cut.map((c) => sub(c, DEPTH));
    if (ch.length === 2) {
      pairing = 'lr';
      if (o.pair) {
        const [l, r] = subs,
          mid = sub(cut[0].map((v, i) => (v + cut[1][i]) >> 1), DEPTH),
          side = sub(cut[0].map((v, i) => v - cut[1][i]), DEPTH + 1);
        const c: [Pairing, Sub, Sub][] = [['lr', l, r], ['ls', l, side], ['sr', side, r], ['ms', mid, side]];
        const b = c.reduce((p, q) => (q[1].bits + q[2].bits < p[1].bits + p[2].bits ? q : p));
        pairing = b[0];
        subs = [b[1], b[2]];
      }
    }
    const at = w.len;
    w.put(0xfff8, 16);
    const std = [192, 576, 1152, 2304, 4608].indexOf(m),
      pow = Math.log2(m),
      bs = std >= 0 ? std + 1 : Number.isInteger(pow) && pow >= 8 && pow <= 15 ? pow : m <= 256 ? 6 : 7;
    w.put(bs, 4);
    const rate = RATES[o.fs] ?? 13;
    w.put(rate, 4);
    w.put(pairing === 'mono' ? 0 : PAIR[pairing], 4);
    w.put(4, 3);
    w.put(0, 1);
    putNumber(w, no);
    if (bs === 6) w.put(m - 1, 8);
    if (bs === 7) w.put(m - 1, 16);
    if (rate === 13) w.put(o.fs, 16);
    w.put(crc8(w.view(at)), 8);
    for (const x of subs) writeSub(w, x);
    w.align();
    w.put(crc16(w.view(at)), 16);
    const bytes = w.len - at;
    fmin = Math.min(fmin, bytes);
    fmax = Math.max(fmax, bytes);
    frames.push({ start: s, n: m, pairing, subs, bytes });
  }
  const h = new BitWriter();
  h.put(0x664c6143, 32);
  h.put(0x80, 8);
  h.put(34, 24);
  h.put(o.block, 16);
  h.put(o.block, 16);
  h.put(fmin, 24);
  h.put(fmax, 24);
  h.put(o.fs, 20);
  h.put(ch.length - 1, 3);
  h.put(DEPTH - 1, 5);
  h.put(Math.floor(n / 2 ** 32), 4);
  h.put(n >>> 0, 32);
  for (const b of md5(interleave(ch))) h.put(b, 8);
  const bytes = w.bytes();
  bytes.set(h.bytes(), 0);
  return { bytes, frames };
}

/** FLAC のデータだけから標本を戻す。検査値が合わなければ例外にする */
export function decode(b: Uint8Array): { fs: number; ch: Int32Array[] } {
  const r = new BitReader(b);
  if (r.get(32) !== 0x664c6143) throw new Error('FLAC のデータではありません');
  let last = false,
    fs = 0,
    nch = 1,
    depth = 16,
    total = 0,
    block = 0,
    sum: Uint8Array | null = null;
  while (!last) {
    last = !!r.get(1);
    const type = r.get(7),
      len = r.get(24),
      end = r.pos + len * 8;
    if (type === 0) {
      block = r.get(16);
      r.get(16);
      r.get(24);
      r.get(24);
      fs = r.get(20);
      nch = r.get(3) + 1;
      depth = r.get(5) + 1;
      total = r.get(4) * 2 ** 32 + r.get(32);
      sum = b.slice(r.pos / 8, r.pos / 8 + 16);
    }
    r.pos = end;
  }
  const ch = Array.from({ length: nch }, () => new Int32Array(total));
  for (let at = 0; at < total; ) {
    const from = r.pos / 8;
    if (r.get(15) !== 0x7ffc) throw new Error('フレームの始まりがありません');
    r.get(1);
    const bs = r.get(4),
      rate = r.get(4),
      cm = r.get(4);
    r.get(4);
    let lead = 0;
    for (let v = r.get(8); v & 0x80; v = (v << 1) & 0xff) lead++;
    for (let i = 1; i < lead; i++) r.get(8);
    const n =
      bs === 1 ? 192 : bs <= 5 ? 144 * 2 ** bs : bs === 6 ? r.get(8) + 1 : bs === 7 ? r.get(16) + 1 : 2 ** bs;
    if (rate === 12) r.get(8);
    if (rate > 12) r.get(16);
    if (crc8(b.subarray(from, r.pos / 8)) !== r.get(8)) throw new Error('見出しの検査値が合いません');
    const subs = Array.from({ length: cm < 8 ? cm + 1 : 2 }, (_, c) => {
      const side = (cm === 8 && c === 1) || (cm === 9 && c === 0) || (cm === 10 && c === 1);
      return readSub(r, n, depth + (side ? 1 : 0));
    });
    r.align();
    const end = r.pos / 8;
    if (crc16(b.subarray(from, end)) !== r.get(16)) throw new Error('フレームの検査値が合いません');
    const [p, q] = subs;
    for (let i = 0; i < n; i++) {
      if (cm < 8) for (let c = 0; c < nch; c++) ch[c][at + i] = subs[c][i];
      else if (cm === 8) {
        ch[0][at + i] = p[i];
        ch[1][at + i] = p[i] - q[i];
      } else if (cm === 9) {
        ch[0][at + i] = p[i] + q[i];
        ch[1][at + i] = q[i];
      } else {
        const m = p[i] * 2 + (q[i] & 1);
        ch[0][at + i] = (m + q[i]) >> 1;
        ch[1][at + i] = (m - q[i]) >> 1;
      }
    }
    at += n;
  }
  if (sum?.some((v) => v) && depth === 16) {
    const g = md5(interleave(ch));
    if (g.some((v, i) => v !== (sum as Uint8Array)[i])) throw new Error('MD5 が合いません');
  }
  void block;
  return { fs, ch };
}

function readSub(r: BitReader, n: number, depth0: number): Int32Array {
  r.get(1);
  const type = r.get(6),
    waste = r.get(1) ? r.unary() + 1 : 0,
    depth = depth0 - waste,
    x = new Int32Array(n);
  if (type === 0) x.fill(r.signed(depth));
  else if (type === 1) for (let i = 0; i < n; i++) x[i] = r.signed(depth);
  else {
    const lpc = type >= 32,
      order = lpc ? type - 31 : type - 8;
    for (let i = 0; i < order; i++) x[i] = r.signed(depth);
    let coef: readonly number[] = FIXED[order],
      shift = 0;
    if (lpc) {
      const prec = r.get(4) + 1;
      shift = r.signed(5);
      coef = Array.from({ length: order }, () => r.signed(prec));
    }
    const pb = r.get(2) + 4,
      po = r.get(4),
      size = n >> po;
    for (let p = 0; p < 2 ** po; p++) {
      const k = r.get(pb),
        esc = k === 2 ** pb - 1,
        w = esc ? r.get(5) : 0;
      for (let i = Math.max(order, p * size); i < (p + 1) * size; i++) {
        const v = esc ? r.signed(w) : unfold(r.unary() * 2 ** k + r.get(k));
        x[i] = v + predict(x, i, coef, shift);
      }
    }
  }
  if (waste) for (let i = 0; i < n; i++) x[i] <<= waste;
  return x;
}
