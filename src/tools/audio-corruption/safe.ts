/**
 * 鳴らす前の安全: 壊れた音を、元の音の大きさまでに抑える。
 * 同じ振れでも雑音は音楽よりずっと大きく聞こえるので、振れの大きさと、耳の感じ方に合わせた大きさの両方を見る
 */
import type { Span } from './hurt';
import { FS } from './model';

/** 大きさを測る区切り。10 ms [サンプル] */
const WIN = 441;
/** 崩れた所の大きさを平らす長さ（前後に 10 区切りずつ、合わせて約 0.2 秒）。短い「プチッ」は残し、続く雑音だけを抑える */
const SPAN = 10;

/** 区切りごとの二乗平均 */
function power(x: Float32Array): Float32Array {
  const out = new Float32Array(Math.ceil(x.length / WIN));
  for (let i = 0; i < x.length; i++) out[Math.floor(i / WIN)] += x[i] ** 2 / WIN;
  return out;
}
/** ITU-R BS.1770 の K 特性（高域の棚と低域の除去）の係数。scripts/loudness-meter.ts と同じ式 */
const K = (() => {
  const vh = 10 ** (3.999843853973347 / 20),
    vb = vh ** 0.4996667741545416,
    t = Math.tan((Math.PI * 1681.974450955533) / FS),
    p = t / 0.7071752369554196,
    d = 1 + p + t * t,
    t2 = Math.tan((Math.PI * 38.13547087602444) / FS),
    p2 = t2 / 0.5003270373238773,
    d2 = 1 + p2 + t2 * t2;
  return {
    b0: (vh + vb * p + t * t) / d,
    b1: (2 * (t * t - vh)) / d,
    b2: (vh - vb * p + t * t) / d,
    a1: (2 * (t * t - 1)) / d,
    a2: (1 - p + t * t) / d,
    c1: (2 * (t2 * t2 - 1)) / d2,
    c2: (1 - p2 + t2 * t2) / d2,
  };
})();
/** K 特性を掛けた、区切りごとの二乗平均 */
function weighted(x: Float32Array): Float32Array {
  const out = new Float32Array(Math.ceil(x.length / WIN)),
    { b0, b1, b2, a1, a2, c1, c2 } = K;
  let p1 = 0,
    p2 = 0,
    q1 = 0,
    q2 = 0;
  for (let i = 0; i < x.length; i++) {
    const w = x[i] - a1 * p1 - a2 * p2,
      v = b0 * w + b1 * p1 + b2 * p2 - c1 * q1 - c2 * q2,
      y = v - 2 * q1 + q2;
    p2 = p1;
    p1 = w;
    q2 = q1;
    q1 = v;
    out[Math.floor(i / WIN)] += (y * y) / WIN;
  }
  return out;
}

/** 元の音の大きさ。壊れた音の上限にする */
export interface Cap {
  /** 区切りごとの大きさ（二乗平均の平方根）の最大 */
  rms: number;
  /** 瞬間の振れの最大 */
  peak: number;
  /** K 特性を掛けた二乗平均の、鳴っている所の平均 */
  loud: number;
}
export function capOf(x: Float32Array): Cap {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const w = [...weighted(x)],
    mean = (q: readonly number[]): number => q.reduce((m, v) => m + v, 0) / Math.max(1, q.length),
    /* 平均より 10 dB 静かな所を除く（BS.1770 の相対ゲート） */
    gate = mean(w) * 0.1;
  return { rms: Math.sqrt(Math.max(0, ...power(x))), peak, loud: mean(w.filter((v) => v > gate)) };
}

/** 10 ms ごとの大きさと瞬間の振れは元の音の最大まで、崩れて続く所は耳で感じる大きさも元の音の平均までに抑える */
export function safe(y: Float32Array, cap: Cap, spans: readonly Span[] = []): Float32Array {
  const nb = Math.ceil(y.length / WIN),
    g = new Float32Array(nb + 1).fill(1),
    z = new Float32Array(y.length),
    hit = new Uint8Array(nb + 1),
    e = power(y),
    w = weighted(y);
  for (const p of spans) if (p.st === 2) hit.fill(1, Math.floor(p.t0 / WIN), Math.floor(p.t1 / WIN) + 1);
  for (let b = 0; b < nb; b++) {
    const r = Math.sqrt(e[b]);
    if (r > cap.rms) g[b] = cap.rms / r;
    if (!hit[b]) continue;
    let q = 0;
    for (let k = b - SPAN; k <= b + SPAN; k++) q += hit[k] ? (w[k] ?? 0) : 0;
    q /= 2 * SPAN + 1;
    if (q > cap.loud) g[b] = Math.min(g[b], Math.sqrt(cap.loud / q));
  }
  /* 倍率は区切りの境目で折れ線につなぐ。境目では、隣り合う 2 つの小さいほうにする */
  for (let i = 0; i < y.length; i++) {
    const p = i / WIN,
      b = Math.floor(p),
      a = Math.min(g[b], g[Math.max(0, b - 1)]),
      c = Math.min(g[b], g[b + 1]),
      v = y[i] * (a + (c - a) * (p - b));
    z[i] = Math.max(-cap.peak, Math.min(cap.peak, v));
  }
  return z;
}
