/**
 * 潮の満ち引きの図の立体の部品: 写真を貼った球（地球・月）・地球を包む水・太陽・星空。
 * どれも画素ごとに計算する。向きと大きさで決まる分は先に計算して使い回し、毎フレームは写真を引くだけにする。
 * 球の向きと水の輪郭が GAP より動いていないときは、前に塗った絵をそのまま貼る。
 * 座標は地球の中心が原点で、x は右、y は赤道の面の奥向き、z は北極の向き。赤道の面から TILT の高さで見下ろす
 */

/** 見下ろす高さ（赤道の面からの角度）と、その正弦・余弦 */
const TILT = Math.PI / 3;
export const SE = Math.sin(TILT),
  CE = Math.cos(TILT);
/** 塗り直しを省ける動きの大きさ [px]。これより小さい動きは見分けられない */
const GAP = 0.25;

/** 正距円筒の写真（横は 1 周分） */
export interface Tex {
  w: number;
  h: number;
  d: Uint8ClampedArray;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const fract = (v: number): number => v - Math.floor(v);
/** #rrggbb → [赤, 緑, 青] */
export const rgb = (hex: string): [number, number, number] => {
  const v = Number.parseInt(hex.slice(1, 7), 16);
  return [v >> 16, (v >> 8) & 255, v & 255];
};
function canvas(w: number, h: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } | null {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  return g && { c, g };
}

/* ---------- 写真を貼った球 ---------- */
/**
 * 球ごとの塗り: 写真の明るさの倍率・夜の側に残す明るさ・昼と夜の境の幅（太陽の向きの成分で、夜の端と昼の端）。
 * 月の境は地上から見た月（moonFace）と共通で、2 つの図の欠け方がそろう
 */
const BALL = {
  earth: { gain: 1.28, night: 0.24, edge: [-0.16, 0.42] },
  moon: { gain: 1.02, night: 0.13, edge: [-0.03, 0.3] },
} as const;
export type BallKind = keyof typeof BALL;

interface BallGeo {
  c: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  im: ImageData;
  t: Tex;
  /** 写真の画素（1 画素 = 32 bit） */
  src: Uint32Array;
  /** 球の中の画素の番号・写真の行の始まり・経度の列（1/256 画素）・明るさ（赤・緑・青、1/256）・不透明度（上位 8 bit） */
  at: Uint32Array;
  row: Uint32Array;
  col: Uint32Array;
  sh: Uint16Array;
  al: Uint32Array;
  /** 最後に塗った向き */
  rot: number;
}
const balls = new Map<string, BallGeo>();
/** 1 つの球の、回転によらない分 */
function ballGeo(kind: BallKind, t: Tex, N: number, sun: boolean): BallGeo | null {
  const k = `${kind}|${N}|${sun}`,
    hit = balls.get(k);
  if (hit?.t === t) return hit;
  const cv = canvas(N, N);
  if (!cv) return null;
  const { gain, night, edge } = BALL[kind],
    R = N / 2,
    at: number[] = [],
    row: number[] = [],
    col: number[] = [],
    sh: number[] = [],
    al: number[] = [];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = (i + 0.5 - R) / R,
        q = (R - j - 0.5) / R,
        r = Math.hypot(x, q);
      if (r > 1) continue;
      const d = Math.sqrt(1 - r * r),
        y = q * SE - d * CE,
        z = q * CE + d * SE,
        lat = Math.asin(Math.min(1, Math.max(-1, z)));
      at.push(j * N + i);
      row.push(Math.min(t.h - 1, Math.max(0, Math.floor((0.5 - lat / Math.PI) * t.h))) * t.w);
      col.push(Math.floor(fract(Math.atan2(y, x) / (2 * Math.PI)) * t.w * 256));
      /* 太陽は左から、太陽のない図では手前の左上から照らす。昼と夜の境は幅を持たせ、縁は少し暗くする */
      const day = sun ? smooth(edge[0], edge[1], -x) : 0.72 + 0.28 * Math.max(0, -0.45 * x + 0.45 * q + 0.77 * d),
        lum = (sun ? night + (1 - night) * day : day) * (0.7 + 0.3 * Math.sqrt(d)) * gain * 256,
        blue = sun ? (1 - day) ** 3 : 0;
      sh.push(Math.round(lum), Math.round(lum * (1 + 0.05 * blue)), Math.round(lum * (1 + 0.3 * blue)));
      al.push(Math.round(255 * Math.min(1, (1 - r) * R + 0.5)) * 2 ** 24);
    }
  const o: BallGeo = {
    ...cv,
    im: cv.g.createImageData(N, N),
    t,
    src: new Uint32Array(t.d.buffer),
    at: Uint32Array.from(at),
    row: Uint32Array.from(row),
    col: Uint32Array.from(col),
    sh: Uint16Array.from(sh),
    al: Uint32Array.from(al),
    rot: Number.NaN,
  };
  if (balls.size > 6) balls.clear();
  balls.set(k, o);
  return o;
}
/** 球を rot の向きで塗る。毎フレーム通るので、画素を 32 bit の整数のまま読み書きし、赤と青は 1 度に補間する */
function paintBall(b: BallGeo, rot: number): void {
  const { at, row, col, sh, al, src } = b,
    { w } = b.t,
    W = w * 256,
    off = Math.floor(fract(0.5 - rot / (2 * Math.PI)) * W),
    px = new Uint32Array(b.im.data.buffer);
  for (let i = 0, k = 0; i < at.length; i++, k += 3) {
    let u = col[i] + off;
    if (u >= W) u -= W;
    const u0 = u >> 8,
      f = u & 255,
      e = 256 - f,
      p = src[row[i] + u0],
      q = src[row[i] + (u0 + 1 === w ? 0 : u0 + 1)],
      rb = (Math.imul(p & 0xff00ff, e) + Math.imul(q & 0xff00ff, f)) >>> 8,
      mg = (((p >>> 8) & 255) * e + ((q >>> 8) & 255) * f) >> 8,
      r = ((rb & 255) * sh[k]) >> 8,
      g = (mg * sh[k + 1]) >> 8,
      l = (((rb >>> 16) & 255) * sh[k + 2]) >> 8;
    px[at[i]] = al[i] | ((l > 255 ? 255 : l) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r);
  }
  b.g.putImageData(b.im, 0, 0);
  b.rot = rot;
}
/**
 * 写真を貼った球を (cx, cy) に半径 R で描く。rot は写真の経度 0 が向く角 [rad]（北極の上から見て反時計回り）。
 * sun は太陽のある図、d は画素密度
 */
export function drawBall(
  g: CanvasRenderingContext2D,
  kind: BallKind,
  t: Tex,
  o: { cx: number; cy: number; R: number; rot: number; sun: boolean; d: number },
): void {
  const N = Math.round(2 * o.R * o.d);
  if (N < 2) return;
  const b = ballGeo(kind, t, N, o.sun);
  if (!b) return;
  if (!(Math.abs(o.rot - b.rot) * (N / 2) <= GAP)) paintBall(b, o.rot);
  g.drawImage(b.c, o.cx - o.R, o.cy - o.R, 2 * o.R, 2 * o.R);
}

/* ---------- 地上から見た月 ---------- */
/** 月の表側を直径 N 画素で描いた絵。el は太陽からの離角 [°]（0 新月・180 満月）。欠けた側には地球照を残す */
export function moonFace(t: Tex, N: number, el: number): HTMLCanvasElement | null {
  const e = Math.round(((el % 360) + 360) % 360),
    { night, edge } = BALL.moon,
    R = N / 2,
    sx = Math.sin((e * Math.PI) / 180),
    sd = -Math.cos((e * Math.PI) / 180);
  return sprite(`face${e}`, N, N, (g) =>
    shade(g, N, N, (i, j) => {
      const x = (i - R) / R,
        z = (R - j) / R,
        r = Math.hypot(x, z);
      if (r > 1) return [0, 0, 0, 0];
      const d = Math.sqrt(1 - r * r),
        u = Math.floor((0.5 + Math.atan2(x, d) / (2 * Math.PI)) * t.w),
        v = Math.min(t.h - 1, Math.floor((0.5 - Math.asin(z) / Math.PI) * t.h)),
        o = (v * t.w + u) * 4,
        k = night + 1.15 * smooth(edge[0], edge[1], x * sx + d * sd);
      return [
        t.d[o] ** 1.35 * 0.13 * k,
        t.d[o + 1] ** 1.35 * 0.128 * k,
        t.d[o + 2] ** 1.35 * 0.122 * k,
        255 * Math.min(1, (1 - r) * R + 0.5),
      ];
    }),
  );
}

/* ---------- 地球を包む水 ---------- */
/** 輪郭を持つ角度の数 */
export const NA = 360;
interface WaterGeo {
  c: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  im: ImageData;
  M: number;
  /** 塗ることのある画素だけの並び */
  at: Uint32Array;
  /** 画素ごとの角度の番号・半径（地球の半径の倍数）・右向きと上向きの成分 */
  ai: Uint16Array;
  rh: Float32Array;
  ux: Float32Array;
  uy: Float32Array;
  /** 最後に塗った輪郭 */
  sil: Float32Array;
}
type Layer = 'back' | 'front';
const waters = new Map<string, WaterGeo>();
function waterGeo(R: number, layer: Layer, sun: boolean): WaterGeo | null {
  const back = layer === 'back',
    M = Math.ceil((back ? 3.7 : 2.1) * R),
    k = `${layer}|${R}|${sun}`,
    hit = waters.get(k);
  if (hit) return hit;
  const cv = canvas(M, M);
  if (!cv) return null;
  const at: number[] = [],
    ai = new Uint16Array(M * M),
    rh = new Float32Array(M * M),
    ux = new Float32Array(M * M),
    uy = new Float32Array(M * M);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const x = i + 0.5 - M / 2,
        y = M / 2 - j - 0.5,
        r = Math.hypot(x, y),
        o = j * M + i;
      ai[o] = Math.round(((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * NA) % NA;
      rh[o] = r / R;
      if (back ? r > 0.94 * R && r < 1.85 * R : r < 1.03 * R) at.push(o);
      ux[o] = x / (r || 1);
      uy[o] = y / (r || 1);
    }
  const o: WaterGeo = {
    ...cv,
    im: cv.g.createImageData(M, M),
    M,
    at: Uint32Array.from(at),
    ai,
    rh,
    ux,
    uy,
    sil: new Float32Array(NA).fill(Number.NaN),
  };
  if (waters.size > 4) waters.clear();
  waters.set(k, o);
  return o;
}
/** 水の色: 深い所から浅い所（日の当たる側）までの 256 段 */
const DEEP = [10, 44, 92] as const,
  LIT = [66, 158, 214] as const,
  INK = Uint32Array.from({ length: 257 }, (_, i) => {
    const [r, g, b] = DEEP.map((v, k) => Math.round(v + ((LIT[k] - v) * i) / 256));
    return r | (g << 8) | (b << 16);
  });
/** 水の不透明度の表（上位 8 bit）。引くのは水を通る長さ（地球の半径の倍数）で、1/256 きざみに 4 まで */
const alphas = (f: (len: number) => number): Uint32Array =>
  Uint32Array.from({ length: 1025 }, (_, i) => Math.round(255 * f(i / 256)) * 2 ** 24);
const ALPHA = {
  back: alphas((len) => 0.62 + 0.36 * (1 - Math.exp(-2.2 * len))),
  front: alphas((len) => 0.62 * (1 - Math.exp(-0.95 * len))),
};
/** 画素ごとに水を通る長さを出し、長いほど濃く塗る */
function paintWater(w: WaterGeo, layer: Layer, sil: Float32Array, sun: boolean): void {
  const { at, ai, rh, ux, uy } = w,
    back = layer === 'back',
    alpha = ALPHA[layer],
    px = new Uint32Array(w.im.data.buffer);
  for (let i = 0; i < at.length; i++) {
    const o = at[i],
      r = rh[o],
      S = sil[ai[o]];
    if (back && r > S + 0.06) {
      px[o] = 0;
      continue;
    }
    const q = r < S ? r / S : 1,
      half = r < S ? Math.sqrt(S * S - r * r) : 0,
      len = back ? 2 * half : half - (r < 1 ? Math.sqrt(1 - r * r) : 0),
      nx = q * ux[o],
      L = sun ? 0.16 + 0.84 * smooth(-0.55, 0.75, -nx) : 0.66 + 0.18 * (q * uy[o] - nx),
      m = Math.min(1, Math.max(0, L * (back ? 1.05 - 0.36 * len : 0.8)));
    px[o] = INK[(m * 256 + 0.5) | 0] | alpha[(Math.max(0, len) * 256 + 0.5) | 0];
  }
  w.g.putImageData(w.im, 0, 0);
  w.sil.set(sil);
}
/**
 * 水を描く。sil は画面の角度ごとの輪郭の半径（地球の半径の倍数）。
 * back は地球の後ろと外側、front は地球の手前の薄い水。色の変わり方がなだらかなので、画素密度によらず CSS の 1 px ごとに塗って広げる。
 * 縁は輪郭の線で切り抜き、いつも今の海面に合わせる
 */
export function drawWater(
  g: CanvasRenderingContext2D,
  layer: Layer,
  cx: number,
  cy: number,
  R: number,
  sil: Float32Array,
  sun: boolean,
): void {
  const w = waterGeo(R, layer, sun);
  if (!w) return;
  const { M } = w;
  if (!sil.every((v, i) => Math.abs(v - w.sil[i]) * R <= GAP)) paintWater(w, layer, sil, sun);
  g.save();
  g.beginPath();
  if (layer === 'back')
    for (let i = 0; i < NA; i++) {
      const a = (i / NA) * 2 * Math.PI;
      g.lineTo(cx + sil[i] * R * Math.cos(a), cy - sil[i] * R * Math.sin(a));
    }
  else g.arc(cx, cy, R, 0, 7);
  g.closePath();
  g.clip();
  g.drawImage(w.c, cx - M / 2, cy - M / 2, M, M);
  g.restore();
}

/* ---------- 太陽と星空 ---------- */
const hash = (x: number, y: number): number => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** なめらかな乱数（0〜1）を細かさを変えて重ねる */
export function fbm(x: number, y: number, oct = 4): number {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let k = 0; k < oct; k++) {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = smooth(0, 1, x - i),
      v = smooth(0, 1, y - j),
      p = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u,
      q = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
    s += a * (p + (q - p) * v);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 17.3;
    y = y * 2.03 + 9.1;
  }
  return s / n;
}

const sprites = new Map<string, HTMLCanvasElement>();
/** 一度だけ描いて使い回す絵 */
export function sprite(
  key: string,
  w: number,
  h: number,
  make: (g: CanvasRenderingContext2D) => void,
): HTMLCanvasElement | null {
  const k = `${key}|${w}|${h}`,
    hit = sprites.get(k);
  if (hit) return hit;
  const cv = canvas(w, h);
  if (!cv) return null;
  make(cv.g);
  if (sprites.size > 24) sprites.clear();
  sprites.set(k, cv.c);
  return cv.c;
}
/** 画素ごとに色を決めて塗る。f は [赤, 緑, 青, 不透明度] を 0〜255 で返す */
export function shade(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  f: (x: number, y: number) => readonly [number, number, number, number],
): void {
  const im = g.createImageData(w, h);
  for (let j = 0, o = 0; j < h; j++)
    for (let i = 0; i < w; i++, o += 4) {
      const c = f(i + 0.5, j + 0.5);
      im.data[o] = c[0];
      im.data[o + 1] = c[1];
      im.data[o + 2] = c[2];
      im.data[o + 3] = c[3];
    }
  g.putImageData(im, 0, 0);
}

/** 縁へ向かって暗くなり、表面に粒のある太陽の円（半径 r 画素） */
export function sunSprite(r: number): HTMLCanvasElement | null {
  const N = Math.ceil(2 * r);
  return sprite('sun', N, N, (g) =>
    shade(g, N, N, (x, y) => {
      const u = (x - r) / r,
        v = (y - r) / r,
        q = Math.hypot(u, v);
      if (q > 1.02) return [0, 0, 0, 0];
      const mu = Math.sqrt(Math.max(0, 1 - q * q)),
        gr = fbm(u * 22 + 40, v * 22 + 40, 3) - 0.5,
        cl = fbm(u * 5 + 9, v * 5 + 3, 3) - 0.5,
        L = 0.5 + 0.5 * mu ** 0.55 + 0.22 * gr + 0.2 * cl;
      return [252 * Math.min(1, 0.72 + 0.32 * L), 205 * L ** 1.25, 92 * L ** 2.2, 255 * Math.min(1, (1 - q) * r + 0.5)];
    }),
  );
}
