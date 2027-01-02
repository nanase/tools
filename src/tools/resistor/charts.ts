/** 右端が今の波形と、2 つの量の関係のグラフ */
import { text } from '@lib/circuit/carrier';
import { inkOf, line, type Open, type P, point, rule, within } from '@lib/circuit/charts';
import { minus } from '@lib/num/format';
import { niceStep } from '@lib/plot/axis';
import type { Chart, Curve, Level, Wave } from './scene';

/** lo〜hi の、きりのよい目盛り。n はおよその数 */
const marks = (lo: number, hi: number, n: number): number[] => {
  const d = niceStep(((hi - lo) / n) * 0.999),
    out: number[] = [];
  for (let k = Math.ceil(lo / d - 1e-6); k <= Math.floor(hi / d + 1e-6); k++) out.push(Number((k * d).toPrecision(6)));
  return out;
};
/** 図の端から軸まで [px] */
const PAD = { l: 58, r: 12, t: 14 };
/** 横の点線と名前 */
function level(o: Open, [v, s, under]: Level, Y: (v: number) => number, l: number, r: number, left = false): void {
  const { g, c } = o;
  g.setLineDash([5, 5]);
  rule(o, l, Y(v), r, Y(v), c('--screen-ink'), 1.4);
  g.setLineDash([]);
  text(g, s, left ? l + 6 : r - 4, Y(v) + (under ? 13 : -11), {
    px: 12.5,
    weight: 600,
    color: c('--ink'),
    align: left ? 'left' : 'right',
    halo: c('--screen'),
  });
}
function wave(o: Open, q: Wave): void {
  const { g, w, h, c } = o,
    ink = { ...inkOf(o), px: 12.5 },
    [l, r, t, b] = [PAD.l, w - PAD.r, PAD.t, h - 26],
    [lo, hi] = q.range,
    Y = (v: number): number => b - ((v - lo) / (hi - lo)) * (b - t),
    X = (a: number): number => r - ((q.now - a) / q.span) * (r - l),
    vs = marks(lo, hi, 4);
  vs.forEach((v, k) => {
    rule(o, l, Y(v), r, Y(v), c(v ? '--grid' : '--grid-2'));
    text(g, minus(String(v)) + (k === vs.length - 1 ? ` ${q.unit}` : ''), l - 7, Y(v), { ...ink, align: 'right' });
  });
  for (let k = Math.ceil((q.now - q.span) / q.tick); k * q.tick <= q.now; k++) {
    const x = X(k * q.tick);
    if (x > l) rule(o, x, t, x, b, c('--grid'));
  }
  text(g, `1 目盛り ${q.tickText}`, r, h - 10, { ...ink, align: 'right' });
  if (q.rule) level(o, q.rule, Y, l, r, true);
  within(o, l, 0, r - l, h, () => {
    for (const s of q.traces)
      line(
        o,
        s.hist.map((p): P => [X(p[0]), Y(p[1])]),
        c(s.color),
        s.color === '--ink-3' ? 2 : 3,
      );
  });
}
function curve(o: Open, q: Curve): void {
  const { g, w, h, c } = o,
    ink = { ...inkOf(o), px: 12.5 },
    [l, r, t, b] = [PAD.l, w - PAD.r - 14, PAD.t, h - 26],
    X = (v: number): number => l + ((v - q.x[0]) / (q.x[1] - q.x[0])) * (r - l),
    Y = (v: number): number => b - ((v - q.y[0]) / (q.y[1] - q.y[0])) * (b - t),
    vs = marks(...q.y, 4),
    us = marks(...q.x, 5);
  vs.forEach((v, k) => {
    rule(o, l, Y(v), r, Y(v), c(v ? '--grid' : '--grid-2'));
    text(g, minus(String(v)) + (k === vs.length - 1 ? ` ${q.yu}` : ''), l - 7, Y(v), { ...ink, align: 'right' });
  });
  us.forEach((v, k) => {
    rule(o, X(v), t, X(v), b, c(v ? '--grid' : '--grid-2'));
    const last = k === us.length - 1;
    /* 単位の付いた右端の値と重なる値は省く */
    if (!last && X(us[us.length - 1]) - X(v) < 62) return;
    text(g, minus(String(v)) + (last ? ` ${q.xu}` : ''), last ? r + 12 : X(v), h - 10, {
      ...ink,
      align: last ? 'right' : 'center',
    });
  });
  if (q.rule) level(o, q.rule, Y, l, r);
  within(o, l, t - 8, r - l + 8, b - t + 16, () => {
    line(
      o,
      q.pts.map((p): P => [X(p[0]), Y(p[1])]),
      c('--ch1'),
      3,
    );
  });
  point(o, X(q.dot[0]), Y(Math.min(q.dot[1], q.y[1])));
}
export const draw = (o: Open, q: Chart): void => (q.kind === 'wave' ? wave(o, q) : curve(o, q));
