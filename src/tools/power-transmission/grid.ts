/**
 * 送電の計算。家の電気製品が決まった電力を求めるとして、電線の両端の電圧と電流を求める。
 *
 * 電線は、抵抗・インダクタンス・静電容量が長さに沿って散らばる線（分布定数の線）として解く。
 * 家の側の電圧を V1、電流を I1（同じ向き）とすると、
 *   送り出す電圧 = A·V1 + B·I1、送り出す電流 = D·V1 + A·I1
 *   A = cosh γl、B = Z sinh γl、D = sinh γl / Z
 * になる。直流ではインダクタンスと静電容量の影響がなく、A = 1、B = 往復の抵抗、D = 0 である。
 *
 * 決めたこと: 交流は 50 Hz の実効値で、家の力率は 1。変圧器と変換器の損失は 0
 */

type Cx = readonly [re: number, im: number];
const mul = (a: Cx, b: Cx): Cx => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a: Cx, b: Cx): Cx => {
  const d = b[0] ** 2 + b[1] ** 2;
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const sqrt = (a: Cx): Cx => {
  const r = Math.sqrt(Math.hypot(...a)),
    t = Math.atan2(a[1], a[0]) / 2;
  return [r * Math.cos(t), r * Math.sin(t)];
};
const cosh = (a: Cx): Cx => [Math.cosh(a[0]) * Math.cos(a[1]), Math.sinh(a[0]) * Math.sin(a[1])];
const sinh = (a: Cx): Cx => [Math.sinh(a[0]) * Math.cos(a[1]), Math.cosh(a[0]) * Math.sin(a[1])];

/** 家の電気製品の電圧 [V] */
export const HOME = 100;
/** 家の電圧がこの範囲を外れたら知らせる [V]。標準電圧 100 V の供給で維持すべき値（電気事業法施行規則 第 38 条）の 101 ± 6 V */
export const LOW = 95;
export const HIGH = 107;

/** 電線の半径 5 mm、2 本の間隔 60 cm */
const LN = Math.log(600 / 5);
/** 往復 1 km あたりのインダクタンス [H]。(μ0/π)(ln(D/r) + 1/4) */
export const L_KM = 4e-4 * (LN + 0.25);
/** 往復 1 km あたりの静電容量 [F]。πε0 / ln(D/r) */
export const C_KM = (Math.PI * 8.854e-12 * 1000) / LN;
const OMEGA = 2 * Math.PI * 50;

export interface Cond {
  /** 発電機の電圧 [V] */
  vg: number;
  /** 変圧器・変換器で変えたあとの、送る電圧 [V] */
  vs: number;
  /** 家で使う電力 [W] */
  p: number;
  /** 電線の長さ [km] */
  km: number;
  /** 電線 1 本の 1 km あたりの抵抗 [Ω] */
  ohm: number;
}
/** 電線の途中の値 */
export interface Point {
  v: number;
  i: number;
  /** 風車からここまでに失われた電力 [W] と、送り出した電力に対する割合 */
  loss: number;
  lost: number;
}
export interface Line {
  /** 発電機の電圧 [V] と電流 [A] */
  vg: number;
  ig: number;
  /** 電線の風車の側と家の側の、電圧 [V] と電流 [A] */
  v0: number;
  i0: number;
  v1: number;
  i1: number;
  /** 家の電圧 [V] と電流 [A] */
  vh: number;
  ih: number;
  /** 送り出した電力・電線で失われる電力・家に届く電力 [W] */
  sent: number;
  loss: number;
  got: number;
  /** 送り出した電力のうち、失われる割合 */
  lost: number;
  /** 家で使う電力がすべて届くか */
  enough: boolean;
  /** 電線の u（0 が風車、1 が家）の位置の値 */
  at(u: number): Point;
}

/** 長さ km の電線の A・B・D */
function chain(km: number, ohm: number, ac: boolean): [Cx, Cx, Cx] {
  if (!ac)
    return [
      [1, 0],
      [2 * km * ohm, 0],
      [0, 0],
    ];
  const z: Cx = [2 * ohm, OMEGA * L_KM],
    y: Cx = [0, OMEGA * C_KM],
    [ga, gb] = sqrt(mul(z, y)),
    impedance = sqrt(div(z, y)),
    gl: Cx = [ga * km, gb * km],
    s = sinh(gl);
  return [cosh(gl), mul(impedance, s), div(s, impedance)];
}

/** dev は、変圧器・変換器で電圧を変えるか。変えないときは発電機の電圧のまま送る */
export function solve(c: Cond, dev: boolean, ac: boolean): Line {
  const v0 = dev ? c.vs : c.vg,
    [A, B] = chain(c.km, c.ohm, ac),
    a = Math.hypot(...A),
    b = Math.hypot(...B),
    re = A[0] * B[0] + A[1] * B[1];
  /* v0² = a²V1² + b²I1² + 2·re·P から V1² の 2 次方程式になる。解がある電力には上限があり（直流では v0²/4R）、
     足りないときは上限まで届いた状態にする。解は 2 つあり、電圧の高いほうを採る */
  const top = (v0 * v0) / (2 * (a * b + re)),
    got = Math.min(c.p, top),
    k = v0 * v0 - 2 * re * got,
    v1 = Math.sqrt((k + Math.sqrt(Math.max(0, k * k - 4 * (a * b * got) ** 2))) / (2 * a * a)),
    i1 = got / v1;
  /** 家から km だけ戻った所の、電圧・電流・通る電力 */
  const back = (km: number): [v: number, i: number, p: number] => {
    const [p, q, d] = chain(km, c.ohm, ac),
      v: Cx = [p[0] * v1 + q[0] * i1, p[1] * v1 + q[1] * i1],
      i: Cx = [d[0] * v1 + p[0] * i1, d[1] * v1 + p[1] * i1];
    return [Math.hypot(...v), Math.hypot(...i), v[0] * i[0] + v[1] * i[1]];
  };
  const [, i0, sent] = back(c.km),
    loss = sent - got,
    ratio = dev ? HOME / v0 : 1;
  return {
    vg: c.vg,
    ig: (i0 * v0) / c.vg,
    v0,
    i0,
    v1,
    i1,
    vh: v1 * ratio,
    ih: i1 / ratio,
    sent,
    loss,
    got,
    lost: loss / sent,
    enough: c.p <= top,
    at(u) {
      const [v, i, p] = back(c.km * (1 - u));
      return { v, i, loss: sent - p, lost: (sent - p) / sent };
    },
  };
}
