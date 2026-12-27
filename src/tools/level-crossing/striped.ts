import { mix, type V3 } from './math';
import type { Col, Mesh } from './mesh';

export const YEL = '#edb71c',
  BLK = '#1d1f21';
/** 縞の丸棒。p から q へ、1 本ごとに色を替える */
export function striped(
  m: Mesh,
  p: V3,
  q: V3,
  r0: number,
  r1: number,
  step: number,
  a: Col = YEL,
  b: Col = BLK,
  n = 10,
): void {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]),
    k = Math.max(1, Math.round(L / step)),
    at = (t: number): V3 => [mix(p[0], q[0], t), mix(p[1], q[1], t), mix(p[2], q[2], t)];
  for (let i = 0; i < k; i++)
    m.rod(
      at(i / k),
      at((i + 1) / k),
      mix(r0, r1, i / k),
      i % 2 ? b : a,
      n,
      mix(r0, r1, (i + 1) / k),
      i === 0 || i === k - 1,
    );
}
