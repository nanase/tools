/** アームの形と動き。長さは cm。X は右、Y は上、Z は手前 */
import type { V } from './mat';

/** ターンテーブルの中心と、盤面の高さ */
export const C: V = [-5.2, 0, 0];
export const TOP = 9.35;
/** 盤の半径 */
export const DISC_R = 15.1;
/** アームの長さと、支点の位置・高さ */
export const ARM = 23,
  PIVOT: V = [C[0] + 17.2, 0, -12.6],
  PIVOT_Y = 11.6;
const SPAN = Math.hypot(PIVOT[0] - C[0], PIVOT[2] - C[2]);

/** 針先が中心から r の所に来るときの、アームの向き [rad] */
export function armAngle(r: number): number {
  const base = Math.atan2(C[2] - PIVOT[2], C[0] - PIVOT[0]),
    a = Math.acos(Math.max(-1, Math.min(1, (SPAN * SPAN + ARM * ARM - r * r) / (2 * SPAN * ARM))));
  return base - a;
}
/** 盤面の高さでの、針先の位置 */
export const tipAt = (r: number): V => {
  const a = armAngle(r);
  return [PIVOT[0] + ARM * Math.cos(a), TOP, PIVOT[2] + ARM * Math.sin(a)];
};

/** 針を戻す所・溝の始まり・ここより外なら盤の外・手で動かせる最も内側 [cm] */
export const REST = 17.9,
  START = 14.6,
  EDGE = 14.8,
  INNER = 6.2;
/** 横へ動く速さ [cm/s] と、下りる速さ [1/s] */
const SWING = 5.5,
  FALL = 1.7;

/** 値を目標へなめらかに近づける。k が大きいほど速い */
export const ease = (v: number, to: number, k: number, dt: number): number => v + (to - v) * (1 - Math.exp(-dt * k));

export class Arm {
  /** 針先の、中心からの距離 */
  r = REST;
  /** 上がり具合。0 で盤に触れ、1 で上がりきる */
  lift = 0.35;
  private goal: number | null = null;
  private next: 'drop' | 'rest' | null = null;

  /** 針が盤の上にあるか */
  get over(): boolean {
    return this.r < EDGE;
  }
  get dropping(): boolean {
    return this.next === 'drop';
  }
  /** 動いている途中か */
  get busy(): boolean {
    return this.goal !== null;
  }
  /** r の所まで動かして下ろす */
  drop(r: number): void {
    this.goal = r;
    this.next = 'drop';
  }
  /** 戻す */
  rest(): void {
    this.goal = REST;
    this.next = 'rest';
  }
  /** その場に上げておく */
  hold(): void {
    this.goal = this.next = null;
  }
  /** 上がっている間の 1 コマ。溝の用意（ready）ができるまでは下ろさずに待つ。盤に触れたら、その半径を返す */
  step(dt: number, ready: boolean): number | null {
    const { goal } = this;
    if (goal !== null && Math.abs(goal - this.r) > 0.01) {
      this.lift = ease(this.lift, 1, 10, dt);
      if (this.lift > 0.7) this.r += Math.sign(goal - this.r) * Math.min(Math.abs(goal - this.r), dt * SWING);
      return null;
    }
    if (goal !== null && this.next === 'drop') {
      if (!ready) {
        this.lift = ease(this.lift, 1, 10, dt);
        return null;
      }
      this.lift = Math.max(0, this.lift - dt * FALL);
      if (this.lift > 0) return null;
      this.hold();
      return goal;
    }
    if (goal !== null && this.lift < 0.36) this.hold();
    this.lift = ease(this.lift, this.over ? 1 : 0.35, 10, dt);
    return null;
  }
}
