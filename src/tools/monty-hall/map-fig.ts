/** 条件の地図の絵。変えるほうが有利な条件を青、変えないほうが有利な条件を橙で塗る */
import { parseHex } from '@lib/gfx/color';
import { clearedSurface } from '@lib/gfx/wave-canvas';
import { cellOf, tickValues } from './axis';
import { grid as gridColor, ink, ink2, inset, mono, sans, side, surface } from './colors';
import { border, type Grid, gap, strength } from './grid';
import { KEYS, type Key, PRESETS, type Values } from './params';
import { type Area, areaOf, dotted, drawXAxis, title } from './plot';

/** 今の条件の点の半径 [px] */
const DOT = 7.5;

export interface MapView {
  kx: Key;
  ky: Key;
  /** 今の条件 */
  v: Values;
  /** 理論値で塗る */
  exact: boolean;
}
/** 今の条件の点の位置 [px] */
export function spotOf(a: Area, grid: Grid, { kx, ky, v }: MapView): { x: number; y: number } {
  return {
    x: a.x + ((cellOf(kx, grid.xs, v[kx]) + 0.5) * a.w) / grid.xs.length,
    y: a.y + a.h - ((cellOf(ky, grid.ys, v[ky]) + 0.5) * a.h) / grid.ys.length,
  };
}

export function drawMap(cv: HTMLCanvasElement, grid: Grid, view: MapView): void {
  const s = clearedSurface(cv);
  if (!s) return;
  const { g } = s,
    a = areaOf(s.w, s.h),
    { kx, ky } = view;
  drawCells(g, a, grid, view.exact);
  drawBorder(g, a, grid);
  drawXAxis(g, a, kx, grid.xs);
  drawYAxis(g, a, ky, grid.ys);
  const p = spotOf(a, grid, view),
    inX = p.x >= a.x && p.x <= a.x + a.w,
    inY = p.y >= a.y && p.y <= a.y + a.h;
  /* 断面のグラフに出している条件の並び */
  if (grid.cut === kx) {
    if (inY) dotted(g, a.x, p.y, a.x + a.w, p.y);
  } else if (inX) dotted(g, p.x, a.y, p.x, a.y + a.h);
  drawNames(g, a, grid, view);
  if (!inX || !inY) return;
  g.fillStyle = surface();
  g.strokeStyle = ink();
  g.lineWidth = 3;
  g.beginPath();
  g.arc(p.x, p.y, DOT, 0, 7);
  g.fill();
  g.stroke();
}

function drawCells(g: CanvasRenderingContext2D, a: Area, grid: Grid, exact: boolean): void {
  const nx = grid.xs.length,
    w = a.w / nx,
    h = a.h / grid.ys.length,
    [stay, same, swap] = (['stay', 'same', 'swap'] as const).map((k) => parseHex(side(k)) ?? [0, 0, 0]),
    blank = inset();
  g.strokeStyle = gridColor('-2');
  g.lineWidth = 1;
  grid.cells.forEach((c, i) => {
    const x = a.x + (i % nx) * w,
      y = a.y + a.h - (Math.floor(i / nx) + 1) * h,
      d = gap(c, exact);
    if (d === null) g.fillStyle = blank;
    else {
      const to = d > 0 ? swap : stay,
        k = strength(c, d, exact);
      g.fillStyle = `rgb(${same.map((m, j) => Math.round(m + (to[j] - m) * k)).join(' ')})`;
    }
    g.fillRect(x, y, w + 0.5, h + 0.5);
    if (c.ok) return;
    g.beginPath();
    g.moveTo(x + w * 0.3, y + h * 0.7);
    g.lineTo(x + w * 0.7, y + h * 0.3);
    g.stroke();
  });
}
function drawBorder(g: CanvasRenderingContext2D, a: Area, grid: Grid): void {
  const nx = grid.xs.length,
    ny = grid.ys.length;
  g.strokeStyle = ink();
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.beginPath();
  for (const [p, q] of border(grid.cells, nx, ny)) {
    g.moveTo(a.x + ((p[0] + 0.5) * a.w) / nx, a.y + a.h - ((p[1] + 0.5) * a.h) / ny);
    g.lineTo(a.x + ((q[0] + 0.5) * a.w) / nx, a.y + a.h - ((q[1] + 0.5) * a.h) / ny);
  }
  g.stroke();
}
function drawYAxis(g: CanvasRenderingContext2D, a: Area, k: Key, list: readonly number[]): void {
  g.fillStyle = ink2();
  g.font = mono(11);
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  for (const v of tickValues(k, list))
    g.fillText(String(v), a.x - 7, a.y + a.h - ((cellOf(k, list, v) + 0.5) * a.h) / list.length);
  g.save();
  g.translate(13, a.y + a.h / 2);
  g.rotate(-Math.PI / 2);
  g.textAlign = 'center';
  g.font = sans(12);
  g.fillText(title(k), 0, 0);
  g.restore();
}
/** 名前のある条件のうち、軸でない項目が今と同じもの。名前が重なるときは点だけにする */
function drawNames(g: CanvasRenderingContext2D, a: Area, grid: Grid, view: MapView): void {
  const { kx, ky, v } = view,
    used: { l: number; r: number; y: number }[] = [];
  g.font = sans(12, 600);
  for (const q of PRESETS) {
    if (KEYS.some((k) => k !== kx && k !== ky && q.v[k] !== v[k])) continue;
    const p = spotOf(a, grid, { ...view, v: q.v });
    if (p.x < a.x || p.x > a.x + a.w || p.y < a.y || p.y > a.y + a.h) continue;
    g.fillStyle = ink();
    g.beginPath();
    g.arc(p.x, p.y, 3.5, 0, 7);
    g.fill();
    const w = g.measureText(q.short).width,
      l = p.x > a.x + a.w * 0.55 ? p.x - 14 - w : p.x + 14,
      y = Math.min(a.y + a.h - 12, Math.max(a.y + 12, p.y));
    if (used.some((u) => Math.abs(u.y - y) < 22 && l - 8 < u.r && l + w + 8 > u.l)) continue;
    used.push({ l, r: l + w, y });
    g.fillStyle = surface();
    g.globalAlpha = 0.86;
    g.beginPath();
    g.roundRect(l - 5, y - 10, w + 10, 20, 5);
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = ink();
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(q.short, l, y + 0.5);
  }
}
