/** 両端が自由な板の曲げの振動。ティモシェンコ梁の有限要素で、固有振動数と揺れの形を求める */
export type MatId = 'wood' | 'alu' | 'steel' | 'glass';
export interface Material {
  id: MatId;
  name: string;
  /** ヤング率 [Pa]・横弾性係数 [Pa]・密度 [kg/m³] */
  E: number;
  G: number;
  rho: number;
  /** 板の中で失われる割合（損失係数）。tan δ = loss0 × (f / 440)^lossP */
  loss0: number;
  lossP: number;
}
export const MATS: Record<MatId, Material> = {
  wood: { id: 'wood', name: 'ローズウッド', E: 2.0e10, G: 2.6e9, rho: 1015, loss0: 0.0055, lossP: 0 },
  alu: { id: 'alu', name: 'アルミ', E: 7.0e10, G: 2.6e10, rho: 2700, loss0: 5.2e-4, lossP: -0.45 },
  steel: { id: 'steel', name: '鋼', E: 2.05e11, G: 7.9e10, rho: 7850, loss0: 4.6e-4, lossP: -0.2 },
  glass: { id: 'glass', name: 'ガラス', E: 7.0e10, G: 2.9e10, rho: 2500, loss0: 1.6e-3, lossP: 0 },
};
/** 要素の数（板の半分） */
export const NE = 28;
/** 揺れの形を持つ点の数（板の全体） */
export const NP = 2 * NE + 1;
/** 片側の厚さの並び。k = 0 が中央、NE が端 [m] */
export type Profile = Float64Array;
export interface Mode {
  f: number;
  /** 中央から左右へ並べた揺れの形（NP 点。モード質量が 1 になる大きさ） */
  w: Float64Array;
}

/** 三角分解と逆反復のための、幅 3 の帯行列（下側だけ） */
const BW = 4;
type Band = Float64Array;
function chol(a: Band, n: number): boolean {
  for (let i = 0; i < n; i++) {
    for (let j = Math.max(0, i - BW + 1); j <= i; j++) {
      let s = a[i * BW + (i - j)];
      for (let k = Math.max(0, i - BW + 1, j - BW + 1); k < j; k++) s -= a[i * BW + (i - k)] * a[j * BW + (j - k)];
      if (i === j) {
        if (s <= 0) return false;
        a[i * BW] = Math.sqrt(s);
      } else a[i * BW + (i - j)] = s / a[j * BW];
    }
  }
  return true;
}
function solve(l: Band, n: number, x: Float64Array): void {
  for (let i = 0; i < n; i++) {
    let s = x[i];
    for (let k = Math.max(0, i - BW + 1); k < i; k++) s -= l[i * BW + (i - k)] * x[k];
    x[i] = s / l[i * BW];
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = x[i];
    for (let k = i + 1; k < Math.min(n, i + BW); k++) s -= l[k * BW + (k - i)] * x[k];
    x[i] = s / l[i * BW];
  }
}
function times(a: Band, n: number, x: Float64Array, y: Float64Array): void {
  y.fill(0);
  for (let i = 0; i < n; i++)
    for (let j = Math.max(0, i - BW + 1); j <= i; j++) {
      const v = a[i * BW + (i - j)];
      y[i] += v * x[j];
      if (i !== j) y[j] += v * x[i];
    }
}
const dot = (a: Float64Array, b: Float64Array): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

/** 板の半分を解く。odd は中央で折り返して反対向きに揺れる形 */
function half(m: Material, L: number, b: number, h: Profile, odd: boolean, want: number): Mode[] {
  const n = 2 * (NE + 1),
    K = new Float64Array(n * BW),
    M = new Float64Array(n * BW),
    le = L / 2 / NE;
  const add = (A: Band, i: number, j: number, v: number): void => {
    A[i * BW + (i - j)] += v;
  };
  for (let e = 0; e < NE; e++) {
    const t = (h[e] + h[e + 1]) / 2,
      A = b * t,
      I = (b * t ** 3) / 12,
      EI = m.E * I,
      ph = (12 * EI) / ((5 / 6) * m.G * A * le * le),
      c = EI / ((1 + ph) * le ** 3),
      k = [
        [12, 6 * le, -12, 6 * le],
        [6 * le, (4 + ph) * le * le, -6 * le, (2 - ph) * le * le],
        [-12, -6 * le, 12, -6 * le],
        [6 * le, (2 - ph) * le * le, -6 * le, (4 + ph) * le * le],
      ],
      r = (m.rho * A * le) / 420,
      q = (m.rho * I) / (30 * le),
      mm = [
        [156, 22 * le, 54, -13 * le],
        [22 * le, 4 * le * le, 13 * le, -3 * le * le],
        [54, 13 * le, 156, -22 * le],
        [-13 * le, -3 * le * le, -22 * le, 4 * le * le],
      ],
      mr = [
        [36, 3 * le, -36, 3 * le],
        [3 * le, 4 * le * le, -3 * le, -le * le],
        [-36, -3 * le, 36, -3 * le],
        [3 * le, -le * le, -3 * le, 4 * le * le],
      ];
    for (let i = 0; i < 4; i++)
      for (let j = 0; j <= i; j++) {
        add(K, 2 * e + i, 2 * e + j, c * k[i][j]);
        add(M, 2 * e + i, 2 * e + j, r * mm[i][j] + q * mr[i][j]);
      }
  }
  /* 中央の条件: 対称なら傾き 0、反対称なら変位 0 */
  const fix = odd ? 0 : 1,
    big = K[2 * BW] * 1e7;
  K[fix * BW] += big;
  /* 剛体の動きを避けるため、少しずらして解く */
  const sh = (2 * Math.PI * 12) ** 2,
    S = new Float64Array(K);
  for (let i = 0; i < S.length; i++) S[i] += sh * M[i];
  if (!chol(S, n)) return [];
  const out: Mode[] = [],
    done: Float64Array[] = [],
    mdone: Float64Array[] = [],
    y = new Float64Array(n);
  /* 剛体の動きを先に除く: 対称は上下の平行移動、反対称は回転 */
  const rigid = new Float64Array(n);
  for (let i = 0; i <= NE; i++) {
    rigid[2 * i] = odd ? i * le : 1;
    rigid[2 * i + 1] = odd ? 1 : 0;
  }
  const keep = (x: Float64Array): void => {
    times(M, n, x, y);
    const s = 1 / Math.sqrt(dot(x, y));
    done.push(x.map((v) => v * s));
    mdone.push(y.map((v) => v * s));
  };
  keep(rigid);
  for (let g = 0; g < want; g++) {
    let x = new Float64Array(n),
      lam = 0;
    for (let i = 0; i <= NE; i++) x[2 * i] = Math.cos(((g + 1) * Math.PI * i) / NE + (odd ? 0.9 : 0));
    for (let it = 0; it < 60; it++) {
      for (let d = 0; d < done.length; d++) {
        const s = dot(mdone[d], x);
        for (let i = 0; i < n; i++) x[i] -= s * done[d][i];
      }
      times(M, n, x, y);
      const nm = Math.sqrt(dot(x, y));
      const z = y.map((v) => v / nm);
      solve(S, n, z);
      times(M, n, z, y);
      const l = 1 / Math.sqrt(dot(z, y)),
        was = lam;
      lam = l;
      x = z;
      if (Math.abs(lam - was) < 1e-9 * lam && it > 3) break;
    }
    for (let d = 0; d < done.length; d++) {
      const s = dot(mdone[d], x);
      for (let i = 0; i < n; i++) x[i] -= s * done[d][i];
    }
    keep(x);
    const v = done[done.length - 1],
      w = new Float64Array(NP),
      s = Math.SQRT1_2 * (v[2 * NE] < 0 ? -1 : 1);
    for (let i = 0; i <= NE; i++) {
      w[NE + i] = s * v[2 * i];
      w[NE - i] = (odd ? -s : s) * v[2 * i];
    }
    out.push({ f: Math.sqrt(Math.max(0, lam - sh)) / (2 * Math.PI), w });
  }
  return out;
}
/** 低い順に n 個の振動 */
export function modesOf(m: Material, L: number, b: number, h: Profile, n = 5): Mode[] {
  const even = half(m, L, b, h, false, Math.ceil(n / 2)),
    odd = half(m, L, b, h, true, Math.floor(n / 2));
  return [...even, ...odd].sort((a, c) => a.f - c.f).slice(0, n);
}
export const flat = (h: number): Profile => new Float64Array(NE + 1).fill(h);
/** 裏の削り: 端の厚さ h0、中央の厚さ h1、削る範囲 c（半分の長さに対する割合）、端へ向かう曲がり方 q */
export function carve(h0: number, h1: number, c: number, q: number): Profile {
  const o = new Float64Array(NE + 1);
  for (let i = 0; i <= NE; i++) {
    const x = i / NE;
    o[i] = x >= c ? h0 : h1 + (h0 - h1) * (x / c) ** q;
  }
  return o;
}
/** 揺れの形を、板の位置 u（−1 が左端、1 が右端）で読む */
export function at(w: Float64Array, u: number): number {
  const p = Math.max(0, Math.min(NP - 1, ((u + 1) / 2) * (NP - 1))),
    i = Math.min(NP - 2, Math.floor(p));
  return w[i] + (w[i + 1] - w[i]) * (p - i);
}
/** 揺れが 0 になる位置 u */
export function nodes(w: Float64Array): number[] {
  const o: number[] = [];
  for (let i = 0; i < NP - 1; i++)
    if (w[i] === 0 || w[i] * w[i + 1] < 0) o.push(-1 + (2 * (i + w[i] / (w[i] - w[i + 1]))) / (NP - 1));
  return o;
}
