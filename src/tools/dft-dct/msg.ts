/** 画面（client.ts・engine.ts）と計算（core.ts）のやり取り */

type Pixels = Uint8ClampedArray<ArrayBuffer>;
/** 0 が DFT、1 が DCT */
export type Side = 0 | 1;
/** 変換結果の使い方。輪の内側・輪の外側・なぞった範囲・選んだ点の縞 */
export type Hand = 'in' | 'out' | 'pen' | 'spot';
/** 写真に使う波の選び方。選んだ点の縞を見る間は、選んだ層をそのまま使う */
export type Mode = 'layers' | Exclude<Hand, 'spot'>;

/** 層の境目。写真の幅の中で波が何回繰り返すか */
export const EDGE = [8, 20, 48, 110, 220] as const;
export const LAYERS = EDGE.length + 1;
/** 層の見本の一辺 */
export const TILE = 170;

/** 写真を渡す。no は写真ごとに進める番号で、前の写真への応答を見分ける */
export interface Load {
  t: 'load';
  no: number;
  n: number;
  rgba: Pixels;
  /** 先に用意する変換 */
  first: Side;
}
/** 選んだ波だけで画像を作る。w は層ごとの重み、draft はなぞっている間の粗い画像でよいことを示すフラグ */
export interface Want {
  t: 'want';
  no: number;
  kind: Side;
  mode: Mode;
  ring: number;
  w: number[];
  draft: boolean;
}
/** なぞった点。写真の幅の中の繰り返しの回数（横・縦）で表す。kind はなぞった画像 */
export interface Dabs {
  t: 'dabs';
  kind: Side;
  at: [x: number, y: number][];
  r: number;
}
/** なぞった範囲を消す */
export interface Wipe {
  t: 'wipe';
}
export type Ask = Load | Want | Dabs | Wipe;

/** 選んだ波を重ねた絵 */
export interface Made {
  t: 'made';
  no: number;
  kind: Side;
  n: number;
  px: Pixels;
  /** 明暗を強めた倍率 */
  gain: number;
  /** 元の写真との差（%）。灰色を中心に置いた絵では null */
  miss: number | null;
  /** 全画素が元の写真と同じ */
  same: boolean;
  /** 上下の端・左右の端の段差の強さ（0〜1） */
  gapX: Float32Array;
  gapY: Float32Array;
}
/** 変換結果。使わない波（灰色）・使う波（色）・使う波のうち端の段差から出た分を赤くしたもの（DFT だけ） */
export interface Chart {
  t: 'chart';
  no: number;
  kind: Side;
  n: number;
  dim: Pixels;
  lit: Pixels;
  red: Pixels | null;
  /** 反対側の端と段差なくつながる写真 */
  joined: boolean;
}
/** 層の見本 */
export interface Tile {
  t: 'tile';
  no: number;
  kind: Side;
  l: number;
  px: Pixels;
}
/** 計算の途中で例外が出た */
export interface Fail {
  t: 'fail';
  text: string;
}
export type Reply = Made | Chart | Tile | Fail;
