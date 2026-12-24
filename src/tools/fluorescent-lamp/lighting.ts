/** 点灯の進み。計算してある回路の記録を、見やすい速さでたどる */
import { at, type Phase, type Run, solve, wrap } from './circuit';
import type { Wear } from './wear';

/** 高い電圧が出る前後の、ゆっくり見せる時間 [s] */
const BEFORE = 0.0014,
  AFTER = 0.0035;
/** 高い電圧を見せてから、管を光らせるまでの時間 [s] */
const HOLD = 0.0022;
/** ゆっくり見せるときの速さ。点灯管の放電と予熱は、それぞれ約 5 秒かけて説明を読めるようにする */
const PACE = { glow: 0.15, heat: 0.28, kick: 0.0015, after: 1, failing: 0.6 };
/** 値 v を目標へ近づける。rate が大きいほど速い */
const ease = (v: number, to: number, rate: number, dt: number): number => v + (to - v) * (1 - Math.exp(-dt * rate));

export class Lighting {
  on = true;
  slow = true;
  wear: Wear = 'new';
  run: Run = solve('new');
  /** 記録の中の時刻 [s] */
  t = 0;
  /** 図に出す、放電の強さ・電極の熱さ・接点の火花 */
  lit = 0;
  heat = 0;
  spark = 0;
  /** 今の段。電源を切っている間は null */
  phase: Phase | null = 'glow';
  private readonly runs = new Map<Wear, Run>([['new', this.run]]);

  /** 今の時刻の、記録の番号 */
  get j(): number {
    return at(this.run, this.t);
  }
  /** 最初に高い電圧が出る時刻。出ない管では Infinity */
  private get kick(): number {
    return this.run.kicks[0] ?? Number.POSITIVE_INFINITY;
  }
  /** 切れかけの管が 1 回目に点いた後の、点いては消える間 */
  get flickers(): boolean {
    return this.on && this.wear === 'failing' && this.t > this.kick + AFTER;
  }
  power(on: boolean): void {
    this.on = on;
    this.t = 0;
    this.phase = this.phaseNow();
  }
  /** 管を替えて、点いている所から見せる */
  setWear(w: Wear): void {
    this.wear = w;
    let run = this.runs.get(w);
    if (!run) {
      run = solve(w);
      this.runs.set(w, run);
    }
    this.run = run;
    this.on = true;
    this.spark = 0;
    this.t = (this.run.marks.find((m) => m.p === 'run')?.t0 ?? 0) + 0.02;
    this.phase = null;
    this.phase = this.phaseNow();
  }
  /** 段 p の初めへ移る。その段がなければ false */
  jump(p: Phase): boolean {
    const m = this.run.marks.find((q) => q.p === p);
    if (!m) return false;
    this.on = true;
    this.t = p === 'kick' ? m.t0 - 0.0004 : p === 'run' ? m.t0 + 0.05 : m.t0;
    this.lit = p === 'run' ? 1 : 0;
    this.heat = this.run.heat[this.j];
    this.phase = p === 'kick' ? 'heat' : p;
    return true;
  }
  /** 光と熱を、今の時刻の値にそろえる */
  settle(): void {
    this.lit = +this.shining();
    this.heat = this.on ? this.run.heat[this.j] : 0;
    this.phase = this.phaseNow();
  }
  /** 実際の時間 dt [s] だけ図を進める */
  advance(dt: number): void {
    if (this.on) this.move(dt);
    const lit = this.shining();
    this.lit = ease(this.lit, +lit, this.wear === 'failing' ? 18 : lit ? 9 : 6, dt);
    this.heat = ease(this.heat, this.on ? this.run.heat[this.j] : 0, this.on ? 14 : 2.4, dt);
    this.spark = this.sparkNow();
    this.phase = this.phaseNow();
  }
  private move(dt: number): void {
    const k = this.kick,
      { t, slow } = this,
      failing = this.wear === 'failing',
      near = t > k - BEFORE - 1e-4 && t < k + AFTER;
    this.t += dt * (slow ? (near ? PACE.kick : t < k ? this.early() : failing ? PACE.failing : PACE.after) : 1);
    if (failing) this.t = wrap(this.run, this.t);
    /* 1 コマで高い電圧の数ミリ秒を飛び越えないように、手前で止めてから細かく進める */
    if (slow && t < k - BEFORE && this.t > k - BEFORE) this.t = k - BEFORE;
  }
  /** 1 回目に高い電圧が出る前の速さ */
  private early(): number {
    return this.run.closed[this.j] ? PACE.heat : PACE.glow;
  }
  private shining(): boolean {
    const k = this.kick;
    return this.on && !!this.run.lit[this.j] && !(this.slow && this.t > k && this.t < k + HOLD);
  }
  private sparkNow(): number {
    const { t } = this;
    if (!this.on || t < this.kick) return 0;
    const last = this.run.kicks.findLast((q) => q <= t) ?? this.kick;
    return Math.exp((last - t) / (this.slow && last === this.kick ? 0.0016 : 0.06));
  }
  private phaseNow(): Phase | null {
    if (!this.on) return null;
    const { t, run, wear } = this,
      m = run.marks.find((q) => t >= q.t0 && t < q.t1);
    if (!m) return wear === 'cut' ? 'open' : 'run';
    /* 切れかけの管が一瞬だけ光るときは、説明を替えない */
    const flash = m.p === 'kick' || (m.p === 'run' && m.t1 - m.t0 < 0.3);
    if (wear === 'failing' && t > this.kick + 0.05 && flash) return this.phase === 'heat' ? 'heat' : 'glow';
    return m.p;
  }
}
