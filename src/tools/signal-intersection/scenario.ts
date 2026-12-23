/**
 * 場面の進行。信号か交通量を変えた直後は、変えた後の流れを別に先まで計算し、集計が貯まるまではその値（見込み）を出す。
 * 「変更前と比較」を始めると、その時点の設定の場面（base）を一緒に進める。
 * 車線や横断歩道を変えたときは作り直し、流れが落ち着くまでの計算（暖機）を work で少しずつ進める
 */
import { perfNow } from '@lib/num/clock';
import { type Layout, Road } from './road';
import type { Timing } from './signal';
import { DT, type Flow, Traffic } from './traffic';

const SEED = 2;
/** 集計する長さの下限と、集計の前に流れを落ち着かせる長さ [s] */
const WINDOW_S = 240;
const LEAD_S = 60;
/** 続けて変えている間は、見込みの計算を始めない [ms] */
const SETTLE_MS = 250;

export interface Setup {
  layout: Layout;
  timing: Timing;
}
export interface Stats {
  /** 通り抜けた車 [台/時] */
  passed: number;
  /** 車・右折車・歩行者の、待った時間の平均 [s] */
  halt: number | null;
  right: number | null;
  walk: number | null;
}

interface Pair {
  traffic: Traffic;
  base: Traffic | null;
}
interface Job extends Pair {
  left: number;
}

/** 計算を ms まで進める。終わったら true */
function advance(job: Job, ms: number): boolean {
  const end = perfNow() + ms;
  while (job.left > 0 && perfNow() < end)
    for (let i = 0; i < 10 && job.left > 0; i++, job.left--) {
      job.traffic.step();
      job.base?.step();
    }
  return job.left <= 0;
}

/** 集計する信号の周の数。1 周の途中で切ると、青の回数の違いで値が揺れる */
const roundsOf = (t: Traffic): number => Math.ceil(WINDOW_S / t.plan.cycle);
const windowOf = (t: Traffic): number => roundsOf(t) * t.plan.cycle;

const mean = (list: readonly number[]): number | null =>
  list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;

export class Scenario {
  traffic: Traffic;
  base: Traffic | null = null;
  ready = false;
  /** 信号か交通量を最後に変えた時刻。作り直してからは変えていなければ null */
  changed: number | null = null;
  private job: Job | null = null;
  /** 見込みの計算と、その結果 */
  private probe: (Job & { from: number }) | null = null;
  private guess: Pair | null = null;
  /** 変更前の場面の交通量を最後に変えた時刻 */
  private baseChanged: number | null = null;
  private set: { now: Setup; base: Setup | null; flow: Flow };
  /** 今の設定と変更前の道。車線が同じ間は使い回す（作るのに時間がかかるため） */
  private roads = new Map<string, Road>();

  constructor(s: Setup, flow: Flow) {
    this.set = { now: s, base: null, flow };
    this.traffic = new Traffic(this.roadOf(s.layout), s.timing, flow, SEED);
  }

  private roadOf(l: Layout): Road {
    const key = JSON.stringify(l),
      road = this.roads.get(key) ?? new Road(l),
      kept = [...this.roads].filter(([k]) => k !== key).slice(-1);
    this.roads = new Map([...kept, [key, road]]);
    return road;
  }

  get busy(): boolean {
    return !!this.job;
  }

  build(s: Setup, flow: Flow, base: Setup | null): void {
    this.set = { now: s, base, flow };
    this.job = this.fresh();
    this.probe = null;
    this.guess = null;
  }

  private fresh(): Job {
    const { now, base, flow } = this.set,
      make = (x: Setup): Traffic => new Traffic(this.roadOf(x.layout), x.timing, flow, SEED),
      traffic = make(now),
      was = base && make(base),
      long = Math.max(windowOf(traffic), was ? windowOf(was) : 0);
    return { traffic, base: was, left: Math.ceil((LEAD_S + long) / DT) };
  }

  /** 変えた後の流れの見込みを、計算し直す。暖機の間に変えたときは、変えた後の設定で暖機をやり直す */
  private foresee(): void {
    this.guess = null;
    if (this.job) {
      this.job = this.fresh();
      return;
    }
    this.probe = { ...this.fresh(), from: perfNow() + SETTLE_MS };
  }

  /** 暖機か見込みの計算を ms まで進める。新しい場面に替わったら scene、見込みの値が出たら stats */
  work(ms: number): 'scene' | 'stats' | null {
    const { job, probe } = this;
    if (!job) {
      if (probe && perfNow() >= probe.from && advance(probe, ms)) {
        this.guess = probe;
        this.probe = null;
        return 'stats';
      }
      return null;
    }
    if (!advance(job, ms)) return null;
    this.traffic = job.traffic;
    this.base = job.base;
    this.job = null;
    this.ready = true;
    this.changed = null;
    this.baseChanged = null;
    return 'scene';
  }

  /** 流れを止めずに信号を変える */
  setTiming(t: Timing): void {
    this.traffic.setTiming(t);
    this.set.now = { ...this.set.now, timing: t };
    this.changed = this.traffic.t;
    this.foresee();
  }

  setFlow(f: Flow): void {
    this.traffic.setFlow(f);
    this.base?.setFlow(f);
    this.set.flow = f;
    this.changed = this.traffic.t;
    this.baseChanged = this.base?.t ?? null;
    this.foresee();
  }

  step(): void {
    this.traffic.step();
    this.base?.step();
  }

  /** 比べる場面を外す */
  drop(): void {
    this.base = null;
    for (const p of [this.job, this.probe, this.guess]) if (p) p.base = null;
    this.set.base = null;
  }

  /** 直近の集計。変えてから集計する長さが貯まるまでは、見込みを使う。まだ出せなければ null */
  stats(which: 'traffic' | 'base'): Stats | null {
    const live = this[which],
      since = which === 'base' ? this.baseChanged : this.changed;
    if (!live) return null;
    const of = since !== null && live.t - since < windowOf(live) ? this.guess?.[which] : live;
    if (!of) return null;
    const span = windowOf(of),
      done = of.done.filter((d) => d.t > of.t - span);
    return {
      passed: (done.length / span) * 3600,
      halt: mean(done.map((d) => d.halt)),
      right: mean(done.filter((d) => d.right).map((d) => d.halt)),
      walk: mean(of.crossed.filter((d) => d.t > of.t - span).map((d) => d.wait)),
    };
  }

  /** 信号か交通量を変えた後で、見込みの値を出しているか */
  get early(): boolean {
    return this.changed !== null && this.traffic.t - this.changed < windowOf(this.traffic);
  }

  /** 集計する信号の周の数 */
  get rounds(): number {
    return roundsOf(this.traffic);
  }
}

export const waiting = (t: Traffic): number => [0, 1, 2, 3].reduce((n, i) => n + t.queue(i), 0);
