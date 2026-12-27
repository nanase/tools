/** 混み具合ごとの平均の待ち時間。乱数のシードを変えた RUNS 回の平均 */
import { Crowd } from './crowd';
import { METHODS, type Method } from './lift';
import { PEOPLE } from './params';
import { flowOf, makeLift, type Setup, stats } from './world';

/** 混み具合を分ける点の数と、回数 */
const POINTS = 12;
export const RUNS = 8;
export const XS: readonly number[] = Array.from(
  { length: POINTS },
  (_, i) => PEOPLE.min + (i * (PEOPLE.max - PEOPLE.min)) / (POINTS - 1),
);
/** 1 回に進める時間と、集計を始める時刻 [s] */
const TIME = 900;
const FROM = 300;

export interface Job {
  setup: Setup;
  /** 混み具合の番号と、回の番号 */
  x: number;
  run: number;
}
/** METHODS の順の、平均の待ち時間 [s] */
export type Waits = readonly number[];

export function measure({ setup, x, run }: Job): Waits {
  const s: Setup = { ...setup, people: XS[x] };
  return METHODS.map((m) => {
    const l = makeLift(s, m, new Crowd(s.floors, flowOf(s), (run + 1) * 1013));
    l.skip(TIME);
    return stats(l, FROM).wait;
  });
}

/** 計算の進み具合。混み具合を 1 通り済ませるごとに、それまでの平均を出す */
export class Sweep {
  private x = 0;
  private run = 0;
  private readonly sum: number[][] = METHODS.map(() => Array(POINTS).fill(0));
  private row: Waits[] = [];

  constructor(private readonly setup: Setup) {}

  /** 次に頼む計算。済んでいれば null */
  get job(): Job | null {
    const { setup, x, run } = this;
    return run < RUNS ? { setup, x, run } : null;
  }

  /** job の結果を足す。線を描き直せるようになったら true */
  add(w: Waits): boolean {
    this.row.push(w);
    if (++this.x < POINTS) return false;
    this.row.forEach((r, i) => {
      for (const [m, v] of r.entries()) this.sum[m][i] += v;
    });
    this.row = [];
    this.x = 0;
    this.run++;
    return true;
  }

  /** METHODS の順の線。まだ 1 回も済んでいなければ null */
  get lines(): number[][] | null {
    return this.run ? this.sum.map((a) => a.map((v) => v / this.run)) : null;
  }
  get done(): boolean {
    return this.run >= RUNS;
  }
}

/** 差がこの割合に収まれば、同じくらいとみなす */
const CLOSE = 1.08;
/** 混み具合の端のいくつかの点で、待ち時間の短い割り当て方 */
export function shortest(lines: readonly (readonly number[])[], side: 'low' | 'high'): Method[] {
  const third = POINTS / 3,
    from = side === 'low' ? 0 : POINTS - third,
    sum = lines.map((a) => a.slice(from, from + third).reduce((x, y) => x + y, 0)),
    best = Math.min(...sum);
  return METHODS.filter((_, i) => sum[i] <= best * CLOSE);
}
