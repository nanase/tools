/**
 * 画像の画素の集計（DOM に依存しない）: 画素ごとの色の値、立体と色度図に載せる点の間引き、色を載せる初めの 4 色、
 * 範囲の選択、色相と明るさの分布
 */
import { mulberry32 } from '@lib/num/rng';
import { lin, linrgb2oklab, M_RX, polar, type Vec3 } from './color';
import { heightOf, hueIn, type Space } from './solid';

/** 読み込んだ画像を縮める画素の数の上限と、長い辺の上限 */
export const MAXPX = 64000,
  MAXSIDE = 400;
/** 立体の点と色度図の点の数 */
export const CLOUD = 6000,
  XYPTS = 16000;
/** OKLCH の C がこれ未満の画素は色相がぶれやすいので、低クロマとして色相の分布から外す */
export const GRAYC = 0.02;
/** 近い色の範囲（OKLab の色差） */
export const NEAR = 0.05;

/** 縮めた大きさ（MAXPX と MAXSIDE に収める。拡大はしない） */
export function fitSize(w0: number, h0: number): [number, number] {
  const s = Math.min(1, Math.sqrt(MAXPX / (w0 * h0)), MAXSIDE / Math.max(w0, h0));
  return [Math.max(1, Math.floor(w0 * s)), Math.max(1, Math.floor(h0 * s))];
}

/**
 * 画素ごとの値。どれも倍精度で持つ。8 ビットの値 k を k / 255 にして、手入力の 16 進（hex2rgb）と同じ計算の道を通すため
 * （単精度にすると、同じ色でも色相の丸めや分布の組が入力の仕方で分かれる）
 */
export interface Pix {
  w: number;
  h: number;
  n: number;
  /** 見える画素（アルファが半分以上）の数 */
  cnt: number;
  vis: Uint8Array;
  /** sRGB（0〜1、3 つずつ） */
  rgb: Float64Array;
  okL: Float64Array;
  okA: Float64Array;
  okB: Float64Array;
  okC: Float64Array;
  /** CIE 1931 の x, y。黒は NaN */
  X: Float64Array;
  Y: Float64Array;
}

/** RGBA 8 ビットの画素から、画素ごとの値を作る。アルファが半分未満の画素は画像に無いものとして数えない */
export function analyze(rgba: ArrayLike<number>, w: number, h: number): Pix {
  const n = w * h;
  const P: Pix = {
    w,
    h,
    n,
    cnt: 0,
    vis: new Uint8Array(n),
    rgb: new Float64Array(n * 3),
    okL: new Float64Array(n),
    okA: new Float64Array(n),
    okB: new Float64Array(n),
    okC: new Float64Array(n),
    X: new Float64Array(n),
    Y: new Float64Array(n),
  };
  for (let i = 0; i < n; i++) {
    if (rgba[i * 4 + 3] >= 128) {
      P.vis[i] = 1;
      P.cnt++;
    }
    const r = rgba[i * 4] / 255,
      g = rgba[i * 4 + 1] / 255,
      b = rgba[i * 4 + 2] / 255;
    P.rgb[i * 3] = r;
    P.rgb[i * 3 + 1] = g;
    P.rgb[i * 3 + 2] = b;
    const R = lin(r),
      G = lin(g),
      B = lin(b),
      ok = linrgb2oklab(R, G, B);
    P.okL[i] = ok[0];
    P.okA[i] = ok[1];
    P.okB[i] = ok[2];
    P.okC[i] = Math.hypot(ok[1], ok[2]);
    const X = M_RX[0] * R + M_RX[1] * G + M_RX[2] * B,
      Y = M_RX[3] * R + M_RX[4] * G + M_RX[5] * B,
      Z = M_RX[6] * R + M_RX[7] * G + M_RX[8] * B,
      s = X + Y + Z;
    P.X[i] = s > 1e-9 ? X / s : Number.NaN;
    P.Y[i] = s > 1e-9 ? Y / s : Number.NaN;
  }
  return P;
}

/**
 * 立体と色度図に載せる画素の番号。見える画素を種つきの乱数で並べ替え、同じ並びの先頭から取る（立体の点は色度図の点に含まれる）。
 * 規則的な間隔で取ると、縞や網点の画像で色が丸ごと欠けるため
 */
export function samplePoints(P: Pix): { xy: number[]; cloud: number[] } {
  const all: number[] = [];
  for (let i = 0; i < P.n; i++) if (P.vis[i]) all.push(i);
  const rnd = mulberry32(((P.n * 2654435761) ^ (P.w * 40503)) >>> 0);
  const take = Math.min(XYPTS, all.length);
  for (let k = 0; k < take; k++) {
    const j = k + Math.floor(rnd() * (all.length - k)),
      t = all[k];
    all[k] = all[j];
    all[j] = t;
  }
  const xy = all.slice(0, take);
  return { xy, cloud: xy.slice(0, CLOUD) };
}

/** 立体と図に追加する色。px は画像から取った画素の位置（画像を替えると外す） */
export interface PickedColor {
  rgb: Vec3;
  px: [number, number] | null;
}

/** 初めに載せる色: OKLCH の色相を 60° ごとに分け、彩度の 2 乗の和が大きい 4 つの組から、彩度が上から 1 割の画素を選ぶ */
export function autoPick(P: Pix): PickedColor[] {
  const bins: number[][] = Array.from({ length: 6 }, () => []);
  for (let i = 0; i < P.n; i += 3)
    if (P.vis[i] && P.okC[i] > 0.04) {
      let h = (Math.atan2(P.okB[i], P.okA[i]) * 180) / Math.PI;
      if (h < 0) h += 360;
      bins[Math.floor(h / 60) % 6].push(i);
    }
  const wt = (b: number[]): number => b.reduce((s, i) => s + P.okC[i] ** 2, 0);
  return bins
    .filter((b) => b.length > 20)
    .sort((a, b) => wt(b) - wt(a))
    .slice(0, 4)
    .map((b) => {
      b.sort((p, q) => P.okC[p] - P.okC[q]);
      const i = b[Math.floor(b.length * 0.9)];
      return { rgb: [P.rgb[i * 3], P.rgb[i * 3 + 1], P.rgb[i * 3 + 2]], px: [i % P.w, Math.floor(i / P.w)] };
    });
}

/** 今の空間の色相 ° と高さ（0〜1）を画素ごとに求める */
export function axesOf(P: Pix, sp: Space): { hue: Float64Array; hgt: Float64Array } {
  const hue = new Float64Array(P.n),
    hgt = new Float64Array(P.n);
  for (let i = 0; i < P.n; i++) {
    const r = P.rgb[i * 3],
      g = P.rgb[i * 3 + 1],
      b = P.rgb[i * 3 + 2];
    if (sp === 'ok') {
      hgt[i] = P.okL[i];
      hue[i] = polar(P.okA[i], P.okB[i])[1];
    } else {
      hgt[i] = heightOf(sp, r, g, b);
      hue[i] = hueIn(sp, r, g, b);
    }
  }
  return { hue, hgt };
}

/** 分布のバーの数 */
export const BINS = { hue: 72, lt: 50 } as const;
/** 分布の横軸の端（色相は °、高さは 0〜1） */
export const AXMAX = { hue: 360, lt: 1 } as const;

/**
 * 値 v（0〜AXMAX）が入るバーの番号。バーの境界ちょうどの値（30° など）は、計算の丸めで境界の少し手前に出ても上のバーに入れる。
 * 8 ビットの色から出る値どうしの差は 1e-9 よりずっと大きいので、本当に手前の値を取り違えることはない
 */
export function binOf(kind: 'hue' | 'lt', v: number): number {
  const nb = BINS[kind];
  return Math.min(nb - 1, Math.max(0, Math.floor((v / AXMAX[kind]) * nb + 1e-9)));
}
/** 分布の上でドラッグした範囲を、範囲にかかるバーの境界まで広げる（選択の表示と判定をそろえる） */
export function snapRange(kind: 'hue' | 'lt', a: number, b: number): [number, number] {
  const nb = BINS[kind],
    w = AXMAX[kind] / nb,
    lo = Math.min(a, b),
    hi = Math.max(a, b),
    ka = binOf(kind, lo),
    kb = Math.max(ka + 1, Math.min(nb, Math.ceil((hi / AXMAX[kind]) * nb - 1e-9)));
  return [ka * w, kb * w];
}
/** 色度図の上でドラッグした範囲を、表示と同じ小数 3 桁に丸める（表示した値で判定する） */
export const snapXY = (v: number): number => Math.round(v * 1000) / 1000;

/** 選んだ範囲。hue と lt の a・b はバーの境界（snapRange）、xy は小数 3 桁（snapXY） */
export type SelKey =
  | { k: 'xy'; x0: number; x1: number; y0: number; y1: number }
  | { k: 'hue'; sp: Space; a: number; b: number }
  | { k: 'lt'; sp: Space; a: number; b: number }
  | { k: 'near'; n: number; L: number; A: number; B: number }
  | { k: 'pic'; x0: number; x1: number; y0: number; y1: number };

/** 範囲に入る画素のフラグ（1 か 0）と数。hue と hgt は、選んだときの空間の axesOf */
export function selectMask(
  P: Pix,
  k: SelKey,
  hue: Float64Array,
  hgt: Float64Array,
): { mask: Uint8Array; count: number } {
  const mask = new Uint8Array(P.n);
  let count = 0;
  const lo = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
  /* 分布の選択はバーの番号で判定する（分布のバーと同じ数え方） */
  const kr = (kind: 'hue' | 'lt', a: number, b: number): [number, number] => {
    const [x, y] = lo(a, b),
      nb = BINS[kind];
    return [Math.round((x / AXMAX[kind]) * nb), Math.round((y / AXMAX[kind]) * nb)];
  };
  const kh = k.k === 'hue' ? kr('hue', k.a, k.b) : [0, 0],
    kl = k.k === 'lt' ? kr('lt', k.a, k.b) : [0, 0];
  for (let i = 0; i < P.n; i++) {
    if (!P.vis[i]) continue;
    let on = false;
    if (k.k === 'xy') {
      const [x0, x1] = lo(k.x0, k.x1),
        [y0, y1] = lo(k.y0, k.y1);
      on = P.X[i] >= x0 && P.X[i] <= x1 && P.Y[i] >= y0 && P.Y[i] <= y1;
    } else if (k.k === 'hue') {
      const n = binOf('hue', hue[i]);
      on = P.okC[i] >= GRAYC && n >= kh[0] && n < kh[1];
    } else if (k.k === 'lt') {
      const n = binOf('lt', hgt[i]);
      on = n >= kl[0] && n < kl[1];
    } else if (k.k === 'near') on = Math.hypot(P.okL[i] - k.L, P.okA[i] - k.A, P.okB[i] - k.B) < NEAR;
    else {
      const x = i % P.w,
        y = (i / P.w) | 0,
        [x0, x1] = lo(k.x0, k.x1),
        [y0, y1] = lo(k.y0, k.y1);
      on = x >= x0 && x <= x1 && y >= y0 && y <= y1;
    }
    if (on) {
      mask[i] = 1;
      count++;
    }
  }
  return { mask, count };
}

/** 色相か高さの分布。all は全画素、sel は選んだ画素、gray は低クロマで色相の分布から外した画素の数 */
export function histogram(
  P: Pix,
  kind: 'hue' | 'lt',
  hue: Float64Array,
  hgt: Float64Array,
  mask: Uint8Array | null,
): { all: Float32Array; sel: Float32Array; gray: number } {
  const nb = BINS[kind],
    all = new Float32Array(nb),
    sel = new Float32Array(nb);
  let gray = 0;
  for (let i = 0; i < P.n; i++) {
    if (!P.vis[i]) continue;
    if (kind === 'hue' && P.okC[i] < GRAYC) {
      gray++;
      continue;
    }
    const k = binOf(kind, kind === 'hue' ? hue[i] : hgt[i]);
    all[k]++;
    if (mask?.[i]) sel[k]++;
  }
  return { all, sel, gray };
}
