/** 時間の目盛りに出す出来事と、その呼び名 */
import { type Mark, OUT, RAIL } from './flight';
import type { Flight } from './track';
import { len } from './vec';

/** 1 つの出来事。big は全体の表示にも出す主なもの */
export interface Ev {
  t: number;
  name: string;
  big: boolean;
  /** 重なったときに残す順（大きいほど残す） */
  w: number;
}
/** 着いたことの呼び名 */
export const arrival = (f: Flight): string =>
  f.sea ? (f.soft ? '着水' : '海面に到達') : f.soft ? '着地' : '地面に到達';
export function events(f: Flight): Ev[] {
  const o: Ev[] = [],
    put = (t: number, name: string, w: number, big = false) => o.push({ t, name, big, w }),
    M = Object.fromEntries(f.marks.map((m) => [m.k, m.t])) as Partial<Record<Mark['k'], number>>;
  if (f.stuck) return [{ t: M.burn ?? 0, name: '燃焼終了', big: true, w: 9 }];
  let a = f.at(0),
    rail = false,
    low = Infinity,
    qm = 0,
    qt = 0;
  for (let t = OUT; t < f.land; t += OUT) {
    const b = f.at(t);
    if (!rail && len(b.pos) >= RAIL) {
      rail = true;
      put(t, '発射台を離れる', 3);
    }
    if (t < f.topT && b.q > qm) {
      qm = b.q;
      qt = t;
    }
    /* 空気がほとんどない高さでは、音速と比べる意味がない */
    if (b.pos[1] < 80e3 && a.mach < 1 !== b.mach < 1) put(t, b.mach >= 1 ? '音速を超える' : '音速を下回る', 6);
    /* 通過した高さ。落ちるときは、10 km 未満を 1 km ごと、1 km 未満を 100 m ごとに細かくする */
    const down = t > f.topT,
      lo = Math.min(a.alt, b.alt),
      hi = Math.max(a.alt, b.alt),
      d = down ? (hi > 10e3 + 1 ? 10e3 : hi > 1e3 + 0.1 ? 1e3 : 100) : f.top < 10e3 ? 1e3 : 10e3,
      h = Math.floor(hi / d) * d;
    /* 斜面の上を流されて高度が少し戻っても、同じ高さは 1 回だけ出す */
    if (h > 0 && lo < h && (down ? h < low : true)) {
      if (down) low = h;
      put(
        t,
        h >= 1e3 ? `${h / 1e3} km` : `${h} m`,
        h === 100e3 ? 7 : h === 50e3 ? 5 : h % 10e3 && h !== 5e3 && h !== 1e3 && h !== 500 ? 1 : 2,
      );
    }
    a = b;
  }
  put(qt, '最大動圧', 4);
  if (M.burn && M.burn < f.land) put(M.burn, '燃焼終了', 9, true);
  if (M.top) put(M.top, '最高点', 10, true);
  if (M.sep) put(M.sep, '先端を分離', 5);
  if (M.dro) put(M.dro, 'ドローグシュート', 7, true);
  if (M.main) put(M.main, 'メインパラシュート', 8, true);
  put(f.land, arrival(f), 10, true);
  return o.sort((x, y) => x.t - y.t);
}
