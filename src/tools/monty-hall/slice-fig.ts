/** 地図の点線に沿った勝率のグラフ。線は理論値、小さな点は乱数で試した結果、大きな点は舞台での勝率 */
import { clearedSurface } from '@lib/gfx/wave-canvas';
import { cellOf } from './axis';
import { grid as gridColor, ink, ink2, mono, side } from './colors';
import type { Tally } from './game';
import type { Grid } from './grid';
import type { Values } from './params';
import { areaOf, dotted, drawXAxis } from './plot';

export function drawSlice(cv: HTMLCanvasElement, grid: Grid, v: Values, exact: boolean, stage: Tally): void {
  const s = clearedSurface(cv);
  if (!s) return;
  const { g } = s,
    a = areaOf(s.w, s.h),
    { row, cut, cutValues: list } = grid,
    X = (i: number): number => a.x + ((i + 0.5) * a.w) / list.length,
    Y = (p: number): number => a.y + a.h - p * a.h,
    now = X(cellOf(cut, list, v[cut])),
    dot = (x: number, p: number, r: number): void => {
      g.beginPath();
      g.arc(x, Y(p), r, 0, 7);
      g.fill();
    };
  g.font = mono(11);
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.strokeStyle = gridColor();
  g.fillStyle = ink2();
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= 4; i++) {
    g.moveTo(a.x, Y(i / 4));
    g.lineTo(a.x + a.w, Y(i / 4));
    g.fillText(`${i * 25}%`, a.x - 7, Y(i / 4));
  }
  g.stroke();
  const shown = now <= a.x + a.w;
  if (shown) dotted(g, now, a.y, now, a.y + a.h);
  for (const k of ['stay', 'swap'] as const) {
    g.strokeStyle = g.fillStyle = side(k);
    g.lineWidth = 2;
    g.beginPath();
    row.forEach((c, i) => {
      if (c.ok) g[row[i - 1]?.ok ? 'lineTo' : 'moveTo'](X(i), Y(c.o[k]));
    });
    g.stroke();
    if (!exact)
      row.forEach((c, i) => {
        if (c.ok && c.t.n) dot(X(i), c.t[k] / c.t.n, row.length > 40 ? 2.4 : 3.6);
      });
  }
  if (shown && stage.n)
    for (const k of ['stay', 'swap'] as const) {
      g.fillStyle = side(k);
      g.strokeStyle = ink();
      g.lineWidth = 2;
      dot(now, stage[k] / stage.n, 6.5);
      g.stroke();
    }
  drawXAxis(g, a, cut, list);
}
