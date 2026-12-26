/**
 * 人と車を乗せた台が両岸を行き来する橋（ビスカヤ橋）の動き。openness は台の位置で、0 が左の岸、1 が右の岸。
 * 船が来ると台は岸で待ち、船は桁の下を通る
 */
import { ease } from './math';
import { type Mover, Sim, type Spec } from './sim';

export interface FerrySpec extends Spec {
  /** 岸に着いた台の中心までの距離と、台の長さの半分 */
  dock: number;
  half: number;
  /** 渡る長さ [s] */
  ride: number;
  /** 1 つの車線に乗せる車の数と、人の数 */
  seats: number;
  heads: number;
}
/** 着いてから、扉を閉め始めるまでの短い方の長さ [s] */
const STAY = 7;
const DOOR = 1.6;

export class Ferry extends Sim {
  declare readonly spec: FerrySpec;
  /** 台が着いている岸。渡る間は、向かう岸 */
  bank: 1 | -1 = -1;
  private stage: 'load' | 'shut' | 'ride' | 'open' = 'load';
  private clock = 0;
  private from = 0;
  /** 台に乗っている人と車の、台の中での位置 */
  private readonly seat = new Map<Mover, number>();

  constructor(spec: FerrySpec) {
    super(spec);
    for (let i = 0; i < 1600; i++) {
      this.traffic(0.1);
      this.shuttle(0.1);
    }
  }
  protected override settle(): void {}

  /** 台の中心の x */
  get x(): number {
    return (this.openness * 2 - 1) * this.spec.dock;
  }
  /** 渡っている間か */
  get riding(): boolean {
    return this.stage === 'ride';
  }
  /** 扉の閉まり具合 0〜1 */
  get doors(): number {
    return this.gate;
  }
  override remain(): number {
    return 0;
  }
  /** 渡っている間に、台に乗っていないのに台の道の上にいる数（0 でなければ誤り） */
  stray(): number {
    const edge = this.spec.gate;
    return this.movers.filter((m) => !this.seat.has(m) && Math.abs(m.s) - m.len / 2 < edge - 0.5).length;
  }

  /** 台の中の席の位置。前から詰める */
  private place(m: Mover, n: number): number {
    const front = this.spec.half - 1.2 - m.len / 2;
    return front - n * (this.spec.lanes[m.lane].kind === 'car' ? m.len + 1.1 : 1.15);
  }
  protected override traffic(dt: number): void {
    const { spec, bank, stage } = this;
    spec.lanes.forEach((l, li) => {
      /* 台が岸にいて扉が開いていて、これから渡る向きか */
      const boarding = stage === 'load' && l.dir === -bank,
        room = l.kind === 'car' ? spec.seats : spec.heads,
        own = this.movers.filter((m) => m.lane === li).sort((a, b) => b.s - a.s);
      let ahead: Mover | null = null,
        aboard = own.filter((m) => this.seat.has(m)).length;
      for (const m of own) {
        const was = this.seat.get(m);
        if (was !== undefined && l.dir === -bank) {
          /* 席まで進む */
          const goal = -spec.dock + was;
          if (stage !== 'ride') this.drive(m, Math.min(this.cruise(m), this.cap(m, goal - m.s)), dt);
          ahead = m;
          continue;
        }
        if (was !== undefined) {
          if (stage === 'ride') continue;
          if (stage !== 'load') continue;
          this.seat.delete(m);
        }
        let lim = this.cruise(m);
        const before = m.s + m.len / 2 <= -spec.stop + 0.1;
        if (before) {
          if (boarding && this.clock < STAY - 1.5 && aboard < room && this.phase === 'free' && this.empty()) {
            if (-spec.stop - m.s - m.len / 2 < 0.6 && (!ahead || this.gapTo(m, ahead) > 0)) {
              this.seat.set(m, this.place(m, aboard));
              aboard++;
              ahead = m;
              continue;
            }
          }
          lim = Math.min(lim, this.cap(m, -spec.stop - m.s - m.len / 2 - 0.15));
        }
        if (ahead) lim = Math.min(lim, this.cap(m, this.gapTo(m, ahead)) + ahead.v * 0.6);
        this.drive(m, lim, dt);
        ahead = m;
      }
      this.arrive(li, own[own.length - 1], dt);
    });
    this.movers = this.movers.filter((m) => m.s < spec.reach);
  }
  /** 着いた人と車が、台から降り終えたか */
  private empty(): boolean {
    return !this.movers.some(
      (m) => this.spec.lanes[m.lane].dir === this.bank && m.s > 0 && m.s - m.len / 2 < this.spec.gate + 0.6,
    );
  }
  /** 乗った人と車が、みな席に着いたか */
  private settled(): boolean {
    for (const [m, s] of this.seat) if (Math.abs(m.s - (s - this.spec.dock)) > 0.25) return false;
    return true;
  }
  private shuttle(dt: number): void {
    const { spec } = this;
    this.clock += dt;
    const next = (s: Ferry['stage']): void => {
      this.stage = s;
      this.clock = 0;
    };
    switch (this.stage) {
      case 'load':
        this.gate = 0;
        if (!this.empty()) this.clock = Math.min(this.clock, 0.5);
        /* 船が来たら、乗った人と車を乗せたまま岸で待つ */
        if (this.phase === 'free' && this.clock > STAY && this.settled()) next('shut');
        break;
      case 'shut':
        this.gate = ease(this.clock / DOOR);
        if (this.clock > DOOR + 0.6 && this.phase === 'free') {
          this.from = this.openness;
          this.bank = this.bank > 0 ? -1 : 1;
          next('ride');
        }
        break;
      case 'ride': {
        const to = this.bank > 0 ? 1 : 0,
          old = this.x;
        this.openness = this.from + (to - this.from) * ease(this.clock / spec.ride);
        const d = this.x - old;
        for (const m of this.seat.keys()) m.s += d * spec.lanes[m.lane].dir;
        if (this.clock >= spec.ride) next('open');
        break;
      }
      case 'open':
        this.gate = 1 - ease(this.clock / DOOR);
        if (this.clock > DOOR) next('load');
        break;
    }
  }
  override get ready(): boolean {
    return !this.boat && this.phase === 'free';
  }
  override step(dt: number): void {
    super.step(dt);
    this.shuttle(dt);
  }
  /** 船が来ると warn、台が岸に着くまで clear、船が通る間 pass、通り過ぎると lift */
  protected override turn(): void {
    const { t } = this;
    switch (this.phase) {
      case 'free':
        if (this.seen()) this.go('warn');
        break;
      case 'warn':
        if (t > 2.2) this.go('clear');
        break;
      case 'clear':
        if (t >= this.clearMin && this.stage !== 'ride') this.go('pass');
        break;
      case 'pass':
        if (this.gone() > this.spec.half + 6) this.go('lift');
        break;
      case 'lift':
        if (t > 2) this.go('free');
        break;
    }
  }
}
