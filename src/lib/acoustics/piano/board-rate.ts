/**
 * 低い側の計算（low.ts）が出す音を、計算の間隔によらず同じにする（DOM に依存しない）。
 * 響板のモードの和は、飛び飛びの時刻で足すと折り返しの分だけずれる。表の残りのフィルタ（rest）は、毎秒 REST_FS 回で
 * 計算したときのずれも含めて作ってある。別の間隔では、ずれの差をモードから求め、フィルタを作り直す
 */
import { REST_FS } from './board-data';
import type { LowBoard } from './low';

const W2 = 2 * Math.PI;
/** 合わせる周波数の範囲と刻み [Hz] */
const F_LO = 20,
  F_HI = 1400,
  F_STEP = 8;
/** フィルタの大きさを抑える強さと、形を求める繰り返しの回数 */
const DAMP = 1e-5,
  TURNS = 24;

/** 間隔 h [s] の足し算が、極 lr + i·li・留数 rr + i·ri のモード 1 つに作る応答（s = sigma + iw）を o に足す */
export function sampled(
  o: Float64Array,
  at: number,
  g: number,
  w: number,
  lr: number,
  li: number,
  rr: number,
  ri: number,
  h: number,
  sigma = 0,
): void {
  const e = Math.exp((lr - sigma) * h);
  for (const c of [1, -1]) {
    const y = (w - c * li) * h,
      a = 1 - e * Math.cos(y),
      b = e * Math.sin(y),
      q = a * a + b * b,
      u = g * h * (a / q - 0.5),
      v = (-g * h * b) / q;
    o[at] += rr * u - c * ri * v;
    o[at + 1] += rr * v + c * ri * u;
  }
}

/** 対称な正定値の行列 A（n × n）で、A x = b を解く（b は n × m。答えで書き換える） */
function solve(A: Float64Array, n: number, b: Float64Array, m: number): void {
  for (let j = 0; j < n; j++)
    for (let i = j; i < n; i++) {
      let s = A[i * n + j];
      for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k];
      A[i * n + j] = i === j ? Math.sqrt(s) : s / A[j * n + j];
    }
  for (let c = 0; c < m; c++) {
    for (let i = 0; i < n; i++) {
      let s = b[i * m + c];
      for (let k = 0; k < i; k++) s -= A[i * n + k] * b[k * m + c];
      b[i * m + c] = s / A[i * n + i];
    }
    for (let i = n - 1; i >= 0; i--) {
      let s = b[i * m + c];
      for (let k = i + 1; k < n; k++) s -= A[k * n + i] * b[k * m + c];
      b[i * m + c] = s / A[i * n + i];
    }
  }
}

/** 残りのフィルタを、毎秒 r 回の計算に合わせて作り直す。M は低い側が受け持つモードの数 */
export function restAt(B: Omit<LowBoard, 'rest'>, rest: LowBoard['rest'], M: number, r: number): LowBoard['rest'] {
  const { n, len, mix, fir } = rest,
    keys = B.pb.length,
    nf = Math.floor((F_HI - F_LO) / F_STEP) + 1,
    w = Float64Array.from({ length: nf }, (_, i) => W2 * (F_LO + F_STEP * i)),
    C = 4 * nf,
    L = Math.ceil((len * r) / REST_FS),
    /* フィルタごとの目標（左の実部・虚部、右の実部・虚部 × 周波数） */
    want = new Float64Array(n * C);
  for (let q = 0; q < n; q++)
    for (let c = 0; c < 2; c++)
      for (let i = 0; i < nf; i++) {
        let a = 0,
          b = 0;
        for (let j = 0; j < len; j++) {
          const x = (w[i] * j) / REST_FS,
            v = fir[(2 * q + c) * len + j];
          a += v * Math.cos(x);
          b -= v * Math.sin(x);
        }
        want[q * C + 4 * i + 2 * c] = a;
        want[q * C + 4 * i + 2 * c + 1] = b;
      }
  /* 今のフィルタの応答と、ずれの差の和を、鍵 × 周波数で求める */
  const one = new Float64Array(M * C),
    D = new Float64Array(keys * C);
  for (let m = 0; m < M; m++)
    for (let c = 0; c < 2; c++)
      for (let i = 0; i < nf; i++) {
        const at = m * C + 4 * i + 2 * c,
          a = [B.lr[m], B.li[m], B.rl[2 * c][m], B.rl[2 * c + 1][m]] as const;
        sampled(one, at, 1, w[i], ...a, 1 / REST_FS);
        sampled(one, at, -1, w[i], ...a, 1 / r);
      }
  for (let k = 0; k < keys; k++) {
    const row = D.subarray(k * C, (k + 1) * C),
      add = (g: number, x: Float64Array, at: number): void => {
        for (let i = 0; i < C; i++) row[i] += g * x[at + i];
      };
    for (let q = 0; q < n; q++) add(mix[k * n + q], want, q * C);
    for (let m = 0; m < M; m++) add(B.pb[k][m], one, m * C);
  }
  return fitRest(D, keys, w, n, L, r);
}

/**
 * 鍵ごとの目標 D（鍵 × 周波数 × 左右の実部・虚部。書き換える）を、n 個のフィルタ（長さ L、毎秒 r 回）の混ぜ合わせで表す。
 * 周波数は s = sigma + iw の並びで、weight は周波数ごとの合わせ方の重み
 */
export function fitRest(
  D: Float64Array,
  keys: number,
  w: Float64Array,
  n: number,
  L: number,
  r: number,
  sigma = 0,
  weight: ArrayLike<number> = new Float64Array(w.length).fill(1),
): LowBoard['rest'] {
  /* 大きいほうから n 個の「鍵の配分 × 周波数の形」に分け直す（べき乗法）。フィルタの数を増やさずに済む */
  const nf = w.length,
    C = 4 * nf,
    want = new Float64Array(n * C),
    mix2 = new Float64Array(keys * n);
  for (let i = 0; i < D.length; i++) D[i] *= weight[(i % C) >> 2];
  for (let q = 0; q < n; q++) {
    const t = want.subarray(q * C, (q + 1) * C);
    let u = Float64Array.from({ length: keys }, (_, k) => 1 + Math.cos(k * (q + 1)));
    for (let it = 0; it < TURNS; it++) {
      const z = Math.hypot(...u) || 1;
      u = u.map((x) => x / z);
      t.fill(0);
      for (let k = 0; k < keys; k++) for (let i = 0; i < C; i++) t[i] += u[k] * D[k * C + i];
      if (it < TURNS - 1)
        u = u.map((_, k) => {
          let s = 0;
          for (let i = 0; i < C; i++) s += D[k * C + i] * t[i];
          return s;
        });
    }
    for (let k = 0; k < keys; k++) {
      mix2[k * n + q] = u[k];
      for (let i = 0; i < C; i++) D[k * C + i] -= u[k] * t[i];
    }
  }
  /* 目標に合う長さ L のフィルタを、最小二乗で求める */
  const A = new Float64Array(L * L),
    g = Float64Array.from({ length: L }, (_, j) => Math.exp((-sigma * j) / r)),
    b = new Float64Array(L * 2 * n),
    cs = new Float64Array(nf * L),
    sn = new Float64Array(nf * L);
  for (let i = 0; i < nf; i++)
    for (let j = 0; j < L; j++) {
      cs[i * L + j] = weight[i] * g[j] * Math.cos((w[i] * j) / r);
      sn[i * L + j] = weight[i] * g[j] * Math.sin((w[i] * j) / r);
    }
  for (let d = 0; d < L; d++) {
    let s = 0;
    for (let i = 0; i < nf; i++) s += weight[i] ** 2 * Math.cos((w[i] * d) / r);
    for (let j = d; j < L; j++) A[j * L + j - d] = A[(j - d) * L + j] = s * g[j] * g[j - d] + (d ? 0 : DAMP * nf);
  }
  for (let j = 0; j < L; j++)
    for (let q = 0; q < n; q++)
      for (let c = 0; c < 2; c++) {
        let s = 0;
        for (let i = 0; i < nf; i++)
          s += cs[i * L + j] * want[q * C + 4 * i + 2 * c] - sn[i * L + j] * want[q * C + 4 * i + 2 * c + 1];
        b[j * 2 * n + 2 * q + c] = s;
      }
  solve(A, L, b, 2 * n);
  const out = new Float64Array(2 * n * L);
  for (let j = 0; j < L; j++) for (let q = 0; q < 2 * n; q++) out[q * L + j] = b[j * 2 * n + q];
  return { n, len: L, mix: mix2, fir: out };
}
