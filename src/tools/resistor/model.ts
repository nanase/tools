/** 抵抗器の計算: 本体の大きさと熱抵抗・温度の変化・らせん状の溝と抵抗値 */

/** 周囲の温度 [℃] */
export const TA = 25;
/** 皮膜の上限の温度 [℃]。YAGEO CFR と Phoenix MRS25 の値 */
export const TMAX = 155;

/** 本体の 長さ × 直径 [mm²] と熱抵抗 [K/W]: MRS25・PR02・PR03 のデータシート */
const KNOWN = [
  [6.5 * 2.5, 150],
  [10 * 3.9, 75],
  [16.7 * 5.2, 60],
] as const;
/** 寸法 [mm] から熱抵抗 [K/W] を補間する（両対数で直線） */
export function rthOf(l: number, d: number): number {
  const a = l * d,
    k = a < KNOWN[1][0] ? 0 : 1,
    [[a0, r0], [a1, r1]] = [KNOWN[k], KNOWN[k + 1]];
  return r0 * (r1 / r0) ** (Math.log(a / a0) / Math.log(a1 / a0));
}
/** セラミックの熱容量 [J/(mm³·K)]。アルミナの密度 3.9 g/cm³ × 比熱 0.8 J/(g·K) */
const HEAT = 3.1e-3;
/** 定格電力 [W] と、本体の長さと直径 [mm]（YAGEO CFR の 1/4 W） */
export const RATED = 0.25;
const L = 6.3,
  D = 2.4;
/** 熱抵抗 [K/W] と熱容量 [J/K] */
export const RTH = rthOf(L, D),
  CTH = HEAT * L * ((Math.PI * D * D) / 4);
/** 電力 p [W] が続いたときに落ち着く温度 [℃] */
export const settled = (p: number): number => TA + p * RTH;
/** 温度 T [℃] から dt [s] 後の温度。電力は刻みの間変わらない */
export const heat = (T: number, p: number, dt: number): number => {
  const to = settled(p);
  return to + (T - to) * Math.exp(-dt / (RTH * CTH));
};

/* ---------- 溝 ---------- */
/** 円筒の皮膜。長さの単位は何でもよい（抵抗値は比だけで決まる） */
export interface Film {
  /** 皮膜の長さの半分と半径 */
  H: number;
  R: number;
  /** 溝の間隔と幅 */
  p: number;
  k: number;
  /** 溝の巻き数 */
  g: number;
}
/** 溝の始まりの位置 */
export const startOf = (f: Film): number => -f.H * 0.86;
/** 溝の両端に残る、電流がらせんにならない部分の実効の巻き数 */
const ENDS = 0.8;
/**
 * 電流の通り道の、長さ ÷ 幅。all は全体で、end はそのうち両端の広い部分。
 * 溝が 3 巻き以上のときの近似で、皮膜を展開して格子で解いた値との差は −1〜+3 %
 */
export function squares(f: Film): { end: number; all: number } {
  const c = 2 * Math.PI * f.R,
    s = f.g - ENDS,
    end = (2.2 * (2 * f.H - s * f.p)) / c;
  return { end, all: end + (s * (c * c + f.p * f.p)) / ((f.p - f.k) * c) };
}
/** 抵抗値が r になる巻き数の皮膜。rs はシート抵抗 [Ω]。溝の間隔は、溝が皮膜の端まで届くように決める */
export function spread(H: number, R: number, rs: number, r: number): Film {
  let [lo, hi] = [2, 16];
  const at = (g: number): Film => ({ H, R, p: (1.72 * H) / g, k: H * 0.03, g });
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2;
    if (rs * squares(at(m)).all < r) lo = m;
    else hi = m;
  }
  return at(lo);
}
/** 皮膜を、角度の細かい列ごとに、溝で区切った面に分ける。t は電流の通り道での電圧の割合（0〜1）。溝は 1 巻きより長いとする */
export function patches(
  f: Film,
  put: (a0: number, a1: number, x: readonly [number, number, number, number], t: readonly [number, number]) => void,
  n = 56,
): void {
  const { H, p, k, g } = f,
    x0 = startOf(f),
    q = squares(f),
    e = q.end / q.all / 2,
    s = g - 1,
    at = (u: number): number => e + (1 - 2 * e) * Math.max(0, Math.min(1, u / s));
  for (let i = 0; i < n; i++) {
    const [v0, v1, vm] = [i / n, (i + 1) / n, (i + 0.5) / n],
      ms: number[] = [];
    for (let m = 0; m + vm < g; m++) ms.push(m);
    const cut = (m: number, v: number, d: number): number => x0 + p * (m + v) + (d * k) / 2;
    for (let j = 0; j <= ms.length; j++) {
      const [l, r] = [ms[j - 1], ms[j]] as (number | undefined)[],
        t: [number, number] =
          l === undefined ? [0, r === undefined ? 1 : e] : r === undefined ? [1 - e, 1] : [at(l + vm), at(l + vm)];
      put(
        v0 * 2 * Math.PI,
        v1 * 2 * Math.PI,
        [
          l === undefined ? -H : cut(l, v0, 1),
          l === undefined ? -H : cut(l, v1, 1),
          r === undefined ? H : cut(r, v1, -1),
          r === undefined ? H : cut(r, v0, -1),
        ],
        t,
      );
    }
  }
}
/** 電流の通り道の中央の線 [軸の位置, 角度]。角度は巻いた分だけ増える。溝は 1 巻きより長いとする */
export function route(f: Film): [number, number][] {
  const { H, p, g } = f,
    x0 = startOf(f);
  const s = g - 1,
    n = Math.max(1, Math.ceil(s * 40)),
    out: [number, number][] = [[-H, 0]];
  for (let i = 0; i <= n; i++) {
    const u = (s * i) / n;
    out.push([x0 + p * (u + 0.5), 2 * Math.PI * u]);
  }
  out.push([H, 2 * Math.PI * s]);
  return out;
}
