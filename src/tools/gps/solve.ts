/** 衛星までの距離から、場所と時計のずれを求める計算と、衛星の並びで決まるずれの倍率（HDOP） */
import { len, type Sat, sub, unit, type V3 } from './orbit';

/** 連立 1 次方程式を掃き出しで解く。解けなければ null */
function linear(m: readonly (readonly number[])[], b: readonly number[]): number[] | null {
  const n = b.length,
    a = m.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-9) return null;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = a[r][c] / a[c][c];
      for (let j = c; j <= n; j++) a[r][j] -= k * a[c][j];
    }
  }
  return a.map((row, i) => row[n] / row[i]);
}

export interface Fix {
  /** 東・北・上 [m]。初めに見当を付けた場所からの向きと距離 */
  p: V3;
  /** 受信機の時計のずれを距離に直した値 [m] */
  b: number;
}
/** 場所の 3 つと時計のずれの計 4 つ */
const N = 4;

/** 正規方程式の行列 AᵀA と右辺 Aᵀy */
function normal(sats: readonly Sat[], at: V3, y: readonly number[]): { m: number[][]; g: number[] } {
  const m = Array.from({ length: N }, () => Array<number>(N).fill(0)),
    g = Array<number>(N).fill(0);
  sats.forEach((s, i) => {
    const row = [...unit(sub(at, s.p)), 1];
    for (let a = 0; a < N; a++) {
      g[a] += row[a] * y[i];
      for (let b = 0; b < N; b++) m[a][b] += row[a] * row[b];
    }
  });
  return { m, g };
}

/**
 * 測った距離 rho [m] から、場所と時計のずれを求める。見当を付けた場所のまわりで式を直線とみなし、直しながらくり返す（ガウス・ニュートン法）。
 * 衛星が 4 機に足りないか、並びが悪くて解けなければ null
 */
export function solve(sats: readonly Sat[], rho: readonly number[]): Fix | null {
  if (sats.length < N) return null;
  let p: V3 = [0, 0, 0],
    b = 0;
  for (let i = 0; i < 12; i++) {
    const y = sats.map((s, k) => rho[k] - len(sub(p, s.p)) - b),
      { m, g } = normal(sats, p, y),
      d = linear(m, g);
    if (!d) return null;
    p = [p[0] + d[0], p[1] + d[1], p[2] + d[2]];
    b += d[3];
    if (Math.hypot(...d) < 1e-5) break;
  }
  return { p, b };
}

/** 水平のずれの倍率。距離の誤差（標準偏差）に掛けると、水平のずれ（二乗平均の平方根）になる。解けなければ null */
export function hdop(sats: readonly Sat[]): number | null {
  if (sats.length < N) return null;
  const { m } = normal(sats, [0, 0, 0], Array(sats.length).fill(0)),
    inv = (c: number): number | null => linear(m, [0, 1, 2, 3].map((r) => (r === c ? 1 : 0)))?.[c] ?? null,
    e = inv(0),
    n = inv(1);
  return e === null || n === null ? null : Math.sqrt(e + n);
}

/** 並びの中から n 機を選ぶ組をすべて出す */
export function groups<T>(a: readonly T[], n: number): T[][] {
  if (!n) return [[]];
  return a.flatMap((v, i) => groups(a.slice(i + 1), n - 1).map((rest) => [v, ...rest]));
}
/** 4 機の組のうち、HDOP が want に最も近いもの。want が 0 なら最も小さいもの */
export function four(sats: readonly Sat[], want = 0): Sat[] {
  let best: Sat[] = [],
    near = Number.POSITIVE_INFINITY;
  for (const g of groups(sats, N)) {
    const d = hdop(g);
    if (d === null || Math.abs(d - want) >= near) continue;
    near = Math.abs(d - want);
    best = g;
  }
  return best;
}
