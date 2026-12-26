/**
 * ちりの散乱の表（aerosol.json）を作る。球の粒のミー散乱を、粒の大きさの分布で平均する。
 * bun run data:sky-color-aerosol で走らせる。屈折率と大きさの分布の出典は ../SOURCES.md
 */
import { writeFileSync } from 'node:fs';
import { ANG, LAM } from '../grid';

type C = [number, number];
const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
  div = (a: C, b: C): C => {
    const d = b[0] * b[0] + b[1] * b[1];
    return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
  },
  sub = (a: C, b: C): C => [a[0] - b[0], a[1] - b[1]],
  add = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]];
const MU = ANG.map((d) => Math.cos((d * Math.PI) / 180));

/** 半径 / 波長の大きさ x、屈折率 m（虚部は正）の Qext・Qsca・|S1|²+|S2|²（Bohren・Huffman の級数） */
function mie(x: number, m: C, s12: Float64Array): [number, number] {
  const nmax = Math.ceil(x + 4 * Math.cbrt(x) + 2),
    mx: C = [m[0] * x, m[1] * x],
    nd = Math.ceil(Math.max(nmax, Math.hypot(...mx)) + 16),
    D: C[] = new Array(nd + 1);
  D[nd] = [0, 0];
  for (let n = nd; n > 0; n--) {
    const t = div([n, 0], mx);
    D[n - 1] = sub(t, div([1, 0], add(D[n], t)));
  }
  let p0 = Math.cos(x),
    p1 = Math.sin(x),
    c0 = -Math.sin(x),
    c1 = Math.cos(x),
    qe = 0,
    qs = 0;
  const K = MU.length,
    s = new Float64Array(4 * K),
    pi0 = new Float64Array(K),
    pi1 = new Float64Array(K).fill(1);
  for (let n = 1; n <= nmax; n++) {
    const p = ((2 * n - 1) / x) * p1 - p0,
      c = ((2 * n - 1) / x) * c1 - c0,
      xi: C = [p, -c],
      xi1: C = [p1, -c1],
      f = (q: C): C => {
        const g: C = [q[0] + n / x, q[1]];
        return div([g[0] * p - p1, g[1] * p], sub(mul(g, xi), xi1));
      },
      a = f(div(D[n], m)),
      b = f(mul(D[n], m)),
      w = 2 * n + 1,
      fn = w / (n * (n + 1));
    qe += w * (a[0] + b[0]);
    qs += w * (a[0] ** 2 + a[1] ** 2 + b[0] ** 2 + b[1] ** 2);
    for (let k = 0; k < K; k++) {
      const pi = pi1[k],
        tau = n * MU[k] * pi - (n + 1) * pi0[k];
      s[4 * k] += fn * (a[0] * pi + b[0] * tau);
      s[4 * k + 1] += fn * (a[1] * pi + b[1] * tau);
      s[4 * k + 2] += fn * (a[0] * tau + b[0] * pi);
      s[4 * k + 3] += fn * (a[1] * tau + b[1] * pi);
      pi1[k] = ((2 * n + 1) * MU[k] * pi - (n + 1) * pi0[k]) / n;
      pi0[k] = pi;
    }
    p0 = p1;
    p1 = p;
    c0 = c1;
    c1 = c;
  }
  for (let k = 0; k < K; k++) s12[k] = s[4 * k] ** 2 + s[4 * k + 1] ** 2 + s[4 * k + 2] ** 2 + s[4 * k + 3] ** 2;
  return [(2 / x ** 2) * qe, (2 / x ** 2) * qs];
}

interface Kind {
  n: (um: number) => C /** 粒の数の分布 dN/dlnr（r は µm） */;
  dn: (r: number) => number;
  r0: number;
  r1: number;
}
/** 体積の対数正規分布 2 つ（Dubovik ほか 2002 の表 1 の形）→ 数の分布 */
const vol =
  (...ms: [cv: number, rv: number, s: number][]) =>
  (r: number): number =>
    ms.reduce((q, [cv, rv, s]) => q + (cv / s) * Math.exp(-(Math.log(r / rv) ** 2) / (2 * s * s)), 0) / r ** 3;
const lerpK =
  (t: [number, number][]) =>
  (um: number): number => {
    const i = Math.max(0, Math.min(t.length - 2, t.findIndex(([l]) => l > um) - 1)),
      [a, x] = t[i],
      [b, y] = t[i + 1];
    return x + (y - x) * Math.min(1, Math.max(0, (um - a) / (b - a)));
  };
/** 赤鉄鉱の屈折率 [波長 µm, 実部, 虚部]（0.39〜0.70 µm） */
const HEM: readonly (readonly [number, number, number])[] = [
  [0.39, 2.387, 1.097],
  [0.4, 2.475, 1.096],
  [0.41, 2.56, 1.075],
  [0.42, 2.638, 1.04],
  [0.43, 2.708, 0.993],
  [0.44, 2.766, 0.936],
  [0.45, 2.809, 0.873],
  [0.46, 2.837, 0.813],
  [0.47, 2.858, 0.758],
  // biome-ignore lint/suspicious/noApproximativeNumericConstant: 測られた屈折率で、1/√2 とは関係がない
  [0.48, 2.876, 0.707],
  [0.49, 2.89, 0.654],
  [0.5, 2.893, 0.602],
  [0.51, 2.887, 0.56],
  [0.52, 2.881, 0.532],
  [0.53, 2.885, 0.512],
  [0.54, 2.901, 0.492],
  [0.55, 2.927, 0.46],
  [0.56, 2.951, 0.413],
  [0.57, 2.963, 0.351],
  [0.58, 2.956, 0.286],
  [0.59, 2.931, 0.229],
  [0.6, 2.898, 0.186],
  [0.61, 2.862, 0.156],
  [0.62, 2.83, 0.134],
  [0.63, 2.8, 0.119],
  [0.64, 2.775, 0.11],
  [0.65, 2.753, 0.103],
  [0.66, 2.736, 0.096],
  [0.67, 2.719, 0.089],
  [0.68, 2.703, 0.083],
  [0.69, 2.688, 0.078],
  [0.7, 2.675, 0.075],
];
const hemN = lerpK(HEM.map(([l, n]) => [l, n])),
  hemK = lerpK(HEM.map(([l, , k]) => [l, k]));
/** 長石 97 % に赤鉄鉱 3 % を混ぜた屈折率（Maxwell Garnett） */
function mars(um: number): C {
  const em: C = [2.25, 0],
    h: C = [hemN(um), hemK(um)],
    ei = mul(h, h),
    f = 0.03,
    b = div(sub(ei, em), add(ei, [4.5, 0])),
    e = mul(em, div([1 + 2 * f * b[0], 2 * f * b[1]], [1 - f * b[0], -f * b[1]])),
    r = Math.hypot(...e);
  return [Math.sqrt((r + e[0]) / 2), Math.sqrt((r - e[0]) / 2)];
}
/** 有効半径と有効分散の対数正規分布（数の分布） */
const lnr =
  (re: number, ve: number, N: number) =>
  (r: number): number => {
    const s2 = Math.log(1 + ve),
      rg = re / (1 + ve) ** 2.5;
    return (N / Math.sqrt(s2)) * Math.exp(-(Math.log(r / rg) ** 2) / (2 * s2));
  };
const small = lnr(0.04, 0.1, 1000),
  big = lnr(1.4, 0.35, 1),
  dk = lerpK([
    [0.44, 0.0029],
    [0.67, 0.0013],
    [0.87, 0.001],
  ]);
const KINDS: Record<string, Kind> = {
  haze: { n: () => [1.41, 0.003], dn: vol([0.036, 0.146, 0.38], [0.0196, 3.15, 0.75]), r0: 0.03, r1: 15 },
  dust: { n: (l) => [1.56, dk(l)], dn: vol([0.03, 0.12, 0.4], [0.47, 2.32, 0.6]), r0: 0.03, r1: 12 },
  mars: { n: mars, dn: (r) => small(r) + big(r), r0: 0.01, r1: 9 },
};
const NR = 260,
  out: Record<string, { ext: number[]; w: number[]; g: number[]; p: number[][] }> = {};
for (const [name, k] of Object.entries(KINDS)) {
  const one = (um: number): { e: number; s: number; p: Float64Array } => {
    const P = new Float64Array(ANG.length),
      s12 = new Float64Array(ANG.length),
      m = k.n(um);
    let e = 0,
      s = 0;
    for (let i = 0; i < NR; i++) {
      const r = k.r0 * (k.r1 / k.r0) ** ((i + 0.5) / NR),
        x = (2 * Math.PI * r) / um,
        [qe, qs] = mie(x, m, s12),
        a = k.dn(r) * Math.PI * r * r;
      e += a * qe;
      s += a * qs;
      /* 位相関数（全立体角で 1）: (|S1|²+|S2|²) / (2π x² Qsca) を散乱断面積で平均 */
      for (let j = 0; j < P.length; j++) P[j] += (a * s12[j]) / (2 * Math.PI * x * x);
    }
    for (let j = 0; j < P.length; j++) P[j] /= s;
    return { e, s, p: P };
  };
  const ref = one(0.55).e,
    o = { ext: [] as number[], w: [] as number[], g: [] as number[], p: [] as number[][] };
  for (const l of LAM) {
    const q = one(l / 1000);
    let sum = 0,
      g = 0;
    for (let j = 1; j < ANG.length; j++) {
      const d = MU[j - 1] - MU[j],
        f = (q.p[j - 1] + q.p[j]) / 2;
      sum += 2 * Math.PI * d * f;
      g += 2 * Math.PI * d * f * ((MU[j] + MU[j - 1]) / 2);
    }
    o.ext.push(+(q.e / ref).toPrecision(4));
    o.w.push(+(q.s / q.e).toPrecision(4));
    o.g.push(+(g / sum).toPrecision(3));
    o.p.push([...q.p].map((v) => +(v / sum).toPrecision(3)));
    if (Math.abs(sum - 1) > 0.03) console.log('正規化', name, l, sum.toFixed(3));
  }
  out[name] = o;
  console.log(name, 'ext', o.ext.join(' '), '\n  w', o.w.join(' '), '\n  g', o.g.join(' '));
}
writeFileSync(new URL('../aerosol.json', import.meta.url), `${JSON.stringify(out)}\n`);
