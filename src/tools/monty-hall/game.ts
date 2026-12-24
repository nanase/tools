/** 1 回の勝負と、結果の数え上げ */
import type { Odds, Rule } from './rule';

export type Rnd = () => number;
/**
 * 1 回の勝負の結果: no 交換の提案なし、open 司会者が当たりの扉を開けた、both 変えても変えなくても当たり、
 * stay 変えなければ当たり、swap 変えれば当たり、none 変えても変えなくてもはずれ
 */
export type Outcome = 'no' | 'open' | 'both' | 'stay' | 'swap' | 'none';

/** 扉を 1 枚ずつ決めた勝負 */
export interface Game {
  cars: boolean[];
  /** 最初に選んだ扉 */
  first: number;
  /** 交換の提案があるか */
  offer: boolean;
  /** 司会者が開ける扉（開ける順） */
  opened: number[];
  /** おまかせで変えるときの扉 */
  other: number;
}
const take = <T>(a: T[], rnd: Rnd): T => a.splice(Math.floor(rnd() * a.length), 1)[0];

export function play(r: Rule, rnd: Rnd, first = Math.floor(rnd() * r.n)): Game {
  const all = Array.from({ length: r.n }, (_, i) => i),
    cars = all.map(() => false),
    pool = [...all];
  for (let i = 0; i < r.k; i++) cars[take(pool, rnd)] = true;
  const offer = rnd() < (cars[first] ? r.a : r.b),
    others = all.filter((i) => i !== first),
    can = rnd() < r.q ? [...others] : others.filter((i) => !cars[i]),
    opened = Array.from({ length: r.m }, () => take(can, rnd)),
    left = others.filter((i) => !opened.includes(i));
  return { cars, first, offer, opened, other: left[Math.floor(rnd() * left.length)] };
}
/** 当たりの扉が開いてしまった勝負か */
export const spoiled = (g: Game): boolean => g.opened.some((i) => g.cars[i]);
/** 変える場合の扉を j にしたときの結果 */
export function outcome(g: Game, j = g.other): Outcome {
  if (!g.offer) return 'no';
  if (spoiled(g)) return 'open';
  return g.cars[g.first] ? (g.cars[j] ? 'both' : 'stay') : g.cars[j] ? 'swap' : 'none';
}
/** 扉を並べずに結果だけを引く。まとめて数えるときに使う */
export function quick(o: Odds, r: Rule, rnd: Rnd): Outcome {
  const hit = rnd() < o.first,
    s = hit ? o.hit : o.miss;
  if (rnd() >= (hit ? r.a : r.b)) return 'no';
  if (s.bad > 0 && rnd() * (s.ok + s.bad) < s.bad) return 'open';
  const sw = rnd() < s.swap;
  return hit ? (sw ? 'both' : 'stay') : sw ? 'swap' : 'none';
}

/** 結果の数え上げ */
export class Tally {
  /** 勝率に数えた回 */
  n = 0;
  stay = 0;
  swap = 0;
  /** 交換の提案がなかった回と、司会者が当たりの扉を開けた回 */
  no = 0;
  open = 0;
  /** lose なら、司会者が当たりの扉を開けた回を負けに数える */
  add(x: Outcome, lose: boolean): void {
    if (x === 'no') this.no++;
    else if (x === 'open') {
      this.open++;
      if (lose) this.n++;
    } else {
      this.n++;
      if (x === 'both' || x === 'stay') this.stay++;
      if (x === 'both' || x === 'swap') this.swap++;
    }
  }
}
