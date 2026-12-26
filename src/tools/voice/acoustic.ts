/**
 * 声道の中の音（DOM に依存しない）。短い管を伝達行列でつなぎ、声門の流れに対する唇の流れと、中の圧力を求める。
 * 壁の揺れと熱・粘性の損失は Sondhi と Schroeter (1987)、口からの放射は Caussé ほか (1984) の式。単位は cm・g・s
 */
export const RHO = 1.14e-3;
export const C = 3.5e4;
/** 声門のインピーダンスの平均（開いた面積 0.05 cm² ほど）の抵抗 [g/(cm⁴·s)] と質量 [g/cm⁴]。開いた面積に反比例する */
export const RG = 420;
export const LG = 0.0068;
export const AG = 0.05;

export interface Tube {
  a: ArrayLike<number>;
  /** 声道の長さ [cm] */
  len: number;
  /** 壁の揺れと損失を入れない（試験のため） */
  hard?: boolean;
}
type Cx = readonly [number, number];
/** 複素数の平方根（実部が正の側） */
function csqrt(re: number, im: number): Cx {
  const m = Math.hypot(re, im),
    b = Math.sqrt(Math.max(0, (m - re) / 2));
  return [Math.sqrt(Math.max(0, (m + re) / 2)), im < 0 ? -b : b];
}

/** 唇の放射インピーダンス（面積 a の開口） */
export function zRad(a: number, w: number): [number, number] {
  const z = Math.min(1.5, (w / C) * Math.sqrt(a / Math.PI)),
    l = z > 0 ? Math.log(z) : 0,
    z0 = (RHO * C) / a,
    z2 = z * z,
    z3 = z2 * z,
    z4 = z2 * z2;
  return [
    z0 * (z2 / 4 + 0.0127 * z4 + 0.082 * z4 * l - 0.023 * z4 * z2),
    z0 * (0.6133 * z - 0.036 * z3 + 0.034 * z3 * l - 0.0187 * z4 * z),
  ];
}

/** 長さ dl の管の伝達行列の要素（ch, γ·sh, sh/γ の実部と虚部）。断面積によらない */
export type Cell = readonly [number, number, number, number, number, number];
export function cell(w: number, dl: number, hard = false): Cell {
  if (hard) {
    const x = (w * dl) / C;
    return [Math.cos(x), 0, 0, Math.sin(x), 0, Math.sin(x)];
  }
  const al = csqrt(0, w * 4),
    A = 130 * Math.PI,
    B = (30 * Math.PI) ** 2,
    W0 = (406 * Math.PI) ** 2,
    /* β = jω·ω0² / ((jω + a)jω + b) + α */
    d0 = B - w * w,
    d1 = A * w,
    dm = d0 * d0 + d1 * d1,
    br = (w * W0 * d1) / dm + al[0],
    e = (w * W0 * d0) / dm + al[1] + w,
    /* γ = √((α + jω) / (β + jω))、σ = γ(β + jω) */
    em = br * br + e * e,
    g = csqrt((al[0] * br + (al[1] + w) * e) / em, ((al[1] + w) * br - al[0] * e) / em),
    xr = ((g[0] * br - g[1] * e) * dl) / C,
    xi = ((g[0] * e + g[1] * br) * dl) / C,
    co = Math.cos(xi),
    sn = Math.sin(xi),
    hc = Math.cosh(xr),
    hs = Math.sinh(xr),
    s0 = hs * co,
    s1 = hc * sn,
    gm = g[0] * g[0] + g[1] * g[1];
  return [
    hc * co,
    hs * sn,
    s0 * g[0] - s1 * g[1],
    s0 * g[1] + s1 * g[0],
    (s0 * g[0] + s1 * g[1]) / gm,
    (s1 * g[0] - s0 * g[1]) / gm,
  ];
}
/** 圧力 p と流れ u（複素数） */
export type Flux = [pr: number, pi: number, ur: number, ui: number];
/** 断面積 a の管を 1 つ、唇の側から声門の側へさかのぼる */
export function back(m: Cell, a: number, [pr, pi, ur, ui]: Flux): Flux {
  const z = (RHO * C) / a;
  return [
    m[0] * pr - m[1] * pi + z * (m[2] * ur - m[3] * ui),
    m[0] * pi + m[1] * pr + z * (m[2] * ui + m[3] * ur),
    m[0] * ur - m[1] * ui + (m[4] * pr - m[5] * pi) / z,
    m[0] * ui + m[1] * ur + (m[4] * pi + m[5] * pr) / z,
  ];
}

export interface At {
  /** 唇の流れ / 声門の流れ */
  h: [number, number];
  /** 各管の入口の圧力 / 声門の流れ（管の数 + 1 個。最後は唇） */
  p?: Float64Array;
}
/** 周波数 f [Hz] での応答。field なら管の中の圧力も返す */
export function at(t: Tube, f: number, field = false): At {
  const w = 2 * Math.PI * f,
    n = t.a.length,
    m = cell(w, t.len / n, t.hard),
    p = field ? new Float64Array(2 * (n + 1)) : undefined;
  /* 唇の流れを 1 として、声門の側へさかのぼる */
  let q: Flux = [...zRad(t.a[n - 1], w), 1, 0];
  p?.set([q[0], q[1]], 2 * n);
  for (let i = n - 1; i >= 0; i--) {
    q = back(m, t.a[i], q);
    p?.set([q[0], q[1]], 2 * i);
  }
  /* 声門のインピーダンスへ逃げる分 */
  let [pr, pi, dr, di] = q;
  if (!t.hard) {
    const x = w * LG,
      g = RG * RG + x * x;
    dr += (pr * RG + pi * x) / g;
    di += (pi * RG - pr * x) / g;
  }
  const d = dr * dr + di * di,
    h: [number, number] = [dr / d, -di / d];
  if (p)
    for (let i = 0; i <= n; i++) {
      pr = p[2 * i];
      pi = p[2 * i + 1];
      p[2 * i] = pr * h[0] - pi * h[1];
      p[2 * i + 1] = pr * h[1] + pi * h[0];
    }
  return { h, p };
}
export interface Peak {
  f: number;
  /** 半値幅 [Hz] */
  bw: number;
}
/** 共鳴を低い方から探す。10 Hz おきに見て、山の前後を放物線で詰める */
export function peaks(t: Tube, max = 5000, count = 5): Peak[] {
  const d = 10,
    out: Peak[] = [];
  const m2 = (f: number): number => {
    const { h } = at(t, f);
    return h[0] * h[0] + h[1] * h[1];
  };
  let a = m2(60),
    b = m2(60 + d);
  for (let f = 60 + 2 * d; f < max && out.length < count; f += d) {
    const c = m2(f);
    if (b > a && b >= c) {
      /* 1/|H|² は山の近くで放物線になる */
      const A = 1 / a,
        B = 1 / b,
        E = 1 / c,
        k = (A - 2 * B + E) / 2,
        s = (E - A) / 2,
        x = k > 0 ? -s / (2 * k) : 0,
        v = Math.max(1e-12, B - (k > 0 ? (s * s) / (4 * k) : 0));
      out.push({ f: f - d + x * d, bw: 2 * d * Math.sqrt(v / Math.max(1e-12, k)) });
    }
    a = b;
    b = c;
  }
  return out;
}
