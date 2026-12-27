/** 板の設定: 楽器のすべての板に反映する値と、1 枚だけ変えた板の値。値は、元の板に対する割合 [%] で持つ */
import { noteHz } from '@lib/music/note';
import { carve, MATS, type MatId, modesOf } from './bar';
import { type Bar, barOf, type Kind, makeBar, read } from './kinds';
import { TUNED } from './tuned';

export interface Shape {
  /** 長さと中央の厚さ [%] */
  len: number;
  mid: number;
}
export interface Setting extends Shape {
  mat: MatId;
  /** 材料を替えたときに、板の長さを計算し直して音の高さを保つか */
  keep: boolean;
}
/** 楽器 1 台分の設定。own は、1 枚だけ変えた板の音の番号と値で、all の長さと厚さの代わりに使う */
export interface Rig {
  all: Setting;
  own: Map<number, Shape>;
}
export const plainRig = (k: Kind): Rig => ({ all: { mat: k.mat, keep: true, len: 100, mid: 100 }, own: new Map() });

/** 長さと中央の厚さの範囲 [%] */
export const RANGE = { len: [70, 130], mid: [60, 140] } as const;
/** 中央の厚さの上限 [%]。裏を削らない楽器の板は、もとから端と同じ厚さなので厚くできない */
export const midMax = (k: Kind): number => (k.r2 ? RANGE.mid[1] : 100);

const fits = new Map<string, number>();
/** 削る形をもとのままにして、材料 mat で音 n の高さになる長さ [m] */
export function fitLen(k: Kind, n: number, mat: MatId): number {
  const [L0, h1, c, q] = TUNED[k.id][n - k.lo];
  if (mat === k.mat) return L0;
  const key = `${k.id}${n}${mat}`,
    had = fits.get(key);
  if (had) return had;
  const b = read(k.wid, n),
    h = carve(read(k.thick, n), h1, c, q),
    f = noteHz(n);
  let L = L0;
  /* 高さは長さの 2 乗にほぼ反比例するので、4 回で 0.1 セントより細かく合う */
  for (let i = 0; i < 4; i++) L *= Math.sqrt(modesOf(MATS[mat], L, b, h, 1)[0].f / f);
  fits.set(key, L);
  return L;
}
/** 設定どおりの、音 n の板。もとの板と同じなら barOf の板をそのまま返す */
export function buildBar(k: Kind, n: number, { all, own }: Rig): Bar {
  const { len, mid } = own.get(n) ?? all,
    { mat, keep } = all;
  if (mat === k.mat && len === 100 && mid === 100) return barOf(k, n);
  const [L0, h1] = TUNED[k.id][n - k.lo];
  return makeBar(k, n, { mat, L: ((keep ? fitLen(k, n, mat) : L0) * len) / 100, h1: (h1 * mid) / 100 });
}
