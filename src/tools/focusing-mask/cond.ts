/** フォーカシングマスクのページの条件: 入力から決める条件の型と、計算と表示の大きさ */

import type { Cam } from './engine';
import type { Mask, MaskKind, Scope } from './mask';
import type { Aberr, Img } from './optics';
import type { SrcKind } from './params';
import type { Raster, Star } from './source';

export const RAD = Math.PI / 180;
export const RAD_AS = RAD / 3600;
export const LAMBDA = 0.55;
/** 光源（星 1 つのほか）: 星の並びか、画像と幅（rad） */
export type Obj = { kind: 'stars'; stars: Star[] } | { kind: 'raster'; img: Raster; W: number };
export interface Cond {
  kind: MaskKind;
  D: number;
  f: number;
  N: number;
  sc: Scope;
  m: Mask;
  ab?: Aberr;
  T: number;
  cam: Cam;
  ex: number;
  /** 星の等級と、画像の白い所の 1 平方秒角あたりの等級 */
  mag: number;
  sb: number;
  cfz: number;
  R: number;
  src: SrcKind;
  /** 光源（星 1 つと、画像を選んでいないときは null）と、その鍵 */
  obj: Obj | null;
  objKey: string;
}
/** FFT の大きさ（ふだんと、×1 の点像の範囲より引いたとき）と、操作中・止めたあとの波長の帯の数 */
export const NFFT = 1024,
  NFFT_WIDE = 2048,
  NB_QUICK = 6,
  NB_FULL = 16;
/** 拡大の範囲 */
export const ZMIN = 0.1,
  ZMAX = 16;
/** カメラの像（格子）: s はカメラの画素いくつを 1 画素にまとめたか、ox・oy は左上の角の光軸からの位置（カメラの画素） */
export interface Frame extends Img {
  s: number;
  ox: number;
  oy: number;
  /** 光源の像を作ったときの点像と光源（星 1 つの像は ''） */
  key: string;
}
/** ×1 で映像の幅に出すカメラの画素の数 */
export const BASE = 224;
/** カメラの 1 画素の角度（rad） */
export const betaOf = (c: Cond): number => (c.cam.pitch * 1e-6) / (c.f * 1e-3);
/** 光源の中心から端までの長さ（カメラの画素、星 1 つは 0） */
export function objHalf(c: Cond): number {
  const o = c.obj,
    b = betaOf(c);
  if (!o) return 0;
  if (o.kind === 'raster') return Math.max(o.W, (o.W * o.img.h) / o.img.w) / 2 / b;
  let m = 0;
  for (const s of o.stars) m = Math.max(m, Math.abs(s.x), Math.abs(s.y));
  return m / b;
}
