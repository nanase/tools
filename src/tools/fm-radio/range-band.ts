/** 聞こえる範囲のバー。地形の端から端までを等間隔に区切り、地点ごとの聞こえやすさを求める */
import { audible, quality } from './quality';
import type { Reception } from './reception';

/** 区切りの数 */
export const CELLS = 280;

export interface Cell {
  /** 濃さ 0〜1 */
  v: number;
  /** B 局が聞こえる */
  b: boolean;
}

/** i 番目のマス */
export function bandCell(r: Reception, i: number): Cell {
  const q = quality(r.s, r.at(((i + 0.5) / CELLS) * r.terrain.km));
  return { v: audible(q.q), b: q.b };
}
export const rangeBand = (r: Reception): Cell[] => Array.from({ length: CELLS }, (_, i) => bandCell(r, i));

/** 測った値が変わったときに、バーの濃さが変わる時間の目安 [s] */
const EASE_S = 0.5;

/**
 * バーの、人のいる 1 マスの濃さ。ここだけは見積もりではなく、画面に出ている SINAD（測った値）で塗る。
 * 測り直しを待つ間は前の値のままにし、同じマスの中では値をなめらかに移して、飛行機の反射のように
 * 測るたびに値が揺れる場面でもちらつかせない
 */
export class HereCell {
  private cell = -1;
  private v = 0;

  /** x は人の位置 [km]。dt は前の呼び出しからの秒数。測った値がまだなければ sinad は null */
  step(x: number, km: number, sinad: number | null, dt: number): { cell: number; v: number } | null {
    if (sinad === null) return null;
    const cell = Math.min(CELLS - 1, Math.floor((x / km) * CELLS)),
      to = audible(sinad);
    this.v = cell === this.cell ? this.v + (to - this.v) * (1 - Math.exp(-dt / EASE_S)) : to;
    this.cell = cell;
    return { cell, v: this.v };
  }
}
