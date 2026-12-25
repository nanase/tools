/** 選んだ板を横から見た図。下に共鳴管と空気の揺れ、支える節を描く */
import { fitContext } from '@lib/gfx/canvas';
import { nodes } from './bar';
import type { Bar } from './kinds';
import { bendOf, depthAt, drawHold, drawMallet, drawPlank } from './plank';
import type { Mallet, Partial } from './tone';

export interface View {
  bar: Bar;
  /** もとの板。作り替えていれば、輪郭を破線で重ねる */
  was: Bar;
  /** 叩く位置（−1〜1） */
  u: number;
  mallet: Mallet;
  ps: readonly Partial[];
  tube: boolean;
  /** 上から留めるピンで支えるか */
  pin: boolean;
  /** 叩いてからの時間 [s]。揺らさないときは負 */
  age: number;
}
/** 図の左右の余白と、板の長さの上限 [px] */
const PAD = 44,
  LONG = 560;
/** 板の上の面の高さ [px] */
const TOP = 78;
/** 図の中で 1 つ目の振動が 1 秒に揺れる回数と、2 つ目・3 つ目の速さの比。見分けられるように遅くする */
const SLOW = 1.1,
  PACE = [1, 2.6, 4.7];
/** 長さの縮尺 [px/m] */
const scaleOf = (w: number, bar: Bar, was: Bar): number => Math.min(w - PAD, LONG) / Math.max(bar.L, was.L);
/** 図の横の位置 px を、板の上の位置 u にする */
export const placeOf = (w: number, px: number, bar: Bar, was: Bar): number =>
  Math.max(-0.98, Math.min(0.98, (2 * (px - w / 2)) / (bar.L * scaleOf(w, bar, was))));

export function drawClose(cv: HTMLCanvasElement, w: number, h: number, dpr: number, v: View): void {
  const c = fitContext(cv, w, h, dpr);
  if (!c) return;
  c.clearRect(0, 0, w, h);
  const css = getComputedStyle(cv),
    ink = css.getPropertyValue('--ink'),
    ink2 = css.getPropertyValue('--ink-2'),
    { bar, was } = v,
    sx = scaleOf(w, bar, was),
    sy = Math.min(sx * 1.35, 46 / bar.h0),
    W = bar.L * sx,
    x = w / 2,
    H = bar.h0 * sy,
    on = v.age >= 0,
    fade = (p: Partial): number => Math.exp((-6.9 * v.age) / Math.max(1.2, p.t60 * 1.4)),
    ph = v.age * 2 * Math.PI * SLOW,
    top = v.ps.slice(0, 3),
    big = Math.max(...top.map((p) => Math.abs(p.a)), 1e-9),
    a = top.map((p, i) => (on ? (p.a / big) * fade(p) * Math.cos(ph * PACE[i]) * (i ? 0.75 : 1) : 0)),
    ws = bar.modes.slice(0, 3).map((m) => m.w),
    bend = bendOf(ws, a, 17 / Math.max(...ws[0].map(Math.abs))),
    nd = nodes(ws[0]);
  if (v.tube) tube(c, x, bar.b * 0.4 * sx, TOP + H + 20, h - 10, on ? fade(v.ps[0]) * Math.cos(ph) : 0, ink2);
  drawPlank(c, { mat: bar.mat.id, x, y: TOP, sx, sy, L: bar.L, h0: bar.h0, h: bar.h, bend, deep: 11, dpr });
  if (bar !== was) ghost(c, was, x, sx, sy, ink);
  c.font = `600 12px ${css.getPropertyValue('--sans') || 'sans-serif'}`;
  c.textAlign = 'center';
  for (const u of nd) {
    const px = x + (u * W) / 2;
    drawHold(c, v.pin, px, TOP - bend(u), depthAt(bar.h, u) * sy, 3.6);
    c.lineWidth = 1.2;
    c.strokeStyle = ink2;
    c.setLineDash([3, 3]);
    c.beginPath();
    c.moveTo(px, TOP + H + 6);
    c.lineTo(px, TOP + H + 30);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = ink;
    c.fillText('節', px, TOP + H + 46);
  }
  const lift = on ? Math.min(30, 120 * Math.max(0, v.age - 0.02)) : 26,
    r = Math.min(19, Math.max(9, v.mallet.r * sx * 0.62));
  drawMallet(
    c,
    x + (v.u * W) / 2,
    TOP - 5 - (on && v.age < 0.05 ? bend(v.u) : 0) - lift,
    r,
    v.mallet,
    v.u > 0.2 ? 2.5 : 0.62,
    90,
  );
}
/** 共鳴管と、中の空気の揺れ。k は揺れの今の向きと大きさ（−1〜1） */
function tube(c: CanvasRenderingContext2D, x: number, r: number, y0: number, y1: number, k: number, ink: string): void {
  const N = 26,
    d = (y1 - y0) / N;
  for (let i = 0; i < N; i++) {
    const s = k * Math.sin((Math.PI / 2) * (i / N + 0.02)),
      al = Math.min(0.85, Math.abs(s));
    c.fillStyle = s > 0 ? `rgb(232 106 40/${al})` : `rgb(38 128 222/${al})`;
    c.fillRect(x - r, y0 + i * d, 2 * r, d + 0.7);
  }
  c.strokeStyle = ink;
  c.lineWidth = 3;
  c.lineCap = 'butt';
  c.beginPath();
  c.moveTo(x - r, y0);
  c.lineTo(x - r, y1);
  c.lineTo(x + r, y1);
  c.lineTo(x + r, y0);
  c.stroke();
}
/** もとの板の輪郭 */
function ghost(c: CanvasRenderingContext2D, b: Bar, x: number, sx: number, sy: number, ink: string): void {
  const n = 48,
    W = b.L * sx,
    px = (i: number): number => x + W * (i / n - 0.5);
  c.beginPath();
  c.moveTo(px(0), TOP);
  c.lineTo(px(n), TOP);
  for (let i = n; i >= 0; i--) c.lineTo(px(i), TOP + depthAt(b.h, (2 * i) / n - 1) * sy);
  c.closePath();
  c.setLineDash([5, 4]);
  c.lineWidth = 1.2;
  c.strokeStyle = ink;
  c.stroke();
  c.setLineDash([]);
}
