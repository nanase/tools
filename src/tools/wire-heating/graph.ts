/** 配線の発熱のページのグラフ: 線に沿った温度と、温度の時間変化 */

import { mix } from '@lib/gfx/color';
import { type Box, COL, dashLine, font, type G, sizeCv } from './paint';
import { type TMap, timeTicks, tOf, uOf } from './time';
import type { Ctx } from './types';

const ticks = (a: number, b: number, n: number): number[] => {
  const st = 10 ** Math.floor(Math.log10((b - a) / n)),
    m = ([1, 2, 5, 10].find((q) => (b - a) / (q * st) <= n) ?? 10) * st,
    r: number[] = [];
  for (let v = Math.ceil(a / m) * m; v <= b + 1e-9; v += m) r.push(Number(v.toPrecision(6)));
  return r;
};
/** グラフの枠線と目盛り。X・Y は値から画面への変換 */
export function axes(
  g: G,
  box: Box,
  xa: number,
  xb: number,
  ya: number,
  yb: number,
  xf: (v: number) => string,
  xu: string,
  yu: string,
  xt?: [number, string][],
) {
  const X = (v: number) => box.x + ((v - xa) / (xb - xa)) * box.w,
    Y = (v: number) => box.y + box.h - ((v - ya) / (yb - ya)) * box.h;
  g.strokeStyle = COL.grid;
  g.lineWidth = 1;
  font(g, 13, 500, true);
  g.fillStyle = COL.sink;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  for (const v of ticks(ya, yb, 4)) {
    g.beginPath();
    g.moveTo(box.x, Y(v));
    g.lineTo(box.x + box.w, Y(v));
    g.stroke();
    g.fillText(String(Math.round(v)), box.x - 5, Y(v));
  }
  g.textAlign = 'center';
  g.textBaseline = 'top';
  for (const [v, s] of xt ??
    ticks(xa, xb, Math.max(2, Math.floor(box.w / 80))).map((v) => [v, xf(v)] as [number, string])) {
    g.beginPath();
    g.moveTo(X(v), box.y);
    g.lineTo(X(v), box.y + box.h);
    g.stroke();
    /* 右端の目盛りは枠線からはみ出さないよう右に寄せる */
    g.textAlign = X(v) > box.x + box.w - 18 ? 'right' : 'center';
    if (s) g.fillText(s, Math.min(X(v), box.x + box.w), box.y + box.h + 4);
  }
  font(g, 12, 500);
  g.fillStyle = COL.ink3;
  g.textAlign = 'right';
  g.textBaseline = 'bottom';
  g.fillText(xu, box.x + box.w, box.y + box.h + 34);
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.fillText(yu, box.x + 4, box.y + 2);
  return { X, Y };
}

export function limits(g: G, box: Box, Y: (v: number) => number, c: Ctx): void {
  font(g, 12, 500);
  g.textAlign = 'right';
  g.textBaseline = 'bottom';
  for (const [v, n] of c.limits)
    if (v <= c.top * 1.08) {
      const y = Y(v);
      dashLine(g, box.x, box.x + box.w, y, COL.warn);
      g.fillStyle = COL.warn;
      g.fillText(n, box.x + box.w - 2, y - 2);
    }
}
/** 線に沿った温度。xs は位置（cm か m）、xu はその単位 */
export function drawProf(cv: HTMLCanvasElement, c: Ctx, xs: number[], xu: string): void {
  const { g, w, h } = sizeCv(cv),
    box = { x: 44, y: 10, w: w - 56, h: h - 48 },
    len = xs[xs.length - 1];
  const { X, Y } = axes(
    g,
    box,
    0,
    len,
    c.Ta,
    c.top + (c.top - c.Ta) * 0.08,
    (v) => String(Number(v.toPrecision(3))),
    xu,
    '°C',
  );
  limits(g, box, Y, c);
  g.strokeStyle = COL.ch1;
  g.lineWidth = 2.2;
  g.beginPath();
  c.T.forEach((v, i) => {
    if (i) g.lineTo(X(xs[i]), Y(v));
    else g.moveTo(X(xs[i]), Y(v));
  });
  g.stroke();
}
/** 時間の変化。最高（ch1）と平均（灰）。pulse があればその間を塗る */
export function drawTime(
  cv: HTMLCanvasElement,
  c: Ctx,
  times: number[],
  frames: Float32Array[],
  idx: Int32Array | null,
  on: number | null,
  melt: number | null,
): void {
  const { g, w, h } = sizeCv(cv),
    box = { x: 44, y: 10, w: w - 56, h: h - 48 };
  const { X: XU, Y } = axes(
    g,
    box,
    0,
    1,
    c.Ta,
    c.topAll + (c.topAll - c.Ta) * 0.08,
    () => '',
    '通電からの時間',
    '°C',
    timeTicks(c.gm, box.w),
  );
  const X = (t: number) => XU(uOf(c.gm, t));
  limits(g, box, Y, { ...c, top: c.topAll });
  /* 電流が流れている間を塗る */
  const tOn = Math.min(on ?? Number.POSITIVE_INFINITY, c.gm.te);
  g.fillStyle = mix(COL.screen, COL.ch1, 0.12);
  g.fillRect(X(0), box.y, X(tOn) - X(0), box.h);
  if (melt !== null && melt <= c.gm.te) {
    const xm = X(melt);
    g.strokeStyle = COL.warn;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(xm, box.y);
    g.lineTo(xm, box.y + box.h);
    g.stroke();
    font(g, 12, 700);
    g.fillStyle = COL.warn;
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillText('溶断', xm + 3, box.y + 16);
  }
  const stat = (f: Float32Array, max: boolean) => {
    let m = max ? Number.NEGATIVE_INFINITY : 0;
    if (idx) {
      for (const k of idx) m = max ? Math.max(m, f[k]) : m + f[k];
      return max ? m : m / idx.length;
    }
    for (const v of f) m = max ? Math.max(m, v) : m + v;
    return max ? m : m / f.length;
  };
  for (const [max, col, lw] of [
    [false, COL.ink2, 1.6],
    [true, COL.ch1, 2.2],
  ] as const) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    frames.forEach((f, i) => {
      const x = X(times[i]),
        y = Y(stat(f, max));
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.stroke();
  }
  const x = X(Math.min(c.pt, c.gm.te));
  g.strokeStyle = COL.ink;
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(x, box.y);
  g.lineTo(x, box.y + box.h);
  g.stroke();
}
/** グラフの x [px] から時刻 */
export const timeAt = (cv: HTMLCanvasElement, clientX: number, tm: TMap): number => {
  const r = cv.getBoundingClientRect();
  return tOf(tm, (clientX - r.left - 44) / (r.width - 56));
};
