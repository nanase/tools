/**
 * マウスを置く面の細かい模様。5 µm ごとに明るさを持つ 5.12 mm 四方の絵を作り、端どうしをつないで繰り返す。
 * 作るのに 30〜230 ms かかるので、画面では surface-worker.ts で作る
 */
import { mulberry32 } from '@lib/num/rng';

/** 面の種類。並びは立体図の塗り方の番号（shader.ts の uMat）と同じ */
export const MATS = ['wood', 'paper', 'cloth', 'glass', 'mirror'] as const;
export type Mat = (typeof MATS)[number];
export interface Surface {
  readonly mat: Mat;
  /** レンズのぼけと、センサの 1 画素（60 µm）の広さでならした明るさ（0〜1） */
  readonly soft: Float32Array;
}

/** 絵の 1 辺の点の数。2 の累乗にして、端のつなぎを & で求める */
const N = 1024;
const M = N - 1;
/** 絵の 1 点の長さ [µm] */
const TEXEL = 5;
const TAU = 6.283;

/** 端がつながる値のノイズ。cx・cy は 1 辺のマスの数 */
function noise(cx: number, cy: number, seed: number): Float32Array {
  const rnd = mulberry32(seed),
    grid = new Float32Array(cx * cy).map(() => rnd()),
    out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const v = (y / N) * cy,
      j = Math.floor(v),
      f = v - j,
      fy = f * f * (3 - 2 * f),
      a = j * cx,
      b = ((j + 1) % cy) * cx;
    for (let x = 0; x < N; x++) {
      const u = (x / N) * cx,
        i = Math.floor(u),
        e = u - i,
        fx = e * e * (3 - 2 * e),
        k = (i + 1) % cx;
      out[y * N + x] =
        (grid[a + i] * (1 - fx) + grid[a + k] * fx) * (1 - fy) + (grid[b + i] * (1 - fx) + grid[b + k] * fx) * fy;
    }
  }
  return out;
}

/** 一辺 2r + 1 点の平均。端はつながっているものとする */
function boxBlur(src: Float32Array, r: number): Float32Array {
  const mid = new Float32Array(src.length),
    out = new Float32Array(src.length),
    w = 2 * r + 1;
  for (let y = 0; y < N; y++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[y * N + (k & M)];
    for (let x = 0; x < N; x++) {
      mid[y * N + x] = s / w;
      s += src[y * N + ((x + r + 1) & M)] - src[y * N + ((x - r) & M)];
    }
  }
  for (let x = 0; x < N; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += mid[(k & M) * N + x];
    for (let y = 0; y < N; y++) {
      out[y * N + x] = s / w;
      s += mid[((y + r + 1) & M) * N + x] - mid[((y - r) & M) * N + x];
    }
  }
  return out;
}

/** 繊維を 1 本ずつ重ねた高さ。width は太さ、length は長さ [点] */
function fibers(count: number, width: number, length: number, seed: number): Float32Array {
  const h = new Float32Array(N * N),
    rnd = mulberry32(seed);
  for (let k = 0; k < count; k++) {
    let x = rnd() * N,
      y = rnd() * N,
      a = rnd() * TAU;
    const bend = (rnd() - 0.5) * 0.02,
      w = width * (0.6 + rnd() * 0.8),
      len = length * (0.5 + rnd()),
      lift = 0.4 + rnd() * 0.6,
      R = Math.ceil(w);
    for (let s = 0; s < len; s += 1.5) {
      x += Math.cos(a) * 1.5;
      y += Math.sin(a) * 1.5;
      a += bend;
      for (let j = -R; j <= R; j++)
        for (let i = -R; i <= R; i++) {
          const q = 1 - (i * i + j * j) / (w * w);
          if (q <= 0) continue;
          const p = ((Math.floor(y) + j) & M) * N + ((Math.floor(x) + i) & M),
            v = lift * Math.sqrt(q) + (k / count) * 0.5;
          if (v > h[p]) h[p] = v;
        }
    }
  }
  return h;
}

/** 左から低い角度で照らしたときの明るさ。高さの傾きで明るくなり、くぼみは暗くなる */
function light(h: Float32Array, k: number, tone: (i: number) => number): Float32Array {
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x,
        slope = h[y * N + ((x + 2) & M)] - h[y * N + ((x - 2) & M)];
      out[i] = Math.max(0, Math.min(1, tone(i) * (1 + k * slope) + 0.12 * (h[i] - 0.5)));
    }
  return out;
}

function paper(): Float32Array {
  const h = boxBlur(fibers(2600, 4.2, 210, 11), 1),
    n = noise(9, 9, 5);
  return light(h, 0.85, (i) => 0.6 + 0.24 * (n[i] - 0.5) + 0.12 * (h[i] - 0.8));
}

/** 縦に長い導管を並べてから、木目が左右に走るように縦横を入れ替える */
function wood(): Float32Array {
  const a = noise(74, 5, 3),
    b = noise(210, 9, 4),
    c = noise(11, 3, 6),
    h = new Float32Array(N * N),
    rnd = mulberry32(8);
  for (let i = 0; i < h.length; i++) h[i] = 0.55 * a[i] + 0.45 * b[i];
  for (let k = 0; k < 130; k++) {
    const x = rnd() * N,
      y = rnd() * N,
      len = 60 + rnd() * 260,
      w = 3 + rnd() * 6;
    for (let s = 0; s < len; s++) {
      const q = w * Math.sqrt(1 - ((2 * s) / len - 1) ** 2),
        row = (Math.floor(y + s) & M) * N;
      for (let i = -q; i <= q; i++)
        h[row + (Math.floor(x + i + 4 * Math.sin(s / 60)) & M)] -= 0.7 * (1 - Math.abs(i) / (q + 1));
    }
  }
  const turn = (q: Float32Array): Float32Array => q.map((_, i) => q[(i & M) * N + (i >> 10)]),
    S = turn(boxBlur(h, 1)),
    A = turn(a),
    C = turn(c);
  return light(S, 0.5, (i) => 0.42 + 0.34 * (C[i] - 0.5) + 0.42 * (A[i] - 0.5) + Math.min(0, S[i]) * 0.6);
}

/** 16×16 の平織りに毛羽を足す */
function cloth(): Float32Array {
  const h = new Float32Array(N * N),
    n = noise(256, 256, 9),
    g = noise(23, 23, 10),
    fluff = fibers(900, 1.6, 90, 21),
    pitch = N / 16;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x,
        u = x / pitch,
        v = y / pitch,
        cu = Math.floor(u),
        cv = Math.floor(v),
        over = (cu + cv) % 2 === 0,
        p = over ? u - cu - 0.5 : v - cv - 0.5,
        q = over ? v - cv - 0.5 : u - cu - 0.5;
      h[i] =
        0.8 * Math.sqrt(Math.max(0, 1 - 4 * p * p)) * (0.55 + 0.45 * Math.cos(Math.PI * q)) +
        0.14 * n[i] +
        0.12 * Math.sin((q * 9 + p * 5) * 6.28) * 0.5 +
        0.25 * fluff[i];
    }
  const s = boxBlur(h, 1);
  return light(s, 1.1, (i) => 0.24 + 0.34 * s[i] * 0.7 + 0.3 * (g[i] - 0.5));
}

/** ガラス板と鏡は滑らかで、光がほとんどセンサへ戻らない。まばらなほこりだけが 2 次元の目印になる */
function dust(seed: number): Float32Array {
  const out = new Float32Array(N * N),
    rnd = mulberry32(seed);
  for (let k = 0; k < 26; k++) {
    const x = Math.floor(rnd() * N),
      y = Math.floor(rnd() * N),
      w = 3 + rnd() * 7,
      h = 0.25 + 0.75 * rnd(),
      R = Math.ceil(w * 1.5);
    for (let j = -R; j <= R; j++)
      for (let i = -R; i <= R; i++) {
        const q = 1 - (i * i + j * j) / (w * w * 2);
        if (q > 0) out[((y + j) & M) * N + ((x + i) & M)] += h * q;
      }
  }
  return out;
}

const MAKE: Record<Mat, () => Float32Array> = {
  wood,
  paper,
  cloth,
  glass: () => dust(31),
  mirror: () => dust(47),
};
export const makeSurface = (mat: Mat): Surface => ({ mat, soft: boxBlur(boxBlur(MAKE[mat](), 6), 5) });

/** 位置 (x, y) [µm] の、1 画素分の明るさ */
export function look({ soft: a }: Surface, x: number, y: number): number {
  const u = x / TEXEL,
    v = y / TEXEL,
    i = Math.floor(u),
    j = Math.floor(v),
    f = u - i,
    g = v - j,
    p = (j & M) * N,
    q = ((j + 1) & M) * N,
    c = i & M,
    d = (i + 1) & M;
  return (a[p + c] * (1 - f) + a[p + d] * f) * (1 - g) + (a[q + c] * (1 - f) + a[q + d] * f) * g;
}

/* ---------- 拭き跡 ---------- */

/** 筋の点の数と、1 点の長さ [µm] */
const STREAKS = 4096;
const STREAK_STEP = 10;
let streaks: Float32Array | null = null;
function makeStreaks(): Float32Array {
  const rnd = mulberry32(77),
    out = new Float32Array(STREAKS);
  for (let k = 0; k < 170; k++) {
    const n = 60 + Math.floor(rnd() * 260),
      a = rnd() * TAU,
      w = (0.4 + rnd()) / Math.sqrt(170);
    for (let i = 0; i < STREAKS; i++) out[i] += w * Math.sin((i / STREAKS) * n * TAU + a);
  }
  return out;
}
/** 拭き跡の弧の中心 [µm] */
export const SWIPE = { x: -210_000, y: 260_000 } as const;
/**
 * 拭き跡の明るさ（平均 0）。t は弧の中心からの距離 [µm]。
 * 布を弧の形に動かした筋なので、筋に沿った向きには変化しない
 */
export function swipe(t: number): number {
  streaks ??= makeStreaks();
  const u = t / STREAK_STEP,
    i = Math.floor(u),
    f = u - i;
  return streaks[i & (STREAKS - 1)] * (1 - f) + streaks[(i + 1) & (STREAKS - 1)] * f;
}
