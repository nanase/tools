/** ボール式のマウスの中の部品。長さは mm */
import { type P3, Solid } from '@lib/gfx/solid';
import { BALL } from './ball';
import { plate, rod, sphere } from './shape';

/** 横の動きを拾うローラーの x と、縦の動きを拾うローラーの z */
export const ROLLER = { x: 12.8, z: -8.8 } as const;
/** ローラーの高さ。ボールの中心と同じ */
export const ROLLER_Y = BALL.c[1];
/** 回転ディスクの、ローラーの軸に沿った位置 */
export const DISC = -21;
/** すき間の中央の半径 */
export const SLIT = 6.8;

/** すき間のある円板。軸は z で、中心は原点 */
function slotted(): Solid {
  const o = new Solid(),
    n = BALL.slots * 2,
    h = 0.35,
    p = (r: number, a: number, z: number): P3 => [r * Math.cos(a), r * Math.sin(a), z];
  const ring = (r0: number, r1: number, open: boolean): void => {
    for (let k = 0; k < n; k++) {
      if (open && k % 2) continue;
      const a = ((k - 0.5) / n) * 2 * Math.PI,
        b = ((k + 0.5) / n) * 2 * Math.PI;
      o.quad(p(r0, a, h), p(r1, a, h), p(r1, b, h), p(r0, b, h));
      o.quad(p(r0, b, -h), p(r1, b, -h), p(r1, a, -h), p(r0, a, -h));
      o.quad(p(r1, a, -h), p(r1, b, -h), p(r1, b, h), p(r1, a, h));
      o.quad(p(r0, a, h), p(r0, b, h), p(r0, b, -h), p(r0, a, -h));
      if (!open) continue;
      o.quad(p(r0, a, -h), p(r1, a, -h), p(r1, a, h), p(r0, a, h));
      o.quad(p(r0, b, h), p(r1, b, h), p(r1, b, -h), p(r0, b, -h));
    }
  };
  ring(1, 5.4, false);
  ring(5.4, 8.2, true);
  ring(8.2, 9, false);
  return o;
}

export const mechanic = () => ({
  ball: sphere(BALL.r, 72).d,
  roller: rod(
    2,
    [0, 0, 0],
    [
      [-24, 0],
      [-24, 1],
      [-6, 1],
      [-6, BALL.roll],
      [6, BALL.roll],
      [6, 1],
      [9, 1],
      [9, 0],
    ],
    28,
  ).d,
  disc: slotted().d,
  /** ボールをほかの 2 本へ押し付けるローラー */
  press: rod(
    2,
    [0, 0, 0],
    [
      [-3, 0],
      [-3, 2.4],
      [3, 2.4],
      [3, 0],
    ],
    28,
  ).d,
  /** LED と受光素子。円板をはさんで向かい合う */
  led: rod(
    2,
    [0, 0, 0],
    [
      [-4.2, 0],
      [-4.2, 1.5],
      [1, 1.5],
      [2, 1.1],
      [2.5, 0],
    ],
    24,
  ).d,
  eye: new Solid().box(-1.9, 1.9, -2.2, 2.2, -1.2, 1.2).d,
  holder: new Solid().box(-2.6, 2.6, -16, -2.4, -1.3, 1.3).d,
  bbase: plate(0.5, 2.4, [0, 4, 9.4, 9.4]).d,
  bpcb: new Solid().box(-22, 22, 3, 4.2, -50, -33).d,
});
/** 左右のボタンのスイッチ。光学式とボール式の両方で使う */
export const switches = (): number[] =>
  [-12, 12].flatMap((x) => new Solid().box(x - 3, x + 3, 8.2, 15, -46, -33).box(x - 1, x + 1, 15, 16.2, -44, -42).d);
