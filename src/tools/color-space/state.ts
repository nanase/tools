/** 色空間のページの状態の形と、図の固定の色（client.ts・stage.ts・charts.ts が共有する） */
import type { PickedColor, Pix, SelKey } from './pixels';
import type { Shape, SolidKey, Space } from './solid';

export type View = 'face' | 'net' | 'pix';

/** 動きの途中から動き直したときの、出発の形（途中の形の元をたどる） */
export interface MidSrc {
  A: SolidKey | '__mid';
  B: SolidKey;
  e: number;
  prev: MidSrc | null;
}

export interface St {
  sp: Space;
  shape: Shape;
  view: View;
  shade: boolean;
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
  /** 形が変わる動きの出発と行き先（同じなら止まっている） */
  from: SolidKey | '__mid';
  to: SolidKey;
  t0: number;
  /** 形が変わる動きの長さ [ms]。動きを減らす設定では 0 */
  dur: number;
  spin: boolean;
  tour: boolean;
  tourAt: number;
  cut: boolean;
  cutY: number;
  /** 追加した色（最大 6）と、選んでいる行 */
  cols: PickedColor[];
  sel: number;
  /** 選んだ範囲と、範囲に入る画素のフラグ・数 */
  selK: SelKey | null;
  mask: Uint8Array | null;
  selN: number;
}

/** 読み込んだ画像と、図に描く点 */
export interface Img {
  P: Pix;
  name: string;
  /** 色度図の点と立体の点（画素の番号） */
  xy: number[];
  cloud: number[];
  /** 今の空間の色相と高さ */
  hue: Float64Array;
  hgt: Float64Array;
}

export const VIEW0 = { yaw: -0.32, pitch: 0.42, zoom: 1, panX: 0, panY: 0 } as const;
export const ZMIN = 0.5,
  ZMAX = 6;
/** 載せられる色の数 */
export const MAXCOLS = 6;

/** n 番の色を消したあとの、選んでいる行。前の行が消えれば番号を詰め、同じ色の行を選んだままにする */
export function selAfterRemove(sel: number, n: number, len: number): number {
  return Math.max(0, Math.min(n < sel ? sel - 1 : sel, len - 1));
}

/*
 * 図の色。立体・色度図・分布・画像の背景は、色そのものを見せるのでテーマによらない無彩の暗い色にする（design/pages/color-space.md の「色」）。
 * 文字と線は site.css の --vf-msg-ink（#d6d9dc）を透かして使う
 */
export const FIG = '#1b1b1b';
export const TXT = '#d6d9dc',
  TXT2 = 'rgba(214,217,220,.55)';
