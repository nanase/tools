/**
 * 子音まで出すときの声道の計算（DOM に依存しない）。acoustic.ts と同じ管に、鼻の通り道と、管の途中で生まれる息の音を足す。
 * 1 つの形について、声帯の音・摩擦の音・声門の息の音が、口と鼻から出るまでの応答を 1 度に求める
 */
import { AG, back, C, type Cell, cell, type Flux, LG, RG, RHO, zRad } from './acoustic';

/** 鼻の通り道が分かれる番号（声門から約 8 cm。Pruthi ほか 2007 の図 1） */
export const PORT = 21;
/** 鼻の通り道の断面積 [cm²]（分かれ目から鼻の穴へ、約 0.7 cm おき。左右の和。Pruthi ほか 2007 の図 1 から読んだ値） */
const NOSE = [2.7, 3.4, 4.3, 3.9, 2.9, 3.9, 4.6, 4.7, 4.7, 4.9, 4.9, 4.2, 2.9, 2.4, 1.6, 0.9];
/** その 1 区間の長さ [cm] */
const NDL = 0.65;
/** 声門の息の音が生まれる番号（声門のすぐ上） */
const ASP = 4;

export interface Mouth {
  a: ArrayLike<number>;
  len: number;
  /** 鼻への入口の面積 [cm²]（0 なら閉じている） */
  nose: number;
  /** 声門の開き [cm²] */
  ag: number;
  /** 摩擦の音が生まれる番号（−1 ならない） */
  src: number;
}
/** 鼻の穴の流れを 1 としたときの、鼻の通り道の入口（分かれ目の先）の圧力と流れ。周波数ごとに 1 度だけ求める */
const noses = new Map<number, Float64Array>();
function nasal(df: number, K: number): Float64Array {
  const key = df * 1e4 + K,
    hit = noses.get(key);
  if (hit) return hit;
  const out = new Float64Array(4 * K),
    n = NOSE.length;
  for (let k = 1; k < K; k++) {
    const w = 2 * Math.PI * k * df,
      m = cell(w, NDL);
    let q: Flux = [...zRad(NOSE[n - 1], w), 1, 0];
    /* 鼻の中は壁が柔らかく入り組んでいて、損失が大きい */
    q[0] += 1.5;
    for (let i = n - 1; i >= 0; i--) {
      q = back(m, NOSE[i], q);
      q[2] += q[0] * 0.004;
      q[3] += q[1] * 0.004;
      if (i === 7) {
        /* 上顎洞: 細い口のついた部屋（約 550 Hz で共鳴） */
        const x = w * 0.0095 - 1 / (w * 7.6e-6 + 1e-12),
          r = 6,
          z = r * r + x * x;
        q[2] += (q[0] * r + q[1] * x) / z;
        q[3] += (q[1] * r - q[0] * x) / z;
      }
    }
    out.set(q, 4 * k);
  }
  noses.set(key, out);
  return out;
}
export interface Answer {
  /** 口と鼻から出る流れ / 声門の流れ */
  v: Float32Array;
  /** 出る流れの変化の速さ（jω 倍）/ 摩擦の音の圧力 */
  s: Float32Array;
  /** 出る流れの変化の速さ / 声門のすぐ上の息の音の圧力 */
  h: Float32Array;
}
const cells = new Map<number, Cell[]>();
/** df [Hz] おきに K 点の応答 */
export function solve(t: Mouth, df: number, K: number): Answer {
  const v = new Float32Array(2 * K),
    s = new Float32Array(2 * K),
    h = new Float32Array(2 * K),
    n = t.a.length,
    /* 長さは 0.5 % きざみに丸めて、行列を使い回す */
    lk = Math.round(Math.log(t.len) * 200),
    dl = Math.exp(lk / 200) / n,
    key = lk * 1e5 + K;
  let M = cells.get(key);
  if (!M) {
    if (cells.size > 40) cells.clear();
    M = Array.from({ length: K }, (_, k) => cell(2 * Math.PI * k * df, dl));
    cells.set(key, M);
  }
  const ns = nasal(df, K),
    ag = Math.max(0.03, t.ag),
    rg = (RG * AG) / ag,
    lg = (LG * AG) / ag;
  for (let k = 1; k < K; k++) {
    const w = 2 * Math.PI * k * df,
      m = M[k];
    let ur = 1,
      ui = 0,
      [pr, pi] = zRad(Math.max(1e-4, t.a[n - 1]), w),
      /* 口と鼻の流れの和 */
      tr = 1,
      ti = 0,
      yr = 0,
      yi = 0,
      sp0 = 0,
      sp1 = 0,
      su0 = 0,
      su1 = 0,
      hp0 = 0,
      hp1 = 0,
      hu0 = 0,
      hu1 = 0;
    for (let i = n - 1; i >= 0; i--) {
      if (i === t.src) {
        sp0 = pr;
        sp1 = pi;
        su0 = ur;
        su1 = ui;
      }
      if (i === ASP) {
        hp0 = pr;
        hp1 = pi;
        hu0 = ur;
        hu1 = ui;
      }
      const z = (RHO * C) / Math.max(1e-4, t.a[i]),
        p1 = m[0] * pr - m[1] * pi + z * (m[2] * ur - m[3] * ui),
        p2 = m[0] * pi + m[1] * pr + z * (m[2] * ui + m[3] * ur),
        u1 = m[0] * ur - m[1] * ui + (m[4] * pr - m[5] * pi) / z,
        u2 = m[0] * ui + m[1] * ur + (m[4] * pi + m[5] * pr) / z;
      pr = p1;
      pi = p2;
      ur = u1;
      ui = u2;
      if (i === PORT && t.nose > 0.005) {
        /* 鼻の入口: 短い筒（1 cm）の質量をはさむ */
        const x = (w * RHO * 1) / t.nose,
          r0 = 0.6 / t.nose,
          a = ns[4 * k + 2],
          b = ns[4 * k + 3],
          /* 入口の圧力 = 奥の圧力 + (r + jx)·流れ */
          q0 = ns[4 * k] + r0 * a - x * b,
          q1 = ns[4 * k + 1] + r0 * b + x * a,
          qm = q0 * q0 + q1 * q1,
          /* 鼻の穴の流れ = p / q */
          g0 = (pr * q0 + pi * q1) / qm,
          g1 = (pi * q0 - pr * q1) / qm;
        tr = 1 + g0;
        ti = g1;
        /* 入口のアドミタンス = u / q */
        yr = (a * q0 + b * q1) / qm;
        yi = (b * q0 - a * q1) / qm;
        ur += pr * yr - pi * yi;
        ui += pr * yi + pi * yr;
      }
    }
    /* 声門へ逃げる分 */
    const g2 = rg * rg + w * lg * (w * lg),
      dr = ur + (pr * rg + pi * w * lg) / g2,
      di = ui + (pi * rg - pr * w * lg) / g2,
      dm = dr * dr + di * di;
    v[2 * k] = (tr * dr + ti * di) / dm;
    v[2 * k + 1] = (ti * dr - tr * di) / dm;
    /* 声門の側を見たインピーダンスを前へ送り、途中の音源の流れを求める */
    let zr = rg,
      zi = w * lg;
    const top = Math.max(ASP, t.src);
    for (let i = 0; i <= top; i++) {
      if (i === PORT && yr) {
        const e0 = 1 + zr * yr - zi * yi,
          e1 = zr * yi + zi * yr,
          em = e0 * e0 + e1 * e1,
          c0 = (zr * e0 + zi * e1) / em;
        zi = (zi * e0 - zr * e1) / em;
        zr = c0;
      }
      const z = (RHO * C) / Math.max(1e-4, t.a[i]),
        a0 = zr * m[0] - zi * m[1] + z * m[2],
        a1 = zr * m[1] + zi * m[0] + z * m[3],
        b0 = m[0] + (zr * m[4] - zi * m[5]) / z,
        b1 = m[1] + (zr * m[5] + zi * m[4]) / z,
        bm = b0 * b0 + b1 * b1;
      zr = (a0 * b0 + a1 * b1) / bm;
      zi = (a1 * b0 - a0 * b1) / bm;
      if (i === ASP) put(h, k, w, tr, ti, hp0 + zr * hu0 - zi * hu1, hp1 + zr * hu1 + zi * hu0);
      if (i === t.src) put(s, k, w, 1, 0, sp0 + zr * su0 - zi * su1, sp1 + zr * su1 + zi * su0);
    }
  }
  return { v, s, h };
}
/** o[k] = jω · (a + jb) / (c + jd) */
function put(o: Float32Array, k: number, w: number, a: number, b: number, c: number, d: number): void {
  const m = c * c + d * d;
  o[2 * k] = (-w * (b * c - a * d)) / m;
  o[2 * k + 1] = (w * (a * c + b * d)) / m;
}
