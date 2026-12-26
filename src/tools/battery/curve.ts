/** 放電曲線。いまの条件でこのあと進む線を細く、通ってきた跡を太く引き、起電力との差を塗る */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import { DROP_COLOR, topOf } from './meters';
import { text } from './world';

export interface Mark {
  /** 使った割合・端子の電圧 */
  d: number;
  v: number;
}
export interface Graph {
  plan: readonly { d: number; v: number; e: number }[];
  trail: readonly Mark[];
  now: Mark & { e: number };
}
const LEFT = 34;
const RIGHT = 14;
/** 横の位置から、使った割合を求める */
export const usedAt = (x: number, w: number): number => Math.max(0, Math.min(1, (x - LEFT) / (w - LEFT - RIGHT)));
export function drawCurve(cv: HTMLCanvasElement, o: Graph): void {
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  const g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  if (!g) return;
  const c = cssVars();
  const ink = c('--screen-ink');
  const [top, bottom] = [10, h - 20];
  const max = topOf(o.plan[0].e);
  const X = (d: number): number => LEFT + Math.min(1, d) * (w - LEFT - RIGHT);
  const Y = (v: number): number => bottom - (Math.min(max, v) / max) * (bottom - top);
  const line = (ps: readonly { d: number; v: number }[]): void => {
    g.beginPath();
    for (const p of ps) g.lineTo(X(p.d), Y(p.v));
    g.stroke();
  };
  g.clearRect(0, 0, w, h);
  g.lineWidth = 1;
  g.strokeStyle = c('--grid');
  const step = max > 3 ? 2 : 1;
  for (let v = 0; v <= max; v += step) {
    line([
      { d: 0, v },
      { d: 1, v },
    ]);
    text(g, String(v), LEFT - 8, Y(v), { px: 12, color: ink, align: 'right', weight: 400 });
  }
  text(g, 'V', 4, Y(max) + 2, { px: 12, color: ink, align: 'left', weight: 400 });
  for (const [d, s, align] of [
    [0, '100 %', 'left'],
    [0.5, '50 %', 'center'],
    [1, '0 %', 'right'],
  ] as const)
    text(g, s, X(d), h - 8, { px: 12, color: ink, align, weight: 400 });
  /* 起電力との差 */
  g.fillStyle = DROP_COLOR;
  g.globalAlpha = 0.28;
  g.beginPath();
  for (const p of o.plan) g.lineTo(X(p.d), Y(p.e));
  for (const p of [...o.plan].reverse()) g.lineTo(X(p.d), Y(p.v));
  g.fill();
  g.globalAlpha = 1;
  g.strokeStyle = ink;
  g.lineWidth = 1.3;
  line(o.plan);
  const blue = `color-mix(in srgb, #3a8fbd 88%, ${c('--ink')})`;
  g.strokeStyle = blue;
  g.lineWidth = 3;
  g.lineJoin = 'round';
  line([...o.trail, o.now]);
  const [x, y] = [X(o.now.d), Y(o.now.v)];
  g.strokeStyle = ink;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x, top);
  g.lineTo(x, bottom);
  g.stroke();
  g.fillStyle = blue;
  g.beginPath();
  g.arc(x, y, 6, 0, 7);
  g.fill();
  g.strokeStyle = c('--screen');
  g.lineWidth = 2;
  g.stroke();
}
