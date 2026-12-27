/** 橋 1 つの形・動き・視点の決まり。場所などの情報は catalog.ts にある */
import type { Look } from './gfx';
import type { M4, V3 } from './math';
import type { Mesh } from './mesh';
import type { Ship } from './ships';
import type { Phase, Sim, Spec } from './sim';

export interface View {
  eye: V3;
  at: V3;
  fov: number;
}
/** 空からの視点。a は橋から見たカメラの方角 [度]、e は見下ろす角度 [度]、x・y・z は画面に入れる範囲。p は縦長の画面での差し替え */
export interface Sky {
  a: number;
  e: number;
  /** 道に沿って入れる範囲 */
  x: readonly [number, number];
  /** 船が来る側と、抜ける側へ入れる長さ */
  y: readonly [number, number];
  z: number;
  p?: Partial<Omit<Sky, 'p'>>;
}

/** 駆動部の色の種類。DRIVE は力を出して伝える部品、HOLD はおもりと軸、FRAME は中の骨組み */
export const DRIVE = 0,
  HOLD = 1,
  FRAME = 2;
/** 線で描く綱。run があれば、進んだ長さのぶん模様が流れる */
export interface Rope {
  p: V3[];
  tone: number;
  run?: number;
}
/** 「しくみ」で線にして見せる部品。資料で確かめた物だけを入れる */
export interface Works {
  parts: Record<string, { mesh: Mesh; tone: number }>;
  pose(o: number): Record<string, M4[]>;
  ropes?(o: number): Rope[];
  /** 代わりに消す部品 */
  hide?: string[];
  /** 線を描かない部品 */
  mute?: string[];
  /** 水の下に入った線を薄くする割合 */
  sea?: number;
}
export interface Built {
  still: Mesh;
  parts: Record<string, Mesh>;
  /** 開き具合 o と、場面の進み s から部品の位置を決める */
  pose(o: number, s: Sim): Record<string, M4[]>;
  works(): Works;
}
/** 「しくみ」のラベル。x・y は指す点からラベルの中心までの向き [px]。c は線の色（d は力を出す部品、h はおもりと軸） */
export interface Mark {
  t: string;
  c: 'd' | 'h';
  at(o: number): V3;
  x: number;
  y: number;
  /** 幅の狭い画面での向き */
  sx?: number;
  sy?: number;
}
export interface Bridge {
  spec: Spec;
  look?: Partial<Look>;
  shade: { at: V3; r: number };
  views: Record<'shore' | 'ship' | 'deck', View>;
  sky: Sky;
  /** 「しくみ」で駆動部へ寄せる視点。縦長の画面では tall を使う */
  mech: View & { tall?: View };
  marks: readonly Mark[];
  /** 段階ごとの短い文。動く間の文は必ず書き、ほかは書いた所だけ共通の文と差し替える */
  say: Record<'open' | 'close', string> & Partial<Record<Phase, string>>;
  /** 進む向き dir・始まりからの位置 s・車線の横のずれから、道の上の位置と向き */
  path(dir: 1 | -1, s: number, off: number): { p: V3; a: number };
  cars: readonly CarKind[];
  ships(): Ship[];
  build(): Built;
  gates: readonly { at: V3; dir: V3; len: number }[];
  lights: readonly { at: V3; face: V3 }[];
  /** 手で寄せる・離す範囲の目安 */
  span: number;
  /** 船が通る所の x（省くと中央） */
  shipX?: number;
  /** 遮断機の代わりに、ロープを張って止める */
  rope?: boolean;
  /** 上の水路を船が通る橋の、その船の形 */
  boat?(): Mesh;
}
export type CarKind = 'car' | 'van' | 'bus' | 'taxi';
export const CAR_KINDS: readonly CarKind[] = ['car', 'van', 'bus', 'taxi'];

/** 直線の道 */
export const straight =
  (z: (x: number) => number): Bridge['path'] =>
  (dir, s, off) => {
    const x = dir * s;
    return { p: [x, dir * off, z(x)], a: dir > 0 ? 0 : Math.PI };
  };
