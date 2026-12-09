/** 配線の発熱のページの図: 経路（曲げた線）と、その空気の場 */

import { random } from '@lib/num/rng';
import { COL, colorbar, fmtC, font, heat, label, lenText, sizeCv } from './paint';
import { PATH_H } from './params';
import { type Particle, paintField, particles } from './particles';
import { airField, type Src } from './plume';
import { pathPlumes, type WireSim } from './sim';
import type { Ctx } from './types';
import type { Path } from './wire';

export const pathBox = (w: number, h: number): { x0: number; y0: number; s: number } => {
  const s = Math.min(w - 40, (h - 28) / PATH_H);
  return { x0: Math.max(8, (w - 30 - s) / 2), y0: 10, s };
};
/** 経路の空気の場。同じ時刻・同じ記録の間は使い回す */
let airCache: { key: string; grid: Float32Array; pl: Src[] } = { key: '', grid: new Float32Array(0), pl: [] };
export function drawPath(
  cv: HTMLCanvasElement,
  s: WireSim | null,
  c: Ctx | null,
  o: { d: number; ends: 'sink' | 'free'; scale: number; air: boolean },
  ctrl: [number, number][],
  drag: { k: number; path: Path } | null,
  parts: Particle[],
): void {
  const { g, w, h } = sizeCv(cv),
    B = pathBox(w, h),
    P = (x: number, y: number): [number, number] => [B.x0 + x * B.s, B.y0 + y * B.s],
    sc = o.scale;
  g.strokeStyle = COL.grid;
  g.lineWidth = 1;
  g.strokeRect(B.x0 + 0.5, B.y0 + 0.5, B.s - 1, PATH_H * B.s - 1);
  const lw = Math.max(5, Math.min(16, o.d * 12));
  const live = !drag && s && c && s.path;
  if (live && o.air && s.path) {
    const key = `${s.times.length}:${c.i}:${s.len}:${sc}`,
      nx = 90,
      ny = 50;
    if (airCache.key !== key) {
      const pl = pathPlumes(s.path, s.L, s.dx, c.Ta, c.T),
        grid = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++)
        for (let k = 0; k < nx; k++)
          grid[j * nx + k] = airField(pl, ((k + 0.5) / nx) * sc, ((j + 0.5) / ny) * PATH_H * sc)[0];
      airCache = { key, grid, pl };
    }
    const A = airCache,
      path = s.path;
    paintField(g, { x: B.x0, y: B.y0, w: B.s, h: PATH_H * B.s }, nx, ny, (k, j) => A.grid[j * nx + k], c.top - c.Ta);
    particles(
      g,
      parts,
      110,
      () => {
        const p = path.pts[Math.floor(random() * path.pts.length)];
        return { x: p[0] + (random() - 0.5) * 0.002, y: -p[1] };
      },
      (x, y) => [0, Math.max(0.01, airField(A.pl, x, -y)[1])],
      (x, y) => P(x / sc, -y / sc),
      (p) => -p.y > 0 && p.x > 0 && p.x < sc,
      c.dt,
    );
  }
  const pts = drag
    ? drag.path.pts.map(([x, y]) => P(x, y))
    : s?.path
      ? s.path.pts.map(([x, y]) => P(x / sc, y / sc))
      : [];
  g.lineCap = 'round';
  const cutI = !drag && s && c && s.cut !== null && s.tMelt !== null && c.pt >= s.tMelt ? s.cut : -1;
  for (let i = 0; i < pts.length - 1; i++) {
    if (i === cutI) continue;
    g.strokeStyle = live && c ? heat((c.T[i] - c.Ta) / (c.top - c.Ta)) : COL.sink;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(...pts[i]);
    g.lineTo(...pts[i + 1]);
    g.stroke();
  }
  g.lineCap = 'butt';
  if (cutI >= 0) {
    const [ax, ay] = pts[cutI],
      [bx, by] = pts[cutI + 1];
    font(g, 15, 700);
    g.fillStyle = COL.warn;
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    label(g, '溶断', (ax + bx) / 2, Math.min(ay, by) - lw);
  }
  g.fillStyle = o.ends === 'sink' ? COL.sink : COL.screen;
  g.strokeStyle = COL.sink;
  g.lineWidth = 1.4;
  for (const [x, y] of [P(...ctrl[0]), P(...ctrl[ctrl.length - 1])]) {
    g.fillRect(x - 8, y - 8, 16, 16);
    g.strokeRect(x - 8, y - 8, 16, 16);
  }
  ctrl.forEach((p, k) => {
    if (k === 0 || k === ctrl.length - 1) return;
    const [x, y] = P(...p);
    g.fillStyle = COL.screen;
    g.strokeStyle = drag?.k === k ? COL.ink : COL.ink3;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, 5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  });
  if (live && c && s) {
    let im = 0;
    for (let i = 1; i < c.T.length; i++) if (c.T[i] > c.T[im]) im = i;
    const [x, y] = pts[im];
    g.strokeStyle = COL.ink;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, lw / 2 + 4, 0, Math.PI * 2);
    g.stroke();
    font(g, 15, 700, true);
    g.fillStyle = COL.ink;
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    label(g, fmtC(c.T[im]), x, y - lw / 2 - 8);
    font(g, 13, 500, true);
    g.fillStyle = COL.sink;
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillText(`幅 ${lenText(sc)}・長さ ${lenText(s.len)}`, B.x0 + 4, B.y0 + PATH_H * B.s + 4);
    colorbar(g, w - 18, 16, h - 50, c.Ta, c.top);
  }
}
/** 経路の図の画面座標 → 制御点の座標（図の幅を 1） */
export function pathCoord(cv: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const r = cv.getBoundingClientRect(),
    B = pathBox(r.width, r.height);
  return [(clientX - r.left - B.x0) / B.s, (clientY - r.top - B.y0) / B.s];
}
