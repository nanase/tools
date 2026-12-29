/**
 * 上端にふたの付いた管の曲げの振動。両端の自由な、太さの一様なティモシェンコ梁として解く。
 * 部分音の番号は低い順に 1 から数える。配列の添え字はそれより 1 小さい
 */

/** 真ちゅうの管 [m]・[Pa]・[kg/m³]・[kg]。cap はふたの質量で、録音の部分音の比に合わせた */
export const TUBE = { od: 0.03175, wall: 0.0014, E: 1.03e11, G: 3.85e10, rho: 8500, nu: 0.34, cap: 0.062 };
const { E, rho, nu } = TUBE,
  OUT = TUBE.od / 2,
  IN = OUT - TUBE.wall,
  AREA = Math.PI * (OUT ** 2 - IN ** 2),
  INERTIA = (Math.PI / 4) * (OUT ** 4 - IN ** 4),
  /** せん断の剛さ。薄い円管のせん断係数を掛ける */
  SHEAR = ((2 * (1 + nu)) / (4 + 3 * nu)) * TUBE.G * AREA;

/** 振動の形を表す点の数 */
export const NP = 65;
export interface Mode {
  f: number;
  /** 上端から下端までの振れ。モード質量が 1 になる大きさで、下端を正にそろえる */
  w: Float64Array;
}
export interface Tube {
  /** 長さ [m] */
  L: number;
  /** ふたの質量 [kg] */
  cap: number;
  /** 全体の質量 [kg] */
  M: number;
  /** 低い順の部分音 */
  modes: Mode[];
}

/** 振動数 f での、長さの向きの波数と、断面の傾きの係数 */
interface Waves {
  w2: number;
  p: number;
  q: number;
  h: number;
  g: number;
  L: number;
}
function waves(f: number, L: number): Waves {
  const w2 = (2 * Math.PI * f) ** 2,
    a = (w2 * rho * AREA) / SHEAR,
    b = (w2 * rho) / E,
    d = Math.sqrt((a - b) ** 2 / 4 + (w2 * rho * AREA) / (E * INERTIA)),
    p = Math.sqrt(d - (a + b) / 2),
    q = Math.sqrt(d + (a + b) / 2);
  return { w2, p, q, h: (p * p + a) / p, g: (q * q - a) / q, L };
}
/** 4 つの基本の形の、下端から x での変位・曲げ・せん断 */
function basis({ p, q, h, g, L }: Waves, x: number): [number[], number[], number[]] {
  const e1 = Math.exp(-p * x),
    e2 = Math.exp(-p * (L - x)),
    c = Math.cos(q * x),
    s = Math.sin(q * x);
  return [
    [e1, e2, c, s],
    [h * p * e1, h * p * e2, -g * q * c, -g * q * s],
    [(h - p) * e1, (p - h) * e2, (g - q) * s, (q - g) * c],
  ];
}
/** 端の条件。下端は曲げもせん断もなく、上端はせん断がふたを揺らす力になる。行ごとに大きさをそろえる */
function ends(w: Waves, cap: number): number[][] {
  const [, m0, v0] = basis(w, 0),
    [w1, m1, v1] = basis(w, w.L);
  return [m0, v0, m1, v1.map((v, i) => SHEAR * v - cap * w.w2 * w1[i])].map((r) => {
    const t = Math.max(...r.map(Math.abs));
    return r.map((v) => v / t);
  });
}
/** 4 × 4 の行列の、行 r の余因子 */
function cofactors(m: readonly number[][], r: number): number[] {
  const [a, b, c] = m.filter((_, i) => i !== r);
  return [0, 1, 2, 3].map((k) => {
    const [i, j, l] = [0, 1, 2, 3].filter((n) => n !== k),
      d = a[i] * (b[j] * c[l] - b[l] * c[j]) - a[j] * (b[i] * c[l] - b[l] * c[i]) + a[l] * (b[i] * c[j] - b[j] * c[i]);
    return (r + k) % 2 ? -d : d;
  });
}
/** 端の条件の行列式。0 になる振動数が部分音の高さになる */
function miss(f: number, L: number, cap: number): number {
  const m = ends(waves(f, L), cap);
  return cofactors(m, 0).reduce((s, v, i) => s + v * m[0][i], 0);
}
/** 振動数 f の部分音の形 */
function shapeOf(f: number, L: number, cap: number): Float64Array {
  const wv = waves(f, L),
    m = ends(wv, cap),
    /* 行列式が 0 なので、どの行の余因子も同じ向きを表す。最も大きい行を使う */
    size = (v: readonly number[]): number => Math.hypot(v[0], v[1], v[2], v[3]),
    k = [0, 1, 2, 3].map((r) => cofactors(m, r)).reduce((a, b) => (size(b) > size(a) ? b : a)),
    w = Float64Array.from({ length: NP }, (_, i) =>
      basis(wv, L * (1 - i / (NP - 1)))[0].reduce((s, v, j) => s + v * k[j], 0),
    ),
    mass = w.reduce(
      (s, v, i) => s + (rho * AREA * L * v * v * (i && i < NP - 1 ? 1 : 0.5)) / (NP - 1),
      cap * w[0] ** 2,
    ),
    unit = Math.sign(w[NP - 1]) / Math.sqrt(mass);
  return w.map((v) => v * unit);
}
/** 長さ L [m] の管の、低い方から n 個の部分音 */
export function makeTube(L: number, n = 16, cap = TUBE.cap): Tube {
  const modes: Mode[] = [];
  let f = 14 / L ** 2,
    v = miss(f, L, cap);
  while (modes.length < n && f < 20000) {
    const g = f * 1.025,
      u = miss(g, L, cap);
    if (v * u < 0) {
      let a = f,
        b = g;
      for (let i = 0; i < 34; i++) {
        const c = (a + b) / 2;
        if (v * miss(c, L, cap) <= 0) b = c;
        else a = c;
      }
      modes.push({ f: (a + b) / 2, w: shapeOf((a + b) / 2, L, cap) });
    }
    f = g;
    v = u;
  }
  return { L, cap, M: rho * AREA * L + cap, modes };
}

/** 基準の高さ [Hz]。オーケストラの楽器に多い値 */
export const A4 = 442;
export const hz = (n: number): number => A4 * 2 ** ((n - 69) / 12);
/** 聞こえる高さ [Hz]。4・5・6 番目の部分音がおよそ 2 : 3 : 4 に並ぶので、4 番目の 1 オクターブ下になる */
export const pitchOf = (t: Tube): number => t.modes[3].f / 2;
/** 聞こえる高さが音 n になる管の長さ [m] */
export function fitLen(n: number): number {
  let L = 1.449 * 2 ** (-(n - 60) / 24);
  for (let i = 0; i < 6; i++) L *= Math.sqrt(pitchOf(makeTube(L, 4)) / hz(n));
  return L;
}
/** 上端から割合 s の位置の振れ */
export function at(w: Float64Array, s: number): number {
  const p = Math.max(0, Math.min(NP - 1, s * (NP - 1))),
    i = Math.min(NP - 2, Math.floor(p));
  return w[i] + (w[i + 1] - w[i]) * (p - i);
}
/** 揺れない位置（節）。上端からの割合 */
export function nodes(w: Float64Array): number[] {
  const o: number[] = [];
  for (let i = 0; i < NP - 1; i++) if (w[i] * w[i + 1] < 0) o.push((i + w[i] / (w[i] - w[i + 1])) / (NP - 1));
  return o;
}
