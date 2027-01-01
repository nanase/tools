/** 右端が今の波形。点とその説明を重ねられる */
import { text } from '@lib/circuit/carrier';
import { inkOf, line, type Open, type P, rule, within } from '@lib/circuit/charts';
import { minus } from '@lib/num/format';
import { niceStep } from '@lib/plot/axis';
import type { Chart } from './scene';

export function wave(o: Open, q: Chart): void {
  const { g, w, h, c } = o,
    ink = { ...inkOf(o), px: 12.5 },
    [l, r, t, b] = [58, w - 12, 14, h - 26],
    [lo, hi] = q.range,
    Y = (v: number): number => b - ((v - lo) / (hi - lo)) * (b - t),
    X = (a: number): number => r - ((q.now - a) / q.span) * (r - l),
    /* 横線は 4 本前後。範囲の端が目盛りの倍数のときに、丸めの誤差で 1 段粗くしない */
    d = niceStep(((hi - lo) / 4) * 0.999),
    first = Math.ceil(lo / d - 1e-6),
    last = Math.floor(hi / d + 1e-6);
  for (let k = first; k <= last; k++) {
    const v = Number((k * d).toPrecision(6));
    rule(o, l, Y(v), r, Y(v), c(v ? '--grid' : '--grid-2'));
    text(g, minus(String(v)) + (k === last ? ` ${q.unit}` : ''), l - 7, Y(v), { ...ink, align: 'right' });
  }
  for (let k = Math.ceil((q.now - q.span) / q.tick); k * q.tick <= q.now; k++) {
    const x = X(k * q.tick);
    if (x > l) rule(o, x, t, x, b, c('--grid'));
  }
  text(g, `1 目盛り ${q.tickText}`, r, h - 10, { ...ink, align: 'right' });
  within(o, l, 0, r - l, h, () => {
    for (const s of q.traces)
      line(
        o,
        s.hist.map((p): P => [X(p[0]), Y(p[1])]),
        c(s.color),
        s.color === '--ink-3' ? 2 : 3,
      );
    if (q.mark && X(q.mark.t) > l) spot(o, X(q.mark.t), Y(q.mark.v), b, r, q.mark.s);
  });
}
/** 点 (x, y) と、下の端 b への点線、説明 s。r は図の右の端 */
function spot(o: Open, x: number, y: number, b: number, r: number, s: string): void {
  const { g, c } = o,
    left = x > r - 130;
  g.setLineDash([4, 4]);
  rule(o, x, y, x, b, c('--screen-ink'), 1.4);
  g.setLineDash([]);
  g.beginPath();
  g.arc(x, y, 5.5, 0, 7);
  g.fillStyle = c('--ink');
  g.fill();
  g.strokeStyle = c('--screen');
  g.lineWidth = 2;
  g.stroke();
  /* 上のほうの点では下に、下のほうの点では上に書く */
  text(g, s, x + (left ? -10 : 10), y + (y < (b + 14) / 2 ? 16 : -14), {
    px: 13,
    weight: 700,
    color: c('--ink'),
    align: left ? 'right' : 'left',
    halo: c('--screen'),
  });
}
