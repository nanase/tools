/**
 * アンチエイリアスの手法。低い解像度の画像を CPU で描き、手法ごとに作る。
 * 画像は RGB の Float32Array（0〜1）。景色は SW × SH の座標で決め、画像の画素から倍率で写す
 */

/** 景色の座標の幅と高さ */
export const SW = 320,
  SH = 180;

export type RGB = [number, number, number];

/** 場面。top は一番手前の物の番号、shade はその色、prev は前のフレームでの位置（景色の座標） */
export interface Scene<S = unknown> {
  key: string;
  init(): void;
  state(t: number, moving: boolean): S;
  top(sx: number, sy: number, st: S): number;
  shade(id: number, sx: number, sy: number, st: S): RGB;
  prev(id: number, sx: number, sy: number, st: S, ps: S): [number, number];
}

/** D3D の標準のサンプル点（1/16 画素単位） */
const PAT: Record<number, readonly (readonly [number, number])[]> = {
  1: [[0, 0]],
  2: [
    [4, 4],
    [-4, -4],
  ],
  4: [
    [-2, -6],
    [6, -2],
    [-6, 2],
    [2, 6],
  ],
  8: [
    [1, -3],
    [-1, 3],
    [5, 1],
    [-3, -5],
    [-5, 5],
    [-7, -1],
    [3, 7],
    [7, -7],
  ],
};
/** n 点のサンプル点の位置（画素の中心からのずれ、画素単位） */
export const pat = (n: number): [number, number][] => (PAT[n] ?? PAT[1]).map(([x, y]) => [x / 16, y / 16]);

/** ハルトン列（底 b の i 番目） */
export function halton(i: number, b: number): number {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
}

/** 画像の画素から景色の座標への倍率 */
export const scale = (W: number, H: number) => ({ kx: SW / W, ky: SH / H });

export interface SSResult {
  img: Float32Array;
  /** 1 画素あたりの色の計算の回数 */
  shades: number;
}

/**
 * なし・SSAA: サンプル点ごとに色を計算して平均する。
 * MSAA: 覆う物はサンプル点ごとに調べ、色は画素の中心で物ごとに 1 回だけ計算する
 */
export function renderSS<S>(
  sc: Scene<S>,
  W: number,
  H: number,
  st: S,
  n: number,
  msaa = false,
  jit?: readonly [number, number],
): SSResult {
  const { kx, ky } = scale(W, H),
    out = new Float32Array(W * H * 3),
    P = pat(n),
    ids = new Int32Array(n),
    cache = new Map<number, RGB>();
  let shades = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let r = 0,
        g = 0,
        b = 0;
      const cx = x + 0.5 + (jit ? jit[0] : 0),
        cy = y + 0.5 + (jit ? jit[1] : 0);
      if (!msaa) {
        for (const [ox, oy] of P) {
          const sx = (cx + ox) * kx,
            sy = (cy + oy) * ky,
            c = sc.shade(sc.top(sx, sy, st), sx, sy, st);
          r += Math.min(1, c[0]);
          g += Math.min(1, c[1]);
          b += Math.min(1, c[2]);
        }
        shades += P.length;
      } else {
        for (let s = 0; s < P.length; s++) ids[s] = sc.top((cx + P[s][0]) * kx, (cy + P[s][1]) * ky, st);
        const sx = cx * kx,
          sy = cy * ky;
        cache.clear();
        for (let s = 0; s < P.length; s++) {
          let c = cache.get(ids[s]);
          if (!c) {
            c = sc.shade(ids[s], sx, sy, st);
            cache.set(ids[s], c);
            shades++;
          }
          r += Math.min(1, c[0]);
          g += Math.min(1, c[1]);
          b += Math.min(1, c[2]);
        }
      }
      const o = (y * W + x) * 3;
      out[o] = r / P.length;
      out[o + 1] = g / P.length;
      out[o + 2] = b / P.length;
    }
  return { img: out, shades: shades / (W * H) };
}

/** 明るさ（Rec. 601 の重み） */
export function luma(im: Float32Array, W: number, H: number): Float32Array {
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = 0.299 * im[i * 3] + 0.587 * im[i * 3 + 1] + 0.114 * im[i * 3 + 2];
  return L;
}
const cl = (v: number, n: number) => (v < 0 ? 0 : v >= n ? n - 1 : v);
const at = (L: Float32Array, W: number, H: number, x: number, y: number) => L[cl(y, H) * W + cl(x, W)];

/** 画像を (x, y)（画素の座標、画素の中心は +0.5）でバイリニアに読む */
function bil(im: Float32Array, W: number, H: number, x: number, y: number, o: number[]): number[] {
  x -= 0.5;
  y -= 0.5;
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    fx = x - x0,
    fy = y - y0,
    a = (cl(y0, H) * W + cl(x0, W)) * 3,
    b = (cl(y0, H) * W + cl(x0 + 1, W)) * 3,
    c = (cl(y0 + 1, H) * W + cl(x0, W)) * 3,
    d = (cl(y0 + 1, H) * W + cl(x0 + 1, W)) * 3;
  for (let k = 0; k < 3; k++)
    o[k] = (im[a + k] * (1 - fx) + im[b + k] * fx) * (1 - fy) + (im[c + k] * (1 - fx) + im[d + k] * fx) * fy;
  return o;
}

/** FXAA の縁をたどる歩幅（3.11 の Quality 39 と同じ並び） */
const FX_STEPS = [1, 1, 1, 1, 1.5, 2, 2, 2, 2, 4, 8];

export interface FxaaResult {
  img: Float32Array;
  /** ぼかした量（0〜1） */
  edge: Float32Array;
}

/** FXAA（3.11 の Quality を簡略にしたもの）。明るさの差で縁を探し、縁の端までたどって、縁に沿ってずらして読む */
export function fxaa(src: Float32Array, W: number, H: number): FxaaResult {
  const L = luma(src, W, H),
    out = src.slice(),
    edge = new Float32Array(W * H),
    tmp = [0, 0, 0];
  const lum = (xx: number, yy: number) => {
    bil(src, W, H, xx, yy, tmp);
    return 0.299 * tmp[0] + 0.587 * tmp[1] + 0.114 * tmp[2];
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const m = at(L, W, H, x, y),
        n = at(L, W, H, x, y - 1),
        s = at(L, W, H, x, y + 1),
        w = at(L, W, H, x - 1, y),
        e = at(L, W, H, x + 1, y);
      const mx = Math.max(m, n, s, w, e),
        mn = Math.min(m, n, s, w, e),
        range = mx - mn;
      if (range < Math.max(0.0312, mx * 0.125)) continue;
      const nw = at(L, W, H, x - 1, y - 1),
        ne = at(L, W, H, x + 1, y - 1),
        sw = at(L, W, H, x - 1, y + 1),
        se = at(L, W, H, x + 1, y + 1);
      const horz = Math.abs(n + s - 2 * m) * 2 + Math.abs(nw + sw - 2 * w) + Math.abs(ne + se - 2 * e),
        vert = Math.abs(w + e - 2 * m) * 2 + Math.abs(nw + ne - 2 * n) + Math.abs(sw + se - 2 * s),
        isH = horz >= vert;
      const l1 = isH ? n : w,
        l2 = isH ? s : e,
        g1 = Math.abs(l1 - m),
        g2 = Math.abs(l2 - m);
      let step = 1,
        la = l2;
      if (g1 >= g2) {
        step = -1;
        la = l1;
      }
      const grad = Math.max(g1, g2) * 0.25,
        avg = (m + la) / 2;
      const px = x + 0.5 + (isH ? 0 : step * 0.5),
        py = y + 0.5 + (isH ? step * 0.5 : 0),
        dx = isH ? 1 : 0,
        dy = isH ? 0 : 1;
      let d1 = 1,
        d2 = 1,
        e1 = lum(px - dx, py - dy) - avg,
        e2 = lum(px + dx, py + dy) - avg,
        done1 = Math.abs(e1) >= grad,
        done2 = Math.abs(e2) >= grad;
      for (let i = 1; i < FX_STEPS.length && !(done1 && done2); i++) {
        if (!done1) {
          d1 += FX_STEPS[i];
          e1 = lum(px - dx * d1, py - dy * d1) - avg;
          done1 = Math.abs(e1) >= grad;
        }
        if (!done2) {
          d2 += FX_STEPS[i];
          e2 = lum(px + dx * d2, py + dy * d2) - avg;
          done2 = Math.abs(e2) >= grad;
        }
      }
      const near = Math.min(d1, d2),
        len = d1 + d2,
        good = (d1 < d2 ? e1 : e2) < 0 !== m - avg < 0;
      let off = good ? 0.5 - near / len : 0;
      /* 1 画素だけの点（細い線の途切れなど）は周りとの差でぼかす */
      const a = ((n + s + w + e) * 2 + nw + ne + sw + se) / 12,
        sub = Math.min(1, Math.abs(a - m) / range),
        sb = (-2 * sub + 3) * sub * sub;
      off = Math.max(off, sb * sb * 0.75);
      edge[y * W + x] = Math.min(1, off * 2);
      bil(src, W, H, x + 0.5 + (isH ? 0 : off * step), y + 0.5 + (isH ? off * step : 0), tmp);
      const o = (y * W + x) * 3;
      out[o] = tmp[0];
      out[o + 1] = tmp[1];
      out[o + 2] = tmp[2];
    }
  return { img: out, edge };
}

export interface SmaaResult {
  img: Float32Array;
  /** 上の画素との境の縁・左の画素との境の縁 */
  eh: Uint8Array;
  ev: Uint8Array;
  /** 混ぜる量（0〜1） */
  wgt: Float32Array;
}

/** SMAA の縁を判定する明るさの差 */
const SM_TH = 0.1;

/**
 * SMAA の形の判定（MLAA と同じ L 字・Z 字の形だけ。斜めの形と時間方向は省いた）。
 * 縁の線をたどって両端の曲がり方から形を決め、台形の面積で隣の画素と混ぜる量を出す
 */
export function smaa(src: Float32Array, W: number, H: number): SmaaResult {
  const L = luma(src, W, H),
    eh = new Uint8Array(W * H),
    ev = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const m = L[y * W + x];
      if (y > 0 && Math.abs(m - L[(y - 1) * W + x]) > SM_TH) eh[y * W + x] = 1;
      if (x > 0 && Math.abs(m - L[y * W + x - 1]) > SM_TH) ev[y * W + x] = 1;
    }
  const wU = new Float32Array(W * H),
    wD = new Float32Array(W * H),
    wL = new Float32Array(W * H),
    wR = new Float32Array(W * H);
  /** 長さ n の縁の両端の曲がり a・b（−1 は手前の側へ、+1 は奥の側へ）から、画素ごとの面積を put に渡す */
  function area(i0: number, i1: number, a: number, b: number, put: (i: number, v: number) => void): void {
    const n = i1 - i0 + 1;
    const seg = (h0: number, h1: number, from: number, to: number) => {
      for (let i = Math.floor(from); i < Math.ceil(to); i++) {
        const l = Math.max(from, i),
          r = Math.min(to, i + 1);
        if (r <= l) continue;
        const hl = h0 + ((h1 - h0) * (l - from)) / (to - from),
          hr = h0 + ((h1 - h0) * (r - from)) / (to - from);
        put(i0 + i, ((hl + hr) / 2) * (r - l));
      }
    };
    if (a && b && a === -b) seg(a * 0.5, b * 0.5, 0, n);
    else if (a && b) {
      seg(a * 0.5, 0, 0, n / 2);
      seg(0, b * 0.5, n / 2, n);
    } else if (a) seg(a * 0.5, 0, 0, n);
    else if (b) seg(0, b * 0.5, 0, n);
  }
  for (let y = 1; y < H; y++) {
    let x = 0;
    while (x < W) {
      if (!eh[y * W + x]) {
        x++;
        continue;
      }
      let x1 = x;
      while (x1 + 1 < W && eh[y * W + x1 + 1]) x1++;
      const end = (xx: number) => (xx < 0 || xx >= W ? 0 : (ev[(y - 1) * W + xx] ? -1 : 0) + (ev[y * W + xx] ? 1 : 0));
      area(x, x1, end(x), end(x1 + 1), (i, v) => {
        if (v < 0) wD[(y - 1) * W + i] = Math.max(wD[(y - 1) * W + i], -v);
        else if (v > 0) wU[y * W + i] = Math.max(wU[y * W + i], v);
      });
      x = x1 + 1;
    }
  }
  for (let x = 1; x < W; x++) {
    let y = 0;
    while (y < H) {
      if (!ev[y * W + x]) {
        y++;
        continue;
      }
      let y1 = y;
      while (y1 + 1 < H && ev[(y1 + 1) * W + x]) y1++;
      const end = (yy: number) => (yy < 0 || yy >= H ? 0 : (eh[yy * W + x - 1] ? -1 : 0) + (eh[yy * W + x] ? 1 : 0));
      area(y, y1, end(y), end(y1 + 1), (i, v) => {
        if (v < 0) wR[i * W + x - 1] = Math.max(wR[i * W + x - 1], -v);
        else if (v > 0) wL[i * W + x] = Math.max(wL[i * W + x], v);
      });
      y = y1 + 1;
    }
  }
  const out = src.slice(),
    wgt = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x,
        o = i * 3,
        ws: [number, number, number][] = [
          [wU[i], x, y - 1],
          [wD[i], x, y + 1],
          [wL[i], x - 1, y],
          [wR[i], x + 1, y],
        ];
      let tot = 0;
      for (const [w] of ws) tot += w;
      if (!tot) continue;
      wgt[i] = Math.min(1, tot * 2);
      const k = Math.min(1, tot);
      for (let c = 0; c < 3; c++) {
        let v = src[o + c] * (1 - k);
        for (const [w, xx, yy] of ws) if (w) v += (src[(cl(yy, H) * W + cl(xx, W)) * 3 + c] * w * k) / tot;
        out[o + c] = v;
      }
    }
  return { img: out, eh, ev, wgt };
}

export interface TaaResult {
  img: Float32Array;
  /** 今のフレームだけの 1 枚 */
  raw: Float32Array;
  /** 最近のサンプル点のずれ（古い順） */
  jits: [number, number][];
}

/** TAA で前のフレームを残す割合 */
const TAA_KEEP = 0.9;
/** TAA のサンプル点のずれを繰り返す数 */
const TAA_SEQ = 16;

/** TAA: 毎フレームサンプル点を少しずらし、前のフレームを動いた分だけずらして、周りの色の範囲に収めてから混ぜる */
export function taaMaker(): <S>(sc: Scene<S>, W: number, H: number, st: S) => TaaResult {
  let hist: Float32Array | null = null,
    W0 = 0,
    H0 = 0,
    frame = 0,
    prevSt: unknown = null,
    sc0: unknown = null;
  const jits: [number, number][] = [],
    tmp = [0, 0, 0];
  return <S>(sc: Scene<S>, W: number, H: number, st: S): TaaResult => {
    if (!hist || W !== W0 || H !== H0 || sc !== sc0) {
      hist = null;
      W0 = W;
      H0 = H;
      frame = 0;
      jits.length = 0;
      sc0 = sc;
    }
    frame++;
    const jit: [number, number] = [halton((frame % TAA_SEQ) + 1, 2) - 0.5, halton((frame % TAA_SEQ) + 1, 3) - 0.5];
    jits.push(jit);
    if (jits.length > 8) jits.shift();
    const cur = renderSS(sc, W, H, st, 1, false, jit).img;
    if (!hist) {
      hist = cur.slice();
      prevSt = st;
      return { img: hist, raw: cur, jits };
    }
    const { kx, ky } = scale(W, H),
      out = new Float32Array(W * H * 3),
      ps = prevSt as S;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const sx = (x + 0.5) * kx,
          sy = (y + 0.5) * ky,
          q = sc.prev(sc.top(sx, sy, st), sx, sy, st, ps);
        bil(hist, W, H, q[0] / kx, q[1] / ky, tmp);
        const o = (y * W + x) * 3;
        for (let c = 0; c < 3; c++) {
          let mn = 9,
            mx = -9;
          for (let j = -1; j <= 1; j++)
            for (let i = -1; i <= 1; i++) {
              const v = cur[(cl(y + j, H) * W + cl(x + i, W)) * 3 + c];
              if (v < mn) mn = v;
              if (v > mx) mx = v;
            }
          out[o + c] = Math.min(mx, Math.max(mn, tmp[c])) * TAA_KEEP + cur[o + c] * (1 - TAA_KEEP);
        }
      }
    hist = out;
    prevSt = st;
    return { img: out, raw: cur, jits };
  };
}

/** 画像を ImageData の画素へ書く */
export function toRGBA(im: Float32Array, px: Uint8ClampedArray): void {
  for (let i = 0, n = px.length / 4; i < n; i++) {
    px[i * 4] = im[i * 3] * 255;
    px[i * 4 + 1] = im[i * 3 + 1] * 255;
    px[i * 4 + 2] = im[i * 3 + 2] * 255;
    px[i * 4 + 3] = 255;
  }
}
