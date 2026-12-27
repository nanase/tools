/** 配線の発熱のページの図で共通の色・文字・目盛りの道具 */

import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';

export const COL = {
  ch1: '',
  ch2: '',
  ink: '',
  ink2: '',
  ink3: '',
  screen: '',
  grid: '',
  grid2: '',
  sink: '',
  warn: '',
  mono: 'monospace',
  sans: 'sans-serif',
};
export function readCols(root: Element): void {
  const v = cssVars(root);
  Object.assign(COL, {
    ch1: v('--ch1'),
    ch2: v('--ch2'),
    ink: v('--ink'),
    ink2: v('--ink-2'),
    ink3: v('--ink-3'),
    screen: v('--screen'),
    grid: v('--grid'),
    grid2: v('--grid-2'),
    sink: v('--screen-ink'),
    warn: v('--warn'),
    mono: v('--mono') || 'monospace',
    sans: v('--sans') || 'sans-serif',
  });
}
export type G = CanvasRenderingContext2D;
/** 温度の色（熱画像の配色）。0 = 気温、1 = 目盛りの上限 */
export const HEAT: [number, number[]][] = [
  [0, [40, 48, 110]],
  [0.22, [96, 40, 150]],
  [0.45, [190, 40, 90]],
  [0.68, [235, 100, 30]],
  [0.86, [250, 190, 40]],
  [1, [255, 246, 190]],
];
const HEAT_U = Float64Array.from(HEAT, ([u]) => u),
  HEAT_C = Float64Array.from(HEAT.flatMap(([, c]) => c)),
  one = new Uint8ClampedArray(3);
/** 温度の色を画素の列の at 番目から 3 つに書く。セルごとに呼ぶので配列を作らない */
export function heatTo(out: Uint8ClampedArray, at: number, u: number): void {
  const x = Math.max(0, Math.min(1, u));
  let k = 1;
  while (k < HEAT_U.length - 1 && x > HEAT_U[k]) k++;
  const a = HEAT_U[k - 1],
    f = (x - a) / (HEAT_U[k] - a),
    p = k * 3;
  for (let i = 0; i < 3; i++) out[at + i] = Math.round(HEAT_C[p - 3 + i] + (HEAT_C[p + i] - HEAT_C[p - 3 + i]) * f);
}
function heatRGB(u: number): number[] {
  heatTo(one, 0, u);
  return [...one];
}
export const heat = (u: number): string => `rgb(${heatRGB(u).join(',')})`;
export const font = (g: G, px: number, w = 500, mono = false) => {
  g.font = `${w} ${px}px ${mono ? COL.mono : COL.sans}`;
};
export function sizeCv(cv: HTMLCanvasElement): { g: G; w: number; h: number } {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = fitContext(cv, w, h, pixelRatio(Infinity)) as G;
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}
export function arrow(g: G, x0: number, y0: number, x1: number, y1: number, s = 6): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  const l = Math.hypot(x1 - x0, y1 - y0) || 1,
    ux = (x1 - x0) / l,
    uy = (y1 - y0) / l;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x1 - ux * s - uy * s * 0.6, y1 - uy * s + ux * s * 0.6);
  g.lineTo(x1 - ux * s + uy * s * 0.6, y1 - uy * s - ux * s * 0.6);
  g.closePath();
  g.fill();
}
/** 縁取りした文字（色の上でも読めるように） */
export function label(g: G, s: string, x: number, y: number, edge = COL.screen): void {
  g.strokeStyle = edge;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.strokeText(s, x, y);
  g.fillText(s, x, y);
}
/** 温度は 0.1 °C 刻み */
export const fmtC = (T: number): string => `${T.toFixed(1)} °C`;
/** 温度の色の目盛り（右端に縦）。文字と縁の色は、背景色がテーマで変わらない図だけが渡す */
export function colorbar(
  g: G,
  x: number,
  y: number,
  h: number,
  lo: number,
  hi: number,
  col = { ink: COL.sink, line: COL.grid2, edge: COL.screen },
  under = false,
): void {
  for (let k = 0; k < h; k++) {
    g.fillStyle = heat(1 - k / h);
    g.fillRect(x, y + k, 10, 1.2);
  }
  g.strokeStyle = col.line;
  g.lineWidth = 1;
  g.strokeRect(x + 0.5, y + 0.5, 10, h);
  font(g, 13, 500, true);
  g.fillStyle = col.ink;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  label(g, fmtC(hi), x - 4, y + 6, col.edge);
  if (under) label(g, fmtC(lo), x + 11, y + h + 13, col.edge);
  else label(g, fmtC(lo), x - 4, y + h - 6, col.edge);
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function dashLine(g: G, x0: number, x1: number, y: number, col: string): void {
  g.strokeStyle = col;
  g.setLineDash([5, 4]);
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x1, y);
  g.stroke();
  g.setLineDash([]);
}

export const lenText = (m: number): string =>
  m < 1e-3
    ? `${Number((m * 1e6).toPrecision(3))} µm`
    : m < 0.01
      ? `${Number((m * 1e3).toPrecision(3))} mm`
      : m < 1
        ? `${Number((m * 100).toPrecision(3))} cm`
        : `${Number(m.toPrecision(3))} m`;
