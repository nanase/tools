/**
 * 図の倍率。縮尺は 1 mm の画素数の対数で持ち、ドライブ全体から 1 ビットまでを 1 本のスライダでつなぐ。
 * ビットの長さは中央のトラックの値で決め、トラックを移っても縮尺が変わらないようにする
 */
import { clamp } from '@lib/num/clamp';
import { bitLength, SEC_LEN } from './disk-format';

export type Mode = 'drive' | 'parts';
export type Scale = 'drive' | 'track' | 'sector' | 'byte' | 'bit';
export const SCALES: readonly (readonly [Scale, string])[] = [
  ['drive', 'ドライブ'],
  ['track', 'トラック'],
  ['sector', 'セクタ'],
  ['byte', '文字'],
  ['bit', 'ビット'],
];
export interface Size {
  w: number;
  h: number;
}

/** 縦の画角 [rad] */
export const FOV = 0.52;
/** 画面の高さに対する、1 mm 離れた所の広さ */
export const SPREAD = 2 * Math.tan(FOV / 2);
const BIT = bitLength(40, 1);
/** 縦に積む幅（styles の --not-pc とは別に、図の中の文字の置き方を分ける幅） */
const NARROW = 700,
  PHONE = 520;
export const narrow = (w: number): boolean => w < NARROW;
/** 図の幅に対する割合と、その幅に入れるビットの数から縮尺を決める */
const scaleFor = (w: number, share: number, bits: number): number => Math.log((w * share) / (bits * BIT));

/** 0（a 以下）〜1（b 以上） */
export const fade = (v: number, a: number, b: number): number => clamp((v - a) / (b - a), 0, 1);
export const smooth = (x: number): number => {
  const v = clamp(x, 0, 1);
  return v * v * (3 - 2 * v);
};

/** 見る大きさごとの縮尺 */
export function scaleOf(k: Scale, { w, h }: Size, mode: Mode = 'drive'): number {
  switch (k) {
    case 'drive':
      /* 縦長の図では、横に入りきるまで離れる */
      return Math.log(h / (SPREAD * (mode === 'drive' ? 338 : 345) * Math.max(1, (1.42 * h) / w)));
    case 'track':
      return scaleOf('sector', { w, h }) - (narrow(w) ? 0.75 : 1.05);
    case 'sector':
      return scaleFor(w, 0.86, SEC_LEN * 8);
    case 'byte':
      return scaleFor(w, 0.8, (w < PHONE ? 5 : 9) * 8);
    case 'bit':
      return scaleFor(w, 0.86, w < PHONE ? 9 : 15);
  }
}
/** 倍率のスライダの両端 */
export const zoomRange = (s: Size, mode: Mode): readonly [number, number] => {
  const far = scaleOf('drive', s, mode);
  return [far - 0.45, mode === 'parts' ? far + 1.1 : scaleOf('bit', s) + 0.5];
};
/** 0: 好きな向きから見る〜1: ヘッドの真上から見る */
export const topness = (z: number, s: Size): number => fade(z, scaleOf('drive', s) + 0.1, scaleOf('track', s) - 0.35);
/** 拡大の図の濃さ */
export const flatness = (z: number, s: Size): number => fade(z, scaleOf('track', s) - 0.32, scaleOf('track', s) - 0.06);
/** 今の縮尺に近い見る大きさ。どれにも近くなければ undefined */
export function nearest(z: number, s: Size): Scale | undefined {
  const [best] = SCALES.map(([k]) => ({ k, d: Math.abs(scaleOf(k, s) - z) })).sort((a, b) => a.d - b.d);
  return best.d < 0.3 ? best.k : undefined;
}
