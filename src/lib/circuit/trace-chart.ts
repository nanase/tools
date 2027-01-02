/** 右端が現在の波形を、線を重ねて描くグラフ。目盛りの幅は値の範囲から決め、点とその説明を 1 つ重ねられる */
import { minus } from '@lib/num/format';
import { niceStep } from '@lib/plot/axis';
import { text } from './carrier';
import { inkOf, line, type Open, type P, rule, within } from './charts';

export interface Trace {
  name: string;
  /** CSS 変数の名前。--ink-3 の線は、比べる元の波形として細く描く */
  color: string;
  /** [時刻 [s], 値] */
  hist: readonly (readonly [number, number])[];
}
/** 点で示す時刻と値、その横の説明 */
export interface Mark {
  t: number;
  v: number;
  s: string;
  /** 点から、線を描く範囲の右端（現在の時刻）までがこの幅 [px] より狭ければ、説明を左に書く。省くと ROOM */
  room?: number;
}
export interface TraceChart {
  title: string;
  traces: readonly Trace[];
  now: number;
  /** 横軸の長さと 1 目盛り [s]、目盛りの説明に書く長さ */
  span: number;
  tick: number;
  tickText: string;
  range: readonly [number, number];
  unit: string;
  mark?: Mark | null;
}

/** 短い説明（8 文字ほど）を点の右に書ける幅 [px] */
const ROOM = 130;

export function traceChart(o: Open, q: TraceChart): void {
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
    if (q.mark && X(q.mark.t) > l) spot(o, X(q.mark.t), Y(q.mark.v), b, r, q.mark);
  });
}
/** 点 (x, y) と、下の端 b への点線、説明。r は線を描く範囲の右端 */
function spot(o: Open, x: number, y: number, b: number, r: number, { s, room = ROOM }: Mark): void {
  const { g, c } = o,
    left = x > r - room;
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
