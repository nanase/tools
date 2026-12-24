/**
 * 図に印を付けるピークの選び方と、値の札の置き場所。
 * 最も高い山をそのまま印にすると、高さの近い山が並ぶ音では印と文字が飛び回って読めない。
 * 印を付けた山を追い、ほかの山へ移る回数を抑える
 */

import { toDb } from '@lib/num/db';
import { peak } from '@lib/plot/axis';

export interface Peak {
  f: number;
  db: number;
}
/** 印を付けた山 */
export interface Mark extends Peak {
  /** その山へ移った時刻 [ms] */
  since: number;
  /** MOVE の条件ごとに、ほかの山の高さが続けて当たり始めた時刻 [ms]。当たっていなければ null */
  over: readonly (number | null)[];
}
/** 表示する範囲の bin と、周波数軸（0〜1）との対応 */
export interface Range {
  k0: number;
  k1: number;
  df: number;
  fwd: (f: number) => number;
  inv: (x: number) => number;
}

/** 軸の上でこの距離までの動きは、同じ山が動いたとみなす（図の幅に対する割合） */
const NEAR = 0.015;
/** 印のあった bin からこの範囲に山の頂点があれば、その山は動かずに残っているとみなす */
const STAY = 1.5;
/** 残っている山より、すぐ近くの山がこれだけ高ければ、山が動いた跡とみなして追う [dB] */
const PASS = 3;
/** 離れた山へ移る条件: [続いた時間 ms, 今の山より高い分 dB]。どれかに当たれば移る */
const MOVE = [
  [500, 12],
  [1000, 0.5],
] as const;
const START = MOVE.map(() => null);

/** bin a〜b で最も高い頂点。端が最も高いのは隣の山の裾なので、頂点とみなさない */
function hill(P: (k: number) => number, a: number, b: number, df: number): Peak | null {
  let k = a;
  for (let i = a + 1; i <= b; i++) if (P(i) > P(k)) k = i;
  return a <= b && P(k) > P(k - 1) && P(k) >= P(k + 1) ? peak(P, k, k, df) : null;
}

/** 印を付ける山を決める。P は bin のパワー、prev は前に印を付けた山 */
export function track(P: (k: number) => number, r: Range, prev: Mark | null, now: number): Mark | null {
  const top = peak(P, r.k0, r.k1, r.df);
  if (!top) return null;
  if (!prev) return { ...top, since: now, over: START };
  const x = r.fwd(prev.f),
    k = prev.f / r.df,
    lo = Math.max(r.k0, 1),
    seek = (a: number, b: number) => hill(P, Math.max(lo, Math.ceil(a)), Math.min(r.k1, Math.floor(b)), r.df),
    stay = seek(k - STAY, k + STAY),
    near = Math.abs(r.fwd(top.f) - x) <= NEAR || Math.abs(top.f / r.df - k) <= STAY;
  if (near && (!stay || top.db - stay.db >= PASS)) return { ...top, since: prev.since, over: START };
  /* 山がなくなったら、前の周波数の強さを出しながら、移れる時刻を待つ */
  const own = stay ??
      seek(r.inv(Math.max(0, x - NEAR)) / r.df, r.inv(Math.min(1, x + NEAR)) / r.df) ?? {
        f: prev.f,
        db: toDb(P(Math.min(r.k1, Math.max(lo, Math.round(k))))),
      },
    over = MOVE.map(([, d], i) => (top.db - own.db >= d ? (prev.over[i] ?? now) : null));
  return MOVE.some(([t], i) => {
    const o = over[i];
    return o !== null && now - o >= t;
  })
    ? { ...top, since: now, over: START }
    : { ...own, since: prev.since, over };
}

/** 札の位置。left は印の左に置いているか */
export interface Tag {
  x: number;
  y: number;
  left: boolean;
}
/** 印から札までの横の間 */
const GAP = 11;
/** 印 (x, y) の横に、w × h の札を W × H の図の中へ収めて置く。右に入らなければ左へ回す */
export function placeTag(x: number, y: number, w: number, h: number, W: number, H: number, left: boolean): Tag {
  /* 左右の境で行き来しないよう、右へ戻すのは余裕ができてから */
  const lim = W - w - GAP - 3,
    l = x > (left ? lim - 24 : lim);
  return {
    x: Math.max(3, l ? x - GAP - w : x + GAP),
    y: Math.min(H - h - 3, Math.max(3, y - h + 8)),
    left: l,
  };
}
/** 札を滑らかに追わせるとき、印に重ならない所まで寄せ直した x。間は GAP の半分まで詰めてよい */
export function keepGap(tx: number, x: number, w: number, left: boolean): number {
  return left ? Math.max(3, Math.min(tx, x - GAP / 2 - 4.5 - w)) : Math.max(tx, x + GAP / 2 + 4.5);
}
