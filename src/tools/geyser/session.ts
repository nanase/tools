/**
 * 1 つの条件でのモデルの進行。はじめに 2 回噴くまでを先に計算し、次に噴く少し前から見せる。
 * 再生の速さは、「自動」なら場面に合わせて変える
 */
import { perfNow } from '@lib/num/clock';
import { type Conditions, type EruptionRecord, Geyser, type Moment, type Need, type Onset, type Phase } from './model';
import { ONSET_S, onsetMoment } from './onset';
import type { Kind } from './range';
import { EruptionLog } from './record';
import { regimeOf } from './regimes';

const HOUR = 3600;
/** 先に計算するときの刻み [s] */
const PROLOGUE_DT = 5;
/** 次に噴くまでの残りがこの長さになった所から見せる [s]。間隔が短いときは、間隔の 1/4 */
const LEAD = 1300;
/** 自動の速さ（倍）。水を溜める間は速く、見どころは遅い */
const AUTO: Readonly<Record<Phase, number>> = { fill: 120, heat: 120, pre: 24, erupt: 7, steam: 45 };
/** 蒸気だけが出る条件の速さ */
const DRY_RATE = 70;
/** しぶきが上がった後に遅く見せる時間と、噴かなかった理由を出す時間 [s] */
const SLOW_S = 1.8,
  MISS_S = 3;

export class Session {
  readonly g: Geyser;
  readonly log: EruptionLog;
  /** 地図の区分。区分が当てはまらない条件では null */
  readonly kind: Kind | null;
  /** 噴くまでの計算が済んだか */
  ready = false;
  /** 2 回めの噴出の記録。周期的に噴く条件だけ */
  sample: EruptionRecord | null = null;
  need: Need;
  /** 再生の速さ。0 なら自動 */
  speed = 0;
  /** いまの速さ（倍） */
  rate = 20;
  /** 噴き始める瞬間の場面の経過 [s]。場面の外では null */
  onset: number | null = null;
  /** しぶきが上がったのに噴かなかった理由 */
  miss = '';
  private readonly limit: number;
  /** 上限を掛ける前の自動の速さ */
  private pace = 20;
  private seen = 0;
  private triedAt = -1;
  private slow = 0;
  private missLeft = 0;
  private count = 0;

  /** offMap は、地図の区分が当てはまらない条件か */
  constructor(c: Conditions, offMap: boolean) {
    const r = regimeOf(c.inflow, c.heat);
    this.kind = offMap ? null : r.kind;
    this.g = new Geyser(c, { warm: this.kind === 'steam' ? undefined : 96 });
    this.log = new EruptionLog(offMap ? 8 : Math.max(8, (r.gap * 60) / 700));
    this.limit = (this.mayErupt ? (c.side ? 80 : 6) : 4) * HOUR;
    this.need = this.g.need();
  }

  private get mayErupt(): boolean {
    return this.kind === null || this.kind === 'geyser';
  }
  /** 周期的に噴くか */
  get erupts(): boolean {
    return this.sample !== null;
  }
  /** 直前に終わった噴出の記録 */
  get last(): EruptionRecord | null {
    return this.sample && (this.g.eruptions.at(this.g.erupting ? -2 : -1) ?? null);
  }
  /** 噴き始める瞬間の記録 */
  get start(): Onset | null {
    return this.g.eruptions.at(-1)?.onset ?? null;
  }
  get phase(): Phase {
    const { phase } = this.g;
    return !this.erupts && phase === 'steam' ? 'fill' : phase;
  }
  /** いま見せる縦穴の中 */
  get moment(): Moment {
    return this.onset !== null && this.start ? onsetMoment(this.g, this.start, this.onset) : this.g;
  }

  private advance(dt: number): void {
    this.g.step(dt);
    this.log.push(this.g);
  }

  /** 噴く少し前までの計算を ms ミリ秒ぶん進める。済んだら true */
  work(ms: number): boolean {
    const { g } = this,
      end = perfNow() + ms;
    while (!this.ready) {
      for (let i = 0; i < 8 && !this.ready; i++) this.prologue();
      if (perfNow() >= end) break;
    }
    if (this.ready) {
      this.seen = g.eruptions.length;
      this.triedAt = g.tried?.at ?? -1;
      this.need = g.need();
    }
    return this.ready;
  }
  private prologue(): void {
    const { g, sample } = this;
    if (!sample) {
      if (g.t < this.limit && !(this.mayErupt && g.eruptions.length > 1 && !g.erupting)) {
        this.advance(PROLOGUE_DT);
        return;
      }
      const second = g.eruptions[1];
      if (!second || g.erupting) {
        this.ready = true;
        return;
      }
      this.sample = second;
      this.log.fit(second.gap);
      return;
    }
    const to = sample.at + sample.gap - Math.min(LEAD, sample.gap * 0.25);
    if (g.t < to && !g.erupting && !g.firstSplashAt) this.advance(PROLOGUE_DT);
    else this.ready = true;
  }

  /**
   * 見た目の dt 秒ぶん進める。pause なら、噴き始める瞬間で時間を止めて場面を見せる。
   * slowOnset は、場面をゆっくり見せるか（解説を出しているとき）
   */
  play(dt: number, pause: boolean, slowOnset: boolean): void {
    if (this.onset !== null) {
      this.onset += dt * (slowOnset ? 1 : 2);
      if (this.onset > ONSET_S) this.onset = null;
      return;
    }
    const { g, phase } = this;
    this.advance(Math.max(0.001, dt * this.pick(phase, dt)));
    this.slow = Math.max(0, this.slow - dt);
    this.missLeft -= dt;
    if (this.missLeft < 0) this.miss = '';
    if (g.eruptions.length > this.seen) {
      this.seen = g.eruptions.length;
      this.miss = '';
      if (pause) this.onset = 0;
    } else if (g.tried && g.tried.at !== this.triedAt) {
      this.triedAt = g.tried.at;
      this.slow = SLOW_S;
      this.missLeft = MISS_S;
      this.miss = g.tried.need.ready < 1 ? 'まだ温まりが足りない' : '線より下がらなかった';
    }
    if (this.count++ % 4 === 0) this.need = g.need();
  }
  /** 速さを決める。遅くするときはすぐに、速くするときはゆっくり変える */
  private pick(phase: Phase, dt: number): number {
    if (this.speed) {
      this.pace = this.rate = this.speed;
      return this.speed;
    }
    const to = this.kind === 'steam' && !this.erupts ? DRY_RATE : AUTO[phase],
      most = this.slow > 0 ? 8 : phase === 'erupt' ? 9 : phase === 'steam' ? 45 : Infinity;
    this.pace += (to - this.pace) * Math.min(1, dt * (to < this.pace ? 6 : 1.2));
    this.rate = Math.min(this.pace, most);
    return this.rate;
  }

  /** 次に噴き始める瞬間まで進め、その場面を見せる。場面の途中なら、場面を終えて噴き上がらせる */
  skip(): void {
    const { g } = this;
    if (this.onset !== null) {
      this.onset = null;
      return;
    }
    while (g.erupting) this.advance(1);
    for (let i = 0; i < 60000 && !g.erupting; i++) this.advance(g.firstSplashAt ? 1 : PROLOGUE_DT);
    this.seen = g.eruptions.length;
    this.miss = '';
    if (g.erupting) this.onset = 0;
  }
}
