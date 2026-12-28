/**
 * 画面に映る範囲と縮尺。座標は、いて座A*を原点にした銀河座標のずれ [°] で、x は右、y は上が正。
 * 縮尺は画面の幅 V [°] で表し、縮尺の変化はどれも V の対数で考える
 */
import { clamp } from '@lib/num/clamp';

export const DEG = Math.PI / 180;
/** 1 秒角 [°] */
export const SEC = 1 / 3600;
/** 1 マイクロ秒角 [°] */
export const MUAS = 1e-6 / 3600;

export const V_MAX = 360;
/** いちばん近づいたとき。ブラックホールの画像が画面の幅に入る */
export const V_MIN = 130 * MUAS;
/** 恒星の軌道を見る縮尺 */
export const V_ORBIT = 0.62 * SEC;
/** 可視光から近赤外線へ替わる縮尺 */
export const V_IR = 2.1;
/** 恒星が動き始める縮尺 */
export const V_LIVE = 11 * SEC;
/** これより近づくと、映すのは電波の画像だけになる */
export const V_RADIO = 0.012 * SEC;

/**
 * ブラックホールへ進んだときに止まる縮尺。電波の画像は光が直径 120 マイクロ秒角ほどまで広がるので、
 * 高さに 125、幅に 150 マイクロ秒角が入るようにして、光の全体を映す
 */
export const ringStop = (w: number, h: number): number => Math.max(150, (125 * w) / h) * MUAS;

/** 0〜1 をなめらかに進める緩急 */
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** smooth を、縮尺の比で見て均等に進める */
export const smoothLog = (a: number, b: number, v: number): number => smooth(Math.log(a), Math.log(b), Math.log(v));

/** スライダーの位置（0〜1）と縮尺 */
export const toPos = (v: number): number => Math.log(V_MAX / v) / Math.log(V_MAX / V_MIN);
export const fromPos = (p: number): number => V_MAX * Math.exp(-p * Math.log(V_MAX / V_MIN));

export interface View {
  /** 画面の幅 [°] */
  v: number;
  /** 画面の中心の、いて座A*からのずれ [°] */
  cx: number;
  cy: number;
  /** 画面の大きさ [px] */
  w: number;
  h: number;
}

/** 縮尺を範囲に収め、いて座A*を画面の中に残す。360° の端より外は映さない */
export function fitView(s: View): void {
  s.v = clamp(s.v, V_MIN, V_MAX);
  if (!s.w || !s.h) return;
  const high = (s.v * s.h) / s.w,
    mx = Math.min(0.36 * s.v, Math.max(0, (V_MAX - s.v) / 2)),
    my = Math.min(0.36 * high, Math.max(0, (180 - high) / 2));
  s.cx = clamp(s.cx, -mx, mx);
  s.cy = clamp(s.cy, -my, my);
}

/** k 倍に近づく。ドラッグでずらした分は、近づくにつれて中心へ寄せる */
export function zoomBy(s: View, k: number): void {
  const v = s.v;
  s.v = clamp(v / k, V_MIN, V_MAX);
  const r = s.v / v;
  if (r < 1) {
    const p = r ** 1.35;
    s.cx *= p;
    s.cy *= p;
  }
  fitView(s);
}
