/**
 * 時刻と高さで変わる音色の補正。計算を簡単にしたために残った差（帯域ごとの出方と減り方）を、録音を測った少ない節の値 [dB] でならす。
 * 節は高さ 22 × 時刻 8。太鼓のはっきりした響きが並ぶ 1 kHz より下は細かくとる。間は直線で結ぶので、細かな揺れや音の並びは計算のまま残る
 */
import { minPhase, multiply, RATE, transform } from './fourier';

const LF = [
    70, 110, 150, 190, 230, 280, 335, 400, 485, 560, 640, 740, 860, 1000, 1300, 1700, 2600, 4000, 6000, 8800, 12500,
    17000,
  ].map(Math.log),
  TT = [0.0012, 0.006, 0.02, 0.06, 0.15, 0.38, 0.9, 2],
  LT = TT.map(Math.log),
  NF = LF.length,
  NT = TT.length,
  /** 波形の鳴り始めの位置 [標本]（kit.ts がそろえる） */
  START = 24;

/** 対数の節の並び L の中での x の位置 [番号, 次の節までの割合]。端の外は端の値にする */
function place(L: readonly number[], x: number): [number, number] {
  const l = Math.log(Math.max(1e-6, x)),
    n = L.length;
  if (l <= L[0]) return [0, 0];
  for (let k = 1; k < n; k++) if (l <= L[k]) return [k - 1, (l - L[k - 1]) / (L[k] - L[k - 1])];
  return [n - 2, 1];
}

/** 強さ s（0〜1）での補正。c は弱い・ふつう・強いの 3 枚 */
export function mixTone(c: readonly (readonly number[])[], s: number): number[] {
  const [a, b, u] = s < 0.55 ? [c[0], c[1], s / 0.55] : [c[1], c[2], (s - 0.55) / 0.45],
    q = Math.max(0, Math.min(1, u));
  return a.map((x, i) => x + (b[i] - x) * q);
}

/** 1 つの時刻の節の並び g（高さごとの dB）をフィルタにする。q 倍の高さの楽器では、1 kHz より下の節も一緒に動かす */
function filterOf(g: readonly number[], q: number): Float64Array {
  const N = 4096,
    h = minPhase(N, (f) => {
      const [a, v] = place(LF, f * q ** -Math.max(0, Math.min(1, Math.log2(2000 / Math.max(1, f)))));
      return ((g[a] * (1 - v) + g[a + 1] * v) * Math.LN10) / 20;
    });
  /* 後ろの半分を捨て、残りの終わりを丸める */
  return Float64Array.from({ length: N / 2 }, (_, i) =>
    i < N / 4 ? h[i] : h[i] * (0.5 + 0.5 * Math.cos((Math.PI * (i - N / 4)) / (N / 4))),
  );
}

/** 時刻の節ごとに波形を切り分け、それぞれのフィルタに通して足す。節の間は重なりを直線で替える */
export function applyTone(x: Float32Array, g: readonly number[], q: number): Float32Array {
  const M = 8192,
    H = M - 2048,
    n = x.length,
    out = new Float32Array(n),
    at = (k: number) => TT[k] * RATE + START,
    knot = new Uint8Array(n),
    next = new Float32Array(n);
  for (let i = 0; i < n; i++) [knot[i], next[i]] = place(LT, Math.max(1e-5, (i - START) / RATE));
  for (let k = 0; k < NT; k++) {
    const from = k ? Math.floor(at(k - 1)) : 0,
      to = Math.min(n, k < NT - 1 ? Math.ceil(at(k + 1)) : n);
    if (from >= to) continue;
    const hr = new Float64Array(M),
      hi = new Float64Array(M);
    hr.set(filterOf(g.slice(k * NF, (k + 1) * NF), q));
    transform(hr, hi);
    /* 実部と虚部に続きの 2 区間を入れ、1 回の変換で 2 つ分を畳み込む */
    for (let o = from; o < to; o += H * 2) {
      const a = new Float64Array(M),
        b = new Float64Array(M);
      for (let i = 0; i < H * 2 && o + i < to; i++) {
        const j = o + i,
          w = knot[j] === k ? 1 - next[j] : knot[j] + 1 === k ? next[j] : 0;
        if (i < H) a[i] = x[j] * w;
        else b[i - H] = x[j] * w;
      }
      transform(a, b);
      multiply(a, b, hr, hi);
      for (let i = 0; i < M; i++) {
        a[i] /= M;
        b[i] /= M;
      }
      transform(a, b);
      for (let i = 0; i < M; i++) {
        const j = o + i;
        if (j < n) out[j] += a[i];
        if (j + H < n) out[j + H] -= b[i];
      }
    }
  }
  return out;
}
