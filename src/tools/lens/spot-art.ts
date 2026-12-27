/**
 * 収差の図の点像: 1 点から出た光線をたくさん追い、F・d・C 線の 3 色の光を足し込んだ画像。顕微鏡で見た星の像のように、
 * 3 色がそろう所は白く、ずれた所は色が残る。plot.ts の spotSvg が SVG の中に置く
 */
import { WAVES } from './analysis';
import { aimChief, fieldU, objRay, type State, traceFwd } from './optics';

/** 画像の細かさ: 一辺 [画素] と、波長 1 つあたりの光線（左右対称なので半分を追って写す） */
export interface SpotQ {
  n: number;
  rays: number;
}
export const FINE: SpotQ = { n: 360, rays: 4000 };
/** 操作している間に出す粗い画像 */
export const QUICK: SpotQ = { n: 120, rays: 600 };
/** F・d・C 線の光の色（sRGB の線形の値） */
const HUE = [
  [0.16, 0.34, 1],
  [0.14, 0.92, 0.26],
  [1, 0.2, 0.12],
];

/** 波長ごとの光線の点 [µm]（d 線の重心から） */
export function cloud(st: State, h: number, rays: number): Float32Array[] {
  const u = fieldU(st, h),
    R = st.rep * 1.25;
  let cy = 0,
    cn = 0;
  const L = WAVES.map((l, w) => {
    const yc = aimChief(st, u, l),
      o: number[] = [];
    for (let i = 0; i < rays; i++) {
      /* ひまわりの並び: 瞳の面積に一様 */
      const r = R * Math.sqrt((i + 0.5) / rays),
        t = i * 2.399963,
        q = objRay(st, u, r * Math.cos(t), r * Math.sin(t), yc);
      if (traceFwd(st, q, l) >= 0) continue;
      o.push(q.x * 1000, q.y * 1000);
      if (w === 1) {
        cy += q.y * 1000;
        cn++;
      }
    }
    return Float32Array.from(o);
  });
  cy /= cn || 1;
  for (const o of L) for (let i = 1; i < o.length; i += 2) o[i] -= cy;
  return L;
}

/** 光を n×n のセルに加算する（half は半幅 [µm]）。値は 1 本を 1 とした面密度の相対値 */
function splat(L: Float32Array[], half: number, { n, rays }: SpotQ): Float32Array[] {
  const k = n / 2 / half,
    e = (0.5 * n * n) / rays;
  return L.map((o) => {
    const a = new Float32Array(n * n);
    for (let i = 0; i < o.length; i += 2)
      for (const m of [1, -1]) {
        const x = n / 2 + m * o[i] * k - 0.5,
          y = n / 2 - o[i + 1] * k - 0.5,
          X = Math.floor(x),
          Y = Math.floor(y),
          u = x - X,
          v = y - Y;
        if (X < 0 || Y < 0 || X > n - 2 || Y > n - 2) continue;
        const q = Y * n + X;
        a[q] += e * (1 - u) * (1 - v);
        a[q + 1] += e * u * (1 - v);
        a[q + n] += e * (1 - u) * v;
        a[q + n + 1] += e * u * v;
      }
    return a;
  });
}
/** 縦横に分けたぼかし（s は半径 [セル]） */
function blur(a: Float32Array, n: number, s: number): Float32Array {
  const r = Math.ceil(s * 2.5),
    g = Float32Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s)));
  const t = g.reduce((p, q) => p + q, 0);
  let src = a;
  for (const [d, e] of [
    [1, n],
    [n, 1],
  ]) {
    const o = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const v = src[j * e + i * d];
        if (v === 0) continue;
        const i0 = Math.max(0, i - r),
          i1 = Math.min(n - 1, i + r);
        for (let k = i0; k <= i1; k++) o[j * e + k * d] += (v * g[k - i + r]) / t;
      }
    src = o;
  }
  return src;
}
/** 光の密度。光線がまばらな所ほど広くぼかして、粒に分かれないようにする */
function density(L: Float32Array[], half: number, q: SpotQ): Float32Array[] {
  const { n, rays } = q,
    s = n / 240,
    raw = splat(L, half, q),
    /** 1 セルに 1 本のときの値 */
    one = (0.5 * n * n) / rays;
  return raw.map((a) => {
    const m = blur(a, n, s * 2);
    /* 元の点を密な所とまばらな所に分け、まばらな所の光だけを広くぼかす */
    const dense = new Float32Array(n * n),
      thin = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) {
      if (a[i] === 0) continue;
      const w = Math.min(1, Math.max(0, (m[i] / one) * s * s * 2.2 - 0.5));
      dense[i] = a[i] * w;
      thin[i] = a[i] * (1 - w);
    }
    const f = blur(dense, n, s),
      g = blur(thin, n, s * 3);
    return f.map((v, i) => v + g[i]);
  });
}
const srgb = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** 点像の画素（RGBA）。half は画像の半幅 [µm] */
export function spotPixels(L: Float32Array[], half: number, q: SpotQ): Uint8ClampedArray<ArrayBuffer> {
  const f = density(L, half, q),
    px = new Uint8ClampedArray(q.n * q.n * 4);
  const c = [0, 0, 0];
  for (let i = 0; i < q.n * q.n; i++) {
    px[i * 4 + 3] = 255;
    const t = f[0][i] + f[1][i] + f[2][i];
    if (t <= 0) continue;
    /* 3 色を混ぜた色（いちばん強い成分が 1）。そろうと白、ずれると色が残る */
    const top = Math.max(f[0][i], f[1][i], f[2][i]);
    c.fill(0);
    for (let w = 0; w < 3; w++) {
      const a = (f[w][i] / top) ** 1.6;
      for (let k = 0; k < 3; k++) c[k] += HUE[w][k] * a;
    }
    const m = Math.max(c[0], c[1], c[2]);
    /* 強い所と弱い所の両方が見えるように、対数に近い濃さにする。とても強い所は白へ寄せる */
    const v = 0.155 * Math.log1p(t * 1.6),
      lit = v ** 1.15 / m,
      white = Math.max(0, v - 0.75) * 1.6;
    for (let k = 0; k < 3; k++) px[i * 4 + k] = srgb(Math.min(1, lit * c[k] + white));
  }
  return px;
}
/** 点像の画像の URL */
export function spotUrl(L: Float32Array[], half: number, q: SpotQ): string {
  const c = document.createElement('canvas');
  c.width = c.height = q.n;
  c.getContext('2d')?.putImageData(new ImageData(spotPixels(L, half, q), q.n, q.n), 0, 0);
  return c.toDataURL();
}
