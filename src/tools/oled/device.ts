/** 素子の層の値と、電流から電圧と光った割合を求める表。準位と厚さの出典は SOURCES.md */
import { clamp } from '@lib/num/clamp';
import { mix } from '@lib/num/mix';
import type { Hop, Layer, Setup } from './hop';
import type { Kind } from './pixel';
import TABLE from './table.json';

/** 1 段の厚さ [nm] */
export const STEP = 2.5;
/* 移りやすさは、資料の大小の順だけを残して差を縮めた */
export const HTL: Layer = { id: 'htl', n: 16, e: 2.0, h: 5.5, me: 0.02, mh: 1 };
export const EML: Layer = { id: 'eml', n: 6, e: 2.9, h: 6.0, me: 0.5, mh: 0.7 };
export const ETL: Layer = { id: 'etl', n: 16, e: 2.7, h: 6.2, me: 0.8, mh: 0.02 };
/** 発光材料の準位 [eV] と、発光層に混ぜる割合 */
const DYE = { e: 2.9, h: 5.7, share: 0.15 };
/** スマートフォンの陽極は、透明な電極の下に光を反射する金属がある。その透明な電極の厚さ [nm] */
const CLEAR = 10;

export const device = (kind: Kind, htl: boolean, etl: boolean): Setup => ({
  nx: 14,
  ny: 5,
  step: STEP,
  layers: [...(htl ? [HTL] : []), EML, ...(etl ? [ETL] : [])],
  dope: DYE,
  cathode: 2.72,
  anode: 5.48,
  max: 16,
  mirror: kind === 'phone' ? CLEAR : undefined,
});

/** 電極の準位の差で打ち消される電圧 [V]。これを超えると光り始める */
export const BUILT_IN = 2.4;
/** 素子に電圧 v [V] をかける */
export function drive(h: Hop, v: number): void {
  h.field = Math.max(-0.02, (v - BUILT_IN) / h.nz);
  h.rate = v > BUILT_IN ? 1 + (v - BUILT_IN) * 4 : 0;
}

/** 表の 1 組。2〜7 V を 0.5 V ずつ変えたときの、1 秒に流れる電子の数と、そのうち発光層で光になった割合 */
type Row = readonly (readonly number[])[];
export type TableKey = keyof typeof TABLE;
export const keyOf = (kind: Kind, htl: boolean, etl: boolean): TableKey =>
  `${kind === 'phone' ? 'p' : 't'}${htl ? 1 : 0}${etl ? 1 : 0}`;
/** 電流が 100% のときに 1 秒に流れる電子の数（見やすいように決めた値） */
const FULL = 1.1;

export interface Solved {
  /** 必要な電圧 [V]。電流が 0 なら 0 */
  v: number;
  /** 発光層で光になる割合 */
  share: number;
}
/** 電流の割合 a を流すのに必要な電圧と、そのとき光になる割合 */
export function solve(kind: Kind, htl: boolean, etl: boolean, a: number): Solved {
  const r: Row = TABLE[keyOf(kind, htl, etl)];
  const j = a * FULL;
  let i = 0;
  while (i < r.length - 2 && r[i + 1][0] < j) i++;
  const [lo, hi] = [r[i], r[i + 1]];
  const f = clamp((j - lo[0]) / (hi[0] - lo[0] || 1), 0, 1);
  return {
    v: a ? Math.max(BUILT_IN + 0.12, 2 + (i + f) * 0.5) : 0,
    share: lo[0] ? mix(lo[1], hi[1], f) : hi[1],
  };
}
