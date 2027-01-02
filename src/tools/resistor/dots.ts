/** らせん状の皮膜を進む電流の粒 */
import { GAP } from '@lib/circuit/board/segments';
import type { View } from '@lib/circuit/board/view';
import type { G } from '@lib/circuit/carrier';
import { type Film, route } from './model';
import { at3 } from './scene';
import type { Rod } from './shapes';

/** 電流の粒 [軸の位置, 巻いた角度] の並び。moved は通った電荷 × 1 C で進む長さ */
function along(f: Film, moved: number): [number, number][] {
  const ps = route(f),
    at = [0];
  for (let i = 1; i < ps.length; i++)
    at.push(at[i - 1] + Math.hypot(ps[i][0] - ps[i - 1][0], f.R * (ps[i][1] - ps[i - 1][1])));
  const len = at[at.length - 1],
    n = Math.max(1, Math.round(len / GAP)),
    gap = len / n,
    ph = ((moved % gap) + gap) % gap,
    out: [number, number][] = [];
  let k = 1;
  for (let j = 0; j < n; j++) {
    const s = ph + j * gap;
    while (k < at.length - 1 && at[k] < s) k++;
    const u = (s - at[k - 1]) / (at[k] - at[k - 1] || 1);
    out.push([ps[k - 1][0] + (ps[k][0] - ps[k - 1][0]) * u, ps[k - 1][1] + (ps[k][1] - ps[k - 1][1]) * u]);
  }
  return out;
}
function dot(g: G, x: number, y: number, r: number): void {
  g.fillStyle = '#1d1600';
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.fillStyle = '#ffd84a';
  g.beginPath();
  g.arc(x, y, r * 0.74, 0, 7);
  g.fill();
}
/** 立体図の皮膜の、手前を向いた面にある粒を描く。open は見えている角度の範囲 */
export function rodDots(
  g: G,
  v: View,
  w: number,
  { o }: Rod,
  f: Film,
  moved: number,
  open: readonly [number, number],
): void {
  const r = (3 * v.k * w) / (2 * v.f.hw);
  for (const [x, a] of along(f, moved)) {
    const [c, s] = [Math.cos(a), Math.sin(a)],
      /* −π〜π にそろえた角度 */
      b = ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    if (v.d[1] * c + v.d[2] * s < 0.12) continue;
    if (b < open[0] + 0.1 || b > open[1] - 0.1) continue;
    dot(g, ...at3(v, w, o[0] + x, o[1] + f.R * c, o[2] + f.R * s), r);
  }
}
