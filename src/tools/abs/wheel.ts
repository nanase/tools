import { FULL } from './road';

/** 1 輪ぶんの車輪と、ABS の圧力の増減。力は輪荷重で割って、摩擦係数と同じ物差しで表す */
export const G = 9.81;
/** 車輪の回しにくさ: 輪荷重の質量 ÷（慣性モーメント ÷ 半径²） */
const SPIN = 34;
/** 踏み込んだときに圧力が上がる速さ、ABS が緩める速さと、上げ直す速さ（素早く・ゆっくり） [1/s] */
const RISE = 9;
const DUMP = 14;
const FAST = 9;
const SLOW = 1.5;
/** これより遅ければ ABS を休む [m/s] */
export const QUIT = 1.4;
export type Phase = 'up' | 'hold' | 'down';

export class Wheel {
  /** 車輪の外周の速さ [m/s] */
  w: number;
  /** ブレーキの強さ（圧力） */
  p = 0;
  phase: Phase = 'up';
  /** 圧力を緩めた回数 */
  count = 0;
  /** 直前に緩め始めた圧力 */
  private last = 0;
  private wait = 0;
  constructor(
    v: number,
    public abs: boolean,
    /** この上のすべりで緩め始める */
    private readonly limit = 0.2,
  ) {
    this.w = v;
  }
  slip(v: number): number {
    return v < 0.05 ? (this.w > 0.02 ? 0 : 1) : Math.min(1, Math.max(0, 1 - this.w / v));
  }
  /** ペダルの圧力 pedal のもとで、制御を dt 進める。grip は今の摩擦 */
  control(v: number, dt: number, pedal: number, grip: number): void {
    const goal = pedal * FULL;
    if (!this.abs || v < QUIT) {
      this.phase = goal >= this.p ? 'up' : 'down';
      this.p = goal > this.p ? Math.min(goal, this.p + RISE * dt) : Math.max(goal, this.p - DUMP * dt);
      return;
    }
    const s = this.slip(v),
      turn = SPIN * G * (grip - this.p);
    this.wait -= dt;
    if (this.phase === 'up') {
      if (turn < -5 - 20 * Math.min(1, this.p) ? s > this.limit * 0.7 : s > this.limit * 1.7) {
        this.phase = 'down';
        this.last = this.p;
        this.count++;
      } else {
        /* 前に滑り出した圧力の手前まで素早く、その先はゆっくり上げる */
        const near = this.last ? this.last * 0.88 : 9;
        this.p = Math.min(
          goal,
          this.p + (this.p < near ? FAST * Math.min(1, near) : SLOW * Math.max(0.2, this.last)) * dt,
        );
      }
    } else if (this.phase === 'down') {
      this.p = Math.max(0, this.p - DUMP * Math.max(0.08, this.last) * dt);
      if ((this.p < this.last * 0.68 && turn > 6 * Math.min(1, this.last)) || this.p < this.last * 0.35) {
        this.phase = 'hold';
        this.wait = 0.015;
      }
    } else if (this.wait < 0) {
      if (s < this.limit * 0.42) this.phase = 'up';
      else if (this.wait < -0.05 && turn < 1.5) {
        /* 回転が戻ってこない。深く滑っていればさらに緩め、浅ければまた上げる */
        this.phase = s > this.limit ? 'down' : 'up';
        if (this.phase === 'down') this.last = this.p;
      }
    }
  }
  spin(v: number, dt: number, grip: number): void {
    const brake = this.p,
      next = this.w + SPIN * G * (grip - brake) * dt;
    this.w = Math.min(v, Math.max(0, next));
  }
}
