/**
 * 場面の進行。「もしも」を始めると、始めた時点の写し（twin）をふだんのルールのまま一緒に進め、違いを比べる。
 * 流れが落ち着くまでの先回りの計算（暖機）は、画面を止めないよう work で少しずつ進める。終わるまでは前の場面が続く
 */
import { perfNow } from '@lib/num/clock';
import type { Rule } from './driving';
import { Road, SIZE } from './road';
import { DT, type Flow, Traffic } from './traffic';

/** 暖機の手数。折れ線が左端まで埋まる 5 分ぶんと、大きさを変えている間の短いもの */
export const WARM = 3000;
export const QUICK = 400;
const SEED = 2;
/** 集計する長さ [s] */
const WINDOW_S = 60;
/** これより長く立ち止まった歩行者を数える [s] */
const LONG_WAIT_S = 3;
/** この間どの車も通り抜けなければ、流れが止まったとみなす [s] */
const STUCK_S = 30;

export interface Scene {
  size: number;
  flow: Flow;
  rule: Rule;
}

export interface Stats {
  /** 集計した長さ [s] */
  span: number;
  /** 通り抜けた車 [台/時] と、かかった時間の平均 [s]（通り抜けた車がなければ null） */
  passed: number;
  took: number | null;
  /** 待っている車の台数と、長く立ち止まっている歩行者の数 */
  queue: number;
  walkers: number;
  /** 環道の車の速さの平均 [km/h]（環道に車がいなければ null） */
  speed: number | null;
}

interface Job {
  traffic: Traffic;
  rule: Rule;
  left: number;
  warm: number;
}

export class Scenario {
  traffic: Traffic;
  /** ふだんのルールのまま続けた写し。「もしも」がなければ null */
  twin: Traffic | null = null;
  /** 「もしも」を始めた時刻 */
  since: number | null = null;
  /** 暖機の済んだ場面があるか */
  ready = false;
  /** 今の場面が、短い暖機で済ませたものか */
  quick = false;
  private rule: Rule = 'none';
  private job: Job | null = null;
  private next: Job | null = null;

  constructor(flow: Flow) {
    this.traffic = new Traffic(new Road(SIZE), flow, SEED);
  }

  /** 作り直している間か */
  get busy(): boolean {
    return !!this.job;
  }

  /** 流れが落ち着いた所から始め直す。短い暖機の途中なら、終わってから取りかかる（大きさを続けて変える間も画面が変わるように） */
  build({ size, flow, rule }: Scene, warm = WARM): void {
    const job: Job = { traffic: new Traffic(new Road(size), flow, SEED), rule, left: warm, warm };
    if (this.job && this.job.warm < WARM) this.next = job;
    else this.job = job;
  }

  /** 暖機を ms まで進める。新しい場面に替わったら true */
  work(ms: number): boolean {
    const { job } = this;
    if (!job) return false;
    const end = perfNow() + ms;
    while (job.left > 0 && perfNow() < end) for (let i = 0; i < 20 && job.left > 0; i++, job.left--) job.traffic.step();
    if (job.left > 0) return false;
    this.traffic = job.traffic;
    this.ready = true;
    this.quick = job.warm < WARM;
    this.job = this.next;
    this.next = null;
    this.setRule(job.rule);
    return true;
  }

  /** 今の場面のまま「もしも」を始める。故障は、ちょうどよい車が環道に来てから始まる */
  setRule(rule: Rule): void {
    this.rule = rule;
    /* 作り直している途中の場面にも効かせる */
    for (const job of [this.job, this.next]) if (job) job.rule = rule;
    this.twin = null;
    this.since = null;
    this.traffic.rule = rule;
    this.traffic.repair();
    if (rule === 'broken') this.breakDown();
    else if (rule !== 'none') this.fork();
  }

  private breakDown(): void {
    if (!this.traffic.breakDown()) return;
    this.fork();
    this.twin?.repair();
  }

  private fork(): void {
    this.twin = this.traffic.clone();
    this.twin.rule = 'none';
    this.since = this.traffic.t;
  }

  /** 流れを止めずに交通量を変える */
  setFlow(flow: Flow): void {
    for (const t of [this.traffic, this.twin, this.job?.traffic, this.next?.traffic]) t?.setFlow(flow);
  }

  step(): void {
    this.traffic.step();
    this.twin?.step();
    if (this.rule === 'broken' && !this.twin) this.breakDown();
  }

  /** 直近 1 分の集計。「もしも」を始めてからが 1 分より短ければ、始めてからの分 */
  stats(of: Traffic): Stats {
    const { t } = of,
      span = Math.min(WINDOW_S, this.since === null ? WINDOW_S : Math.max(1, t - this.since)),
      done = of.done.filter((d) => d.t > t - span),
      recent = of.samples.filter((s) => s.t > t - span),
      ring = recent.reduce((n, s) => n + s.ring, 0);
    return {
      span,
      passed: (done.length / span) * 3600,
      took: done.length ? done.reduce((sum, d) => sum + d.took, 0) / done.length : null,
      queue: [0, 1, 2, 3].reduce((n, i) => n + of.queue(i), 0),
      walkers: of.walkers.filter((p) => p.wait > LONG_WAIT_S).length,
      speed: ring ? (recent.reduce((sum, s) => sum + s.speed, 0) / ring) * 3.6 : null,
    };
  }

  /** 「もしも」で流れが止まったか */
  get stuck(): boolean {
    const { t, done } = this.traffic;
    return this.since !== null && t - this.since > STUCK_S - DT && !done.some((d) => d.t > t - STUCK_S);
  }
}
