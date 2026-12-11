/** クラスタリングのページの状態: 選んだ手法・データ・描いた点と、表示と計算の上限。保存した値から戻す */

import { stored } from '@lib/ui/store';
import { DATA, dataOf } from './data';
import { DEF_SEL, findMethod } from './methods';
import { SIZE } from './params';

export type Mode = 'one' | 'cmp' | 'list';
export type Axis = 'method' | 'data';

export const MAX_CMP = 9;
/** 比較と一覧の再生の長さ [ms]。手法ごとの手順の数によらず同時に終わる */
export const SYNC_T = 9000;
/** 一覧の点の数とコマの数の上限 */
export const LIST_N = 150;
export const LIST_FRAMES = 48;
export const MAX_DRAW = 3000;
/** 比較と一覧で使う描いた点の数の上限。多くのマスを速く出すため。パラメータは抽出した点の間隔から決まる */
export const LIM_CMP = 1000;
export const LIM_LIST = 300;
export const MIN_POINTS = 8;
export const CMP_DATA = DATA.map((d) => d.id as string);

/** 再生の時刻 [ms]・再生中か・速さの倍率 */
export const T = { ms: 0, on: false, sp: 1 };

export const S = {
  m: findMethod(String(stored('m')))?.id ?? 'kmeans',
  d: stored('d') === 'draw' ? 'draw' : ((dataOf(String(stored('d')))?.id ?? 'blobs') as string),
  n: SIZE.v,
  out: 0,
  seed: 1,
  sel: Array.isArray(stored('sel'))
    ? (stored('sel') as string[]).filter((v) => findMethod(v)).slice(0, MAX_CMP)
    : [...DEF_SEL],
  regions: true,
};
if (!S.sel.length) S.sel = [...DEF_SEL];
interface Drawn {
  x: number[];
  y: number[];
  t: number[];
}
export const draw: Drawn & { ver: number; brush: number; size: number; tool: 'draw' | 'play' } = {
  x: [],
  y: [],
  t: [],
  ver: 0,
  brush: 0,
  size: 0.07,
  tool: 'draw',
};
{
  const sv = stored('draw') as Drawn | undefined;
  if (sv && Array.isArray(sv.x) && sv.x.length === sv.y?.length && sv.x.length === sv.t?.length) {
    draw.x = sv.x.slice(0, MAX_DRAW);
    draw.y = sv.y.slice(0, MAX_DRAW);
    draw.t = sv.t.slice(0, MAX_DRAW);
  }
}
