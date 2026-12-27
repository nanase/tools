/** 地図と断面のグラフで共通の部分: 図の範囲・横軸の数・点線 */
import { cellOf, tickValues } from './axis';
import { ink, ink2, mono, sans } from './colors';
import { AXES, type Key } from './params';

const PAD = { l: 58, r: 14, t: 14, b: 48 };
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const areaOf = (w: number, h: number): Area => ({
  x: PAD.l,
  y: PAD.t,
  w: w - PAD.l - PAD.r,
  h: h - PAD.t - PAD.b,
});
export const title = (k: Key): string => `${AXES[k][0]} [${AXES[k][1]}]`;
export function drawXAxis(g: CanvasRenderingContext2D, a: Area, k: Key, list: readonly number[]): void {
  g.fillStyle = ink2();
  g.textAlign = 'center';
  g.textBaseline = 'top';
  g.font = mono(11);
  for (const v of tickValues(k, list))
    g.fillText(String(v), a.x + ((cellOf(k, list, v) + 0.5) * a.w) / list.length, a.y + a.h + 7);
  g.textBaseline = 'alphabetic';
  g.font = sans(12);
  g.fillText(title(k), a.x + a.w / 2, a.y + a.h + PAD.b - 9);
}
export function dotted(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  g.strokeStyle = ink();
  g.lineWidth = 1;
  g.setLineDash([3, 4]);
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  g.setLineDash([]);
}
