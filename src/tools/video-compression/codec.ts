/**
 * 動画の符号化の計算。H.264 などに共通する骨組みだけを、16×16 画素のマクロブロックごとに計算する:
 * フレーム内予測・動きの探索・動き補償・残差の DCT と量子化・ビット数。
 * 省いたところは SOURCES.md と Theory.astro の「このツールで決めたこと」にある
 */
import { fdct, idct } from '@lib/imgfmt/jpeg/dct';
import { ZIGZAG } from '@lib/imgfmt/jpeg/tables';

/** マクロブロックの 1 辺（画素） */
export const MB = 16;
/** 圧縮前のマクロブロック 1 つのビット数（RGB 各 8 ビット） */
export const MB_BITS = MB * MB * 24;
export type Kind = 'I' | 'P';
/** 記録方法: intra = コマごと、diff = 同じ場所との差、mc = 動き補償 */
export type Method = 'intra' | 'diff' | 'mc';
export const METHODS: readonly Method[] = ['intra', 'diff', 'mc'];
/** マクロブロックの種類: 周りの画素から予測、前のコマからコピーして残差を足す、コピーだけ */
export const INTRA = 0,
  INTER = 1,
  SKIP = 2;

/** 1 コマの画像。明るさ y と、縦横を半分に間引いた色差 u・v */
export interface Pic {
  w: number;
  h: number;
  y: Uint8Array;
  u: Uint8Array;
  v: Uint8Array;
}
export const newPic = (w: number, h: number): Pic => ({
  w,
  h,
  y: new Uint8Array(w * h).fill(128),
  u: new Uint8Array((w * h) >> 2).fill(128),
  v: new Uint8Array((w * h) >> 2).fill(128),
});

/** 1 コマを符号化した結果。配列はマクロブロックの順（左上から行ごと） */
export interface Coded {
  kind: Kind;
  mode: Uint8Array;
  /** フレーム内予測の向き（0 = 平均、1 = 左から、2 = 上から） */
  dir: Uint8Array;
  /** 動きベクトル x, y（1/4 画素単位） */
  mv: Int16Array;
  /** 量子化した係数。8×8 が 6 つ（明るさ 4・色差 2）ずつ */
  coef: Int16Array;
  /** ビット数: 動きベクトルとブロックの種類、残差 */
  bMv: Uint16Array;
  bRes: Uint16Array;
  /** コマの合計のビット数と、そのうちの bMv の合計 */
  bits: number;
  mvBits: number;
}

/** コマの見出しに見込むビット数 */
const HEAD = 32;
const toByte = (x: number): number => (x < 0 ? 0 : x > 255 ? 255 : (x + 0.5) | 0);

/* ---------- 色 ---------- */
export function fromRgba(d: ArrayLike<number>, w: number, h: number): Pic {
  const p = newPic(w, h),
    cw = w >> 1;
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2) {
      let cb = 0,
        cr = 0;
      for (let k = 0; k < 4; k++) {
        const at = (y + (k >> 1)) * w + x + (k & 1),
          r = d[at * 4],
          b = d[at * 4 + 2],
          l = 0.299 * r + 0.587 * d[at * 4 + 1] + 0.114 * b;
        p.y[at] = toByte(l);
        cb += b - l;
        cr += r - l;
      }
      const c = (y >> 1) * cw + (x >> 1);
      p.u[c] = toByte(128 + (cb / 4) * 0.564);
      p.v[c] = toByte(128 + (cr / 4) * 0.713);
    }
  return p;
}
export function toRgba(p: Pic, out: Uint8ClampedArray): void {
  const cw = p.w >> 1;
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const i = y * p.w + x,
        c = (y >> 1) * cw + (x >> 1),
        cb = p.u[c] - 128,
        cr = p.v[c] - 128;
      out[i * 4] = p.y[i] + 1.402 * cr;
      out[i * 4 + 1] = p.y[i] - 0.344 * cb - 0.714 * cr;
      out[i * 4 + 2] = p.y[i] + 1.772 * cb;
      out[i * 4 + 3] = 255;
    }
}
/** a − b を、灰色 128 からのずれにして k 倍に強める */
export function diffRgba(a: Pic, b: Pic, k: number, out: Uint8ClampedArray): void {
  const cw = a.w >> 1;
  for (let y = 0; y < a.h; y++)
    for (let x = 0; x < a.w; x++) {
      const i = y * a.w + x,
        c = (y >> 1) * cw + (x >> 1),
        l = 128 + k * (a.y[i] - b.y[i]),
        cb = k * (a.u[c] - b.u[c]),
        cr = k * (a.v[c] - b.v[c]);
      out[i * 4] = l + 1.402 * cr;
      out[i * 4 + 1] = l - 0.344 * cb - 0.714 * cr;
      out[i * 4 + 2] = l + 1.772 * cb;
      out[i * 4 + 3] = 255;
    }
}

/* ---------- 指数ゴロム符号の長さ ---------- */
export const ue = (v: number): number => 2 * (31 - Math.clz32(v + 1)) + 1;
export const se = (v: number): number => ue(v > 0 ? 2 * v - 1 : -2 * v);
/** 8×8 の係数を「0 の続く数・大きさ・符号」の組で書いたビット数。すべて 0 なら 0 */
function blockBits(c: Int16Array, o: number): number {
  let n = 0,
    run = 0,
    bits = 0;
  for (const z of ZIGZAG) {
    const v = c[o + z];
    if (!v) run++;
    else {
      bits += ue(run) + ue(Math.abs(v) - 1) + 1;
      run = 0;
      n++;
    }
  }
  return n ? bits + ue(n - 1) : 0;
}

/* ---------- 予測。マクロブロック 1 つ分を P（明るさ 256・色差 64 ずつ）に書く ---------- */
const NB = 6,
  SIZE = 384;
/** 8×8 の番号 → P での先頭と 1 行の長さ */
const AT = [0, 8, 128, 136, 256, 320],
  ROW = [16, 16, 16, 16, 8, 8];

/** 1 面から n×n をコピーする。mx・my は 1/frac 画素で、画素の間は双線形で求める。画像の外は縁の画素を延ばす */
function copyPlane(
  s: Uint8Array,
  w: number,
  h: number,
  bx: number,
  by: number,
  n: number,
  mx: number,
  my: number,
  frac: number,
  P: Float32Array,
  o: number,
): void {
  const ix = Math.floor(mx / frac),
    iy = Math.floor(my / frac),
    fx = mx / frac - ix,
    fy = my / frac - iy,
    row = (y: number): number => Math.max(0, Math.min(h - 1, y)) * w,
    col = (x: number): number => Math.max(0, Math.min(w - 1, x));
  for (let y = 0; y < n; y++) {
    const y0 = row(by + iy + y),
      y1 = row(by + iy + y + 1);
    for (let x = 0; x < n; x++) {
      const x0 = col(bx + ix + x);
      if (!fx && !fy) {
        P[o + y * n + x] = s[y0 + x0];
        continue;
      }
      const x1 = col(bx + ix + x + 1);
      P[o + y * n + x] =
        (s[y0 + x0] * (1 - fx) + s[y0 + x1] * fx) * (1 - fy) + (s[y1 + x0] * (1 - fx) + s[y1 + x1] * fx) * fy;
    }
  }
}
/** 動き補償: 前のコマの、動きベクトルの分だけずれた所をコピーする */
function interMb(r: Pic, bx: number, by: number, mx: number, my: number, P: Float32Array): void {
  copyPlane(r.y, r.w, r.h, bx, by, 16, mx, my, 4, P, 0);
  copyPlane(r.u, r.w >> 1, r.h >> 1, bx >> 1, by >> 1, 8, mx, my, 8, P, 256);
  copyPlane(r.v, r.w >> 1, r.h >> 1, bx >> 1, by >> 1, 8, mx, my, 8, P, 320);
}
/** フレーム内予測: 復号した左と上の隣の画素を延ばすか、その平均で埋める */
function intraMb(r: Pic, bx: number, by: number, dir: number, P: Float32Array): void {
  const plane = (s: Uint8Array, w: number, x: number, y: number, n: number, o: number): void => {
    const left = x > 0,
      top = y > 0;
    if (dir === 0 || (dir === 1 && !left) || (dir === 2 && !top)) {
      let sum = 0,
        k = 0;
      if (left) for (let i = 0; i < n; i++, k++) sum += s[(y + i) * w + x - 1];
      if (top) for (let i = 0; i < n; i++, k++) sum += s[(y - 1) * w + x + i];
      P.fill(k ? Math.round(sum / k) : 128, o, o + n * n);
      return;
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) P[o + j * n + i] = dir === 1 ? s[(y + j) * w + x - 1] : s[(y - 1) * w + x + i];
  };
  plane(r.y, r.w, bx, by, 16, 0);
  plane(r.u, r.w >> 1, bx >> 1, by >> 1, 8, 256);
  plane(r.v, r.w >> 1, bx >> 1, by >> 1, 8, 320);
}

/* ---------- 残差 ---------- */
const f8 = new Float64Array(64),
  F8 = new Float64Array(64),
  g8 = new Float64Array(64);
/** 1 ビットの重さ。H.264 の参照ソフトの λ = 0.85 · 2^((QP − 12) / 3) を、量子化の幅で書き直したもの */
const lambda = (step: number): number => 0.134 * step * step;
/**
 * 残差 S − P を DCT し、幅 step で量子化して c に書く。round は切り上げの境目。
 * 書いても画質があまり良くならない 8×8 は 0 にする。返すのはビット数と、残る歪み（二乗和）
 */
function codeResidual(
  S: Float32Array,
  P: Float32Array,
  step: number,
  round: number,
  c: Int16Array,
): { bits: number; dist: number } {
  let bits = 0,
    dist = 0;
  for (let b = 0; b < NB; b++) {
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const i = AT[b] + y * ROW[b] + x;
        f8[y * 8 + x] = S[i] - P[i];
      }
    fdct(f8, F8);
    let kept = 0,
      dropped = 0;
    for (let k = 0; k < 64; k++) {
      const a = Math.abs(F8[k]),
        q = (a / step + round) | 0;
      c[b * 64 + k] = F8[k] < 0 ? -q : q;
      kept += (a - q * step) ** 2;
      dropped += a * a;
    }
    const n = blockBits(c, b * 64);
    if (n && dropped < kept + lambda(step) * n) {
      c.fill(0, b * 64, b * 64 + 64);
      dist += dropped;
    } else {
      bits += n;
      dist += kept;
    }
  }
  return { bits, dist };
}
/** 予測 P に、係数 c から戻した残差を足して画素を書く。c を省けば予測だけを書く */
function putMb(d: Pic, bx: number, by: number, P: Float32Array, step = 0, c?: Int16Array): void {
  for (let b = 0; b < NB; b++) {
    let any = false;
    if (c)
      for (let k = 0; k < 64; k++) {
        const v = c[b * 64 + k];
        F8[k] = v * step;
        if (v) any = true;
      }
    if (any) idct(F8, g8);
    const luma = b < 4,
      plane = luma ? d.y : b === 4 ? d.u : d.v,
      w = luma ? d.w : d.w >> 1,
      x0 = luma ? bx + (b & 1) * 8 : bx >> 1,
      y0 = luma ? by + (b >> 1) * 8 : by >> 1;
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++)
        plane[(y0 + y) * w + x0 + x] = toByte(P[AT[b] + y * ROW[b] + x] + (any ? g8[y * 8 + x] : 0));
  }
}
function loadMb(s: Pic, bx: number, by: number, S: Float32Array): void {
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) S[j * 16 + i] = s.y[(by + j) * s.w + bx + i];
  const cw = s.w >> 1;
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) {
      const c = ((by >> 1) + j) * cw + (bx >> 1) + i;
      S[256 + j * 8 + i] = s.u[c];
      S[320 + j * 8 + i] = s.v[c];
    }
}

/* ---------- 動きの探索 ---------- */
/** 探す範囲（画素） */
export const RANGE = 40;
/** 明るさの差の絶対値の合計。max に届いたら途中でやめる */
function sad(s: Pic, r: Pic, bx: number, by: number, mx: number, my: number, max: number): number {
  const { w, h } = s,
    inside = bx + mx >= 0 && by + my >= 0 && bx + mx + MB <= w && by + my + MB <= h;
  let sum = 0;
  for (let y = 0; y < MB; y++) {
    const p = (by + y) * w + bx;
    if (inside) {
      const q = (by + my + y) * w + bx + mx;
      for (let x = 0; x < MB; x++) {
        const d = s.y[p + x] - r.y[q + x];
        sum += d < 0 ? -d : d;
      }
    } else {
      const q = Math.max(0, Math.min(h - 1, by + my + y)) * w;
      for (let x = 0; x < MB; x++) sum += Math.abs(s.y[p + x] - r.y[q + Math.max(0, Math.min(w - 1, bx + mx + x))]);
    }
    if (sum >= max) return sum;
  }
  return sum;
}
const Q256 = new Float32Array(256);
/** 1/4 画素の位置での sad */
function sadQuarter(s: Pic, r: Pic, bx: number, by: number, mx: number, my: number): number {
  copyPlane(r.y, r.w, r.h, bx, by, MB, mx, my, 4, Q256, 0);
  let sum = 0;
  for (let y = 0; y < MB; y++)
    for (let x = 0; x < MB; x++) sum += Math.abs(s.y[(by + y) * s.w + bx + x] - Q256[y * MB + x]);
  return sum;
}
const AROUND = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
] as const;
/** sad がこれより小さければ、広い範囲は探さない */
const GOOD = 700;
interface Found {
  x: number;
  y: number;
  /** 差の合計に、ベクトルを書くビット数の重みを足した値 */
  cost: number;
}
/** 前のコマ r から、差とベクトルのビット数がいちばん小さい所を探す。(px, py) は隣から予測したベクトル、tries は最初に試すベクトル（1/4 画素） */
function search(
  s: Pic,
  r: Pic,
  bx: number,
  by: number,
  px: number,
  py: number,
  tries: readonly (readonly [number, number])[],
  lam: number,
): Found {
  const price = (mx: number, my: number): number => lam * (se(mx - px) + se(my - py)),
    best: Found = { x: 0, y: 0, cost: sad(s, r, bx, by, 0, 0, Number.POSITIVE_INFINITY) + price(0, 0) };
  const tryAt = (x: number, y: number): boolean => {
    if (Math.abs(x) > RANGE || Math.abs(y) > RANGE) return false;
    const c = price(x * 4, y * 4);
    if (c >= best.cost) return false;
    const cost = c + sad(s, r, bx, by, x, y, best.cost - c);
    if (cost >= best.cost) return false;
    Object.assign(best, { x, y, cost });
    return true;
  };
  for (const [x, y] of tries) tryAt(Math.round(x / 4), Math.round(y / 4));
  /* 広い範囲を粗く見てから、良い所のまわりを細かく見る */
  const wide = best.cost > GOOD;
  if (wide) for (let y = 4 - RANGE; y <= RANGE; y += 9) for (let x = 4 - RANGE; x <= RANGE; x += 6) tryAt(x, y);
  for (let st = wide ? 8 : 4; st >= 1; st >>= 1)
    for (let it = 0; it < 6; it++) {
      const { x, y } = best;
      let hit = false;
      for (const [dx, dy] of AROUND) hit = tryAt(x + dx * st, y + dy * st) || hit;
      if (!hit) break;
    }
  best.x *= 4;
  best.y *= 4;
  for (const st of [2, 1]) {
    const { x: x0, y: y0 } = best;
    for (const [dx, dy] of AROUND) {
      const x = x0 + dx * st,
        y = y0 + dy * st,
        c = price(x, y);
      if (c >= best.cost) continue;
      const cost = c + sadQuarter(s, r, bx, by, x, y);
      if (cost < best.cost) Object.assign(best, { x, y, cost });
    }
  }
  return best;
}
const median = (a: number, b: number, c: number): number => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
/** 左・上・右上のブロックの動きベクトルの中央値 */
function predictMv(mv: Int16Array, i: number, cols: number): [number, number] {
  const x = i % cols,
    left = x > 0,
    top = i >= cols,
    at = (j: number, ok: boolean, m: number): number => (ok ? mv[j * 2 + m] : 0);
  if (!top) return [at(i - 1, left, 0), at(i - 1, left, 1)];
  const right = x < cols - 1,
    j = right ? i - cols + 1 : i - cols - 1,
    one = (m: number): number => median(at(i - 1, left, m), at(i - cols, true, m), at(j, right || left, m));
  return [one(0), one(1)];
}

/* ---------- 1 コマ ---------- */
const S = new Float32Array(SIZE),
  P = new Float32Array(SIZE),
  Q = new Float32Array(SIZE),
  SK = new Float32Array(SIZE),
  C = new Int16Array(SIZE);
/** 明るさだけの差の絶対値の合計 */
const sadTo = (p: Float32Array): number => {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += Math.abs(S[i] - p[i]);
  return sum;
};
const sseTo = (p: Float32Array): number => {
  let sum = 0;
  for (let i = 0; i < SIZE; i++) sum += (S[i] - p[i]) ** 2;
  return sum;
};

export interface FrameOpts {
  method: Method;
  /** 量子化の幅。大きいほど粗い */
  step: number;
}
/**
 * 1 コマを符号化し、復号した画像を rec に書く。prev は前のコマの復号した画像で、なければ I フレームになる。
 * prevMv は前のコマの動きベクトル（動きの探索で最初に試す）
 */
export function encodeFrame(src: Pic, prev: Pic | null, prevMv: Int16Array | null, o: FrameOpts, rec: Pic): Coded {
  const cols = src.w / MB,
    n = (cols * src.h) / MB,
    { step } = o,
    lam2 = lambda(step),
    lam = Math.sqrt(lam2) * 1.6,
    kind: Kind = prev ? 'P' : 'I',
    c: Coded = {
      kind,
      mode: new Uint8Array(n),
      dir: new Uint8Array(n),
      mv: new Int16Array(n * 2),
      coef: new Int16Array(n * SIZE),
      bMv: new Uint16Array(n),
      bRes: new Uint16Array(n),
      bits: HEAD,
      mvBits: 0,
    };
  for (let i = 0; i < n; i++) {
    const bx = (i % cols) * MB,
      by = Math.floor(i / cols) * MB;
    loadMb(src, bx, by, S);
    let mode = INTRA,
      bMv = 0,
      bRes = 0,
      cost = Number.POSITIVE_INFINITY,
      skipDist = Number.POSITIVE_INFINITY,
      skipMv: readonly [number, number] = [0, 0];
    if (prev) {
      /* 隣から予測したベクトルでコピーするだけで足りるなら、ほかを調べない */
      skipMv = o.method === 'mc' ? predictMv(c.mv, i, cols) : [0, 0];
      interMb(prev, bx, by, skipMv[0], skipMv[1], SK);
      skipDist = sseTo(SK);
      if (skipDist < SIZE * step * step * 0.006) mode = SKIP;
      else {
        let x = 0,
          y = 0;
        if (o.method === 'mc') {
          const tries = [skipMv];
          if (prevMv) tries.push([prevMv[i * 2], prevMv[i * 2 + 1]]);
          ({ x, y, cost } = search(src, prev, bx, by, skipMv[0], skipMv[1], tries, lam));
        } else cost = sad(src, prev, bx, by, 0, 0, Number.POSITIVE_INFINITY);
        interMb(prev, bx, by, x, y, P);
        mode = INTER;
        c.mv.set([x, y], i * 2);
        bMv = 2 + (o.method === 'mc' ? se(x - skipMv[0]) + se(y - skipMv[1]) : 0);
      }
    }
    if (mode !== SKIP) {
      let best = Number.POSITIVE_INFINITY,
        dir = 0;
      for (let d = 0; d < 3; d++) {
        intraMb(rec, bx, by, d, Q);
        const v = sadTo(Q) + (prev ? 14.4 * lam : 0);
        if (v < best) {
          best = v;
          dir = d;
        }
      }
      if (best < cost) {
        mode = INTRA;
        c.dir[i] = dir;
        c.mv.fill(0, i * 2, i * 2 + 2);
        intraMb(rec, bx, by, dir, P);
        bMv = prev ? 5 : 2;
      }
      const res = codeResidual(S, P, step, mode === INTRA ? 0.33 : 0.2, C);
      bRes = 3 + res.bits;
      /* データ量に見合うほど画質が良くならなければ、コピーだけにする */
      if (skipDist + lam2 < res.dist + lam2 * (bMv + bRes)) mode = SKIP;
    }
    if (mode === SKIP) {
      c.mv.set(skipMv, i * 2);
      bMv = 1;
      bRes = 0;
      putMb(rec, bx, by, SK);
    } else {
      c.coef.set(C, i * SIZE);
      putMb(rec, bx, by, P, step, C);
    }
    c.mode[i] = mode;
    c.bMv[i] = bMv;
    c.bRes[i] = bRes;
    c.bits += bMv + bRes;
    c.mvBits += bMv;
  }
  return c;
}

/** マクロブロック i の予測を P に書く。done は復号中の画像で、フレーム内予測が隣の画素を読む */
function predictMb(c: Coded, i: number, prev: Pic | null, done: Pic, bx: number, by: number): void {
  if (c.mode[i] === INTRA || !prev) intraMb(done, bx, by, c.dir[i], P);
  else interMb(prev, bx, by, c.mv[i * 2], c.mv[i * 2 + 1], P);
}
const eachMb = (p: Pic, fn: (i: number, bx: number, by: number) => void): void => {
  const cols = p.w / MB;
  for (let i = 0; i < (cols * p.h) / MB; i++) fn(i, (i % cols) * MB, Math.floor(i / cols) * MB);
};
/** 残差を足す前の、予測だけの画像。rec は同じコマの復号した画像 */
export function predictFrame(c: Coded, prev: Pic | null, rec: Pic, out: Pic): void {
  eachMb(out, (i, bx, by) => {
    predictMb(c, i, prev, rec, bx, by);
    putMb(out, bx, by, P);
  });
}
/** 記録したデータだけから画像を復号する */
export function decodeFrame(c: Coded, prev: Pic | null, step: number, out: Pic): void {
  eachMb(out, (i, bx, by) => {
    predictMb(c, i, prev, out, bx, by);
    putMb(out, bx, by, P, step, c.coef.subarray(i * SIZE, (i + 1) * SIZE));
  });
}
