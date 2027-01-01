/** ボール式の計算。ボールの回転が 2 本のローラーと回転ディスクに伝わり、受光素子が 2 つの信号を出す */
import { type M4, mul } from '@lib/gfx/solid';
import { ident, spin } from './matrix';

export const BALL = {
  /** ボールの半径 [mm] */
  r: 11,
  /** ボールの中心 [mm] */
  c: [0, 11, 4],
  /** ローラーの半径 [mm] */
  roll: 1.8,
  /** 回転ディスクのすき間の数 */
  slots: 36,
} as const;
const TAU = 2 * Math.PI;
/** 1 カウントで動く長さ [mm]。1 すき間を 4 つに数える */
const COUNT_MM = (TAU * BALL.roll) / BALL.slots / 4;

/** ディスクの角度 u から q ピッチずれた位置に、すき間があるか */
function open(u: number, q: number): boolean {
  const p = (u / TAU) * BALL.slots + q,
    f = p - Math.floor(p);
  return f > 0.25 && f < 0.75;
}
/** 光が通る真上の位置で、A 相と B 相の受光素子に光が届くか。2 つは 1/4 ピッチずれて並ぶ */
export function lit(angle: number): readonly [boolean, boolean] {
  const u = Math.PI / 2 - angle;
  return [open(u, 0), open(u, 0.25)];
}

/** 信号の記録の長さ */
export const HISTORY = 150;
/** 横 A・横 B・縦 A・縦 B */
export type Signal = readonly [boolean, boolean, boolean, boolean];

export class Ball {
  /** ボールの向き */
  rot: M4 = ident();
  /** 横と縦のローラーの角度 [rad]。軸は横が +z、縦が +x で、ボールと接する所が同じ向きに動く */
  ax = 0;
  az = 0;
  /** 記録した信号。古い順 */
  readonly signals: Signal[] = Array.from({ length: HISTORY }, () => [true, false, true, false]);

  /** マウスを (dx, dz) [mm] 動かす。ディスクが 1/8 ピッチ動くごとに信号を記録する */
  roll(dx: number, dz: number): void {
    if (Math.abs(dx) + Math.abs(dz) <= 1e-4) return;
    const pitches = (Math.max(Math.abs(dx), Math.abs(dz)) / BALL.roll / TAU) * BALL.slots,
      n = Math.min(60, Math.max(1, Math.ceil(pitches * 8)));
    for (let i = 0; i < n; i++) {
      this.turn(dx / n, dz / n);
      this.signals.push([...lit(this.ax), ...lit(this.az)]);
      if (this.signals.length > HISTORY) this.signals.shift();
    }
  }
  private turn(dx: number, dz: number): void {
    this.rot = mul(mul(spin(2, -dx / BALL.r), spin(0, dz / BALL.r)), this.rot);
    this.ax += dx / BALL.roll;
    this.az -= dz / BALL.roll;
  }
  /** カウント数。右と奥を正とする */
  get counts(): readonly [number, number] {
    const n = (a: number): number => Math.round((a * BALL.roll) / COUNT_MM) + 0;
    return [n(this.ax), n(this.az)];
  }
}
