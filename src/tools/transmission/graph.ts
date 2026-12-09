/** 変速機のページの図: 回転数のグラフ */

import { type Colors, prep, text } from './fig';
import { clamp, SPEC } from './model';

/* ============ 回転数のグラフ ============ */
/** グラフの 1 点: 時刻・クランク・ドラム・メインシャフトの回転数 */
export interface GPt {
  t: number;
  rpm: number;
  drpm: number;
  mrpm: number;
}
interface GraphOpt {
  ymax?: number;
  t0?: number;
  t1?: number;
  span?: number;
  cursor?: number;
  bounds?: (number | null)[];
}
export function drawGraph(cv: HTMLCanvasElement, hist: readonly GPt[], C: Colors, o: GraphOpt = {}): void {
  const { ctx, W, H } = prep(cv);
  const L = 44,
    R = W - 8,
    T = 8,
    B = H - 22,
    ymax = o.ymax ?? 8000;
  ctx.fillStyle = C.screen;
  ctx.fillRect(L, T, R - L, B - T);
  const t1 = o.t1 ?? (hist.length ? hist[hist.length - 1].t : 0),
    t0 = o.t0 ?? t1 - (o.span ?? 6);
  const xOf = (t: number) => L + ((R - L) * (t - t0)) / (t1 - t0),
    yOf = (v: number) => B - ((B - T) * clamp(v, 0, ymax)) / ymax;
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = 1;
  for (let v = 0; v <= ymax; v += 2000) {
    ctx.beginPath();
    ctx.moveTo(L, yOf(v));
    ctx.lineTo(R, yOf(v));
    ctx.stroke();
    text(ctx, `${v / 1000}k`, L - 6, yOf(v), { size: 11, align: 'right', mono: true, C, col: C.ink3, halo: false });
  }
  const sp = t1 - t0,
    step = sp > 12 ? 2 : sp > 5 ? 1 : sp > 1.6 ? 0.5 : sp > 0.8 ? 0.2 : 0.1;
  for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) {
    ctx.beginPath();
    ctx.moveTo(xOf(t), T);
    ctx.lineTo(xOf(t), B);
    ctx.stroke();
    text(ctx, `${+t.toFixed(1)} s`, xOf(t), B + 11, {
      size: 11,
      align: 'center',
      mono: true,
      C,
      col: C.ink3,
      halo: false,
    });
  }
  const vis = hist.filter((h) => h.t >= t0 - 0.05 && h.t <= t1 + 0.05);
  ctx.fillStyle = C.slip;
  ctx.globalAlpha = 0.18;
  for (const h of vis)
    if (h.rpm > SPEC.cfIn && h.rpm - h.drpm > 30) ctx.fillRect(xOf(h.t) - 1, yOf(h.rpm), 2.5, yOf(h.drpm) - yOf(h.rpm));
  ctx.globalAlpha = 1;
  const line = (key: (h: GPt) => number, col: string, dash?: number[]) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.setLineDash(dash ?? []);
    ctx.beginPath();
    vis.forEach((h, i) => {
      if (i) ctx.lineTo(xOf(h.t), yOf(key(h)));
      else ctx.moveTo(xOf(h.t), yOf(key(h)));
    });
    ctx.stroke();
    ctx.setLineDash([]);
  };
  line((h) => h.mrpm * SPEC.p, C.ink2, [5, 4]);
  line((h) => h.drpm, C.ch2);
  line((h) => h.rpm, C.ch1);
  if (o.cursor != null) {
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xOf(o.cursor), T);
    ctx.lineTo(xOf(o.cursor), B);
    ctx.stroke();
  }
  if (o.bounds) {
    ctx.strokeStyle = C.grid2;
    ctx.setLineDash([2, 3]);
    for (const b of o.bounds)
      if (b != null && b > t0) {
        ctx.beginPath();
        ctx.moveTo(xOf(b), T);
        ctx.lineTo(xOf(b), B);
        ctx.stroke();
      }
    ctx.setLineDash([]);
  }
}
