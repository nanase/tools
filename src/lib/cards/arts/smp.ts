import { fx, P, r1, TAU } from '../draw';

export const loop = 4;

/*
 * 標本化定理: 同じ標本の点を通る速い波（原音）と遅い波（復元した波）。
 * 位相が進むと遅い波が大きく滑り、点は上下するだけ。1 周 4 秒を 12 コマ/秒で描く
 */
export function art(t: number): string {
  const th = (TAU * Math.floor(t * 12 + 1e-9)) / 48,
    dx = 8,
    y = (v: number) => 24 - 17 * v,
    fast = (x: number) => y(Math.sin((TAU * 1.125 * (x - 4)) / dx + th)),
    slow = (x: number) => y(Math.sin((TAU * 0.125 * (x - 4)) / dx + th));
  let st = '';
  for (let n = 0; n < 15; n++) {
    const x = 4 + n * dx,
      v = slow(x);
    st += `${P('c t', `M${x} 24V${r1(v)}`)}<circle class="c" cx="${x}" cy="${r1(v)}" r="0.9"/>`;
  }
  return P('b t', fx(fast, 4, 116, 240)) + P('a', fx(slow, 4, 116, 120)) + st;
}
