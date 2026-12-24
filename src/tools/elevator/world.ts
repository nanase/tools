/** 4 つの割り当て方のビル。同じ人を同じ時刻に送る */
import { Crowd, type Flow } from './crowd';
import { exampleOf, type FlowId } from './flows';
import { DT, Lift, METHODS, type Method, type Person } from './lift';
import type { Building } from './motion';

export interface Setup extends Building {
  flow: FlowId;
  /** 1 時間に来る人 */
  people: number;
}
/** 初めに進めておく時間と、集計する長さ [s] */
export const WARM = 900;
export const SPAN = 600;
/** 開いたときの待ち時間が、種を変えた 8 回の平均に近くなる種 */
const SEED = 29;
/** 「長く待った」と数える待ち時間 [s] */
export const LONG = 60;

export function flowOf({ flow, people }: Pick<Setup, 'flow' | 'people'>): Flow {
  const { mix, top, wave } = exampleOf(flow);
  return { mix, top, wave, perHour: people };
}
export const makeLift = (s: Setup, m: Method, crowd: Crowd): Lift => new Lift(s, m, crowd, !!exampleOf(s.flow).home);

export interface Stats {
  /** 来た人数 */
  n: number;
  /** 平均の待ち時間・乗っている時間 [s] */
  wait: number;
  ride: number;
  /** LONG 以上待った人の割合 0〜1 */
  long: number;
}
/** 時刻 since 以後に来た人の集計。まだ乗っていない人は、いままでの待ち時間で数える */
export function stats(l: Lift, since = 0): Stats {
  let n = 0,
    wait = 0,
    long = 0,
    rides = 0,
    ride = 0;
  for (let i = l.people.length - 1; i >= 0; i--) {
    const p = l.people[i];
    if (p.t < since) break;
    const w = (p.on < 0 ? l.t : p.on) - p.t;
    n++;
    wait += w;
    if (w >= LONG) long++;
    if (p.off < 0) continue;
    rides++;
    ride += p.off - p.on;
  }
  return { n, wait: n ? wait / n : 0, ride: rides ? ride / rides : 0, long: n ? long / n : 0 };
}

export class World {
  setup: Setup;
  lifts!: Readonly<Record<Method, Lift>>;
  private crowd!: Crowd;
  /** 自分で足した最後の人の番号 */
  private you = -1;

  constructor(
    setup: Setup,
    private readonly seed = SEED,
  ) {
    this.setup = setup;
    this.build(setup);
  }

  /** ビルを作り直し、混み具合が落ち着くまで進める */
  build(s: Setup): void {
    this.setup = s;
    this.crowd = new Crowd(s.floors, flowOf(s), this.seed);
    this.lifts = Object.fromEntries(METHODS.map((m) => [m, makeLift(s, m, this.crowd)])) as Record<Method, Lift>;
    this.you = -1;
    for (const m of METHODS) this.lifts[m].skip(WARM);
  }

  get t(): number {
    return this.lifts.near.t;
  }

  step(): void {
    for (const m of METHODS) this.lifts[m].step();
  }

  /** 自分が今すぐ from 階に来て、to 階へ向かう */
  call(from: number, to: number): void {
    this.you = this.crowd.add({ t: this.t + DT / 2, from, to }).id;
  }

  me(m: Method): Person | null {
    return this.you < 0 ? null : (this.lifts[m].people.findLast((p) => p.id === this.you) ?? null);
  }

  stats(m: Method): Stats {
    return stats(this.lifts[m], this.t - SPAN);
  }
}
