/**
 * 図でマークを付けるピークの選び方と、値の文字の位置。
 * 最も高い山にそのままマークを付けると、高さの近い山が並ぶ音ではマークと文字が飛び回って読めない。
 * マークを付けた山を追い、ほかの山へ移る回数を抑える
 */

import { toDb } from '@lib/num/db';
import { peak } from '@lib/plot/axis';

export interface Peak {
  f: number;
  db: number;
}
/** マークを付けた山 */
export interface Mark extends Peak {
  /** その山へ移った時刻 [ms] */
  since: number;
  /** MOVE の条件ごとに、ほかの山の高さが続けて当たり始めた時刻 [ms]。当たっていなければ null */
  over: readonly (number | null)[];
}
/** 表示する範囲を覆う bin と、周波数軸（0〜1 が表示する範囲）との対応 */
export interface Range {
  k0: number;
  k1: number;
  df: number;
  fwd: (f: number) => number;
  inv: (x: number) => number;
}

/** 軸の上でこの距離までの動きは、同じ山が動いたとみなす（図の幅に対する割合） */
const NEAR = 0.015;
/** マークのあった bin からこの範囲に山の頂点があれば、その山は動かずに残っているとみなす */
const STAY = 1.5;
/** 残っている山より、すぐ近くの山がこれだけ高ければ、山が動いた跡とみなして追う [dB] */
const PASS = 3;
/** 離れた山へ移る条件: [続いた時間 ms, 今の山より高い分 dB]。どれかに当たれば移る */
const MOVE = [
  [500, 12],
  [1000, 0.5],
] as const;
/** 範囲の外から続く裾の途中で、これより低い盛り上がりは山とみなさない（パワーの比。6 dB） */
const RISE = 4;
const START = MOVE.map(() => null);

/** bin k の頂点。隣のほうが高い裾と、補間した周波数が表示する範囲の外に出るものは頂点とみなさない */
function apex(P: (k: number) => number, k: number, r: Range): Peak | null {
  if (!(P(k) > P(k - 1) && P(k) >= P(k + 1))) return null;
  const p = peak(P, k, k, r.df),
    x = p ? r.fwd(p.f) : -1;
  return x >= 0 && x <= 1 ? p : null;
}
/** bin a〜b で最も高い bin */
function maxBin(P: (k: number) => number, a: number, b: number): number {
  let k = a;
  for (let i = a + 1; i <= b; i++) if (P(i) > P(k)) k = i;
  return k;
}
/** 裾の始まり k から end へ下り、谷から RISE だけ立ち上がる所を探して、その谷の bin を返す。なければ null */
function valley(P: (k: number) => number, k: number, end: number): number | null {
  const s = Math.sign(end - k);
  let v = k;
  for (let i = k; i !== end; ) {
    i += s;
    if (P(i) < P(v)) v = i;
    else if (P(i) > P(v) * RISE) return v;
  }
  return null;
}
/**
 * 表示する範囲で最も高い山。範囲の外にもっと強い音があると、端が最も高くなる。
 * その裾は細かく波打つので、谷まで飛ばしてから探す
 */
function highest(P: (k: number) => number, r: Range): Peak | null {
  let a = Math.max(1, r.k0),
    b = r.k1;
  while (a <= b) {
    const k = maxBin(P, a, b),
      top = apex(P, k, r);
    if (top) return top;
    const left = k - a <= b - k,
      v = valley(P, k, left ? b : a);
    if (v === null) return null;
    if (left) a = v;
    else b = v;
  }
  return null;
}
/** bin a〜b で最も高い所が頂点ならその山。端が最も高いのは隣の山の裾なので、頂点とみなさない */
function hill(P: (k: number) => number, a: number, b: number, r: Range): Peak | null {
  return a <= b ? apex(P, maxBin(P, a, b), r) : null;
}

/** マークを付ける山を決める。P は bin のパワー、prev は前にマークを付けた山 */
export function track(P: (k: number) => number, r: Range, prev: Mark | null, now: number): Mark | null {
  const top = highest(P, r);
  if (!top) return null;
  if (!prev) return { ...top, since: now, over: START };
  const x = r.fwd(prev.f),
    k = prev.f / r.df,
    lo = Math.max(r.k0, 1),
    seek = (a: number, b: number) => hill(P, Math.max(lo, Math.ceil(a)), Math.min(r.k1, Math.floor(b)), r),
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

/** 長さ w の文字を c を中心に置くときの始点。lo〜hi からはみ出す分は内側へ寄せる */
export const fitText = (c: number, w: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi - w, c - w / 2));
