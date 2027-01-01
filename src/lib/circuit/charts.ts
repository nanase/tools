/** 電子部品のページのグラフの部品: 描く場所・線・点と、右端がいまの波形 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { minus } from '@lib/num/format';
import { cssVars } from '@lib/ui/theme';
import { type G, text } from './carrier';

/** 描く場所。w・h は CSS の px、c は CSS 変数の色を読む */
export interface Open {
  g: G;
  w: number;
  h: number;
  c: (v: string) => string;
}
export function open(cv: HTMLCanvasElement): Open | null {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  if (!g) return null;
  g.clearRect(0, 0, w, h);
  return { g, w, h, c: cssVars() };
}

export type P = readonly [number, number];
export function line({ g }: Open, ps: readonly P[], color: string, width: number): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.beginPath();
  for (const p of ps) g.lineTo(...p);
  g.stroke();
}
/** 1 本の直線 */
export const rule = (o: Open, x: number, y: number, X: number, Y: number, color: string, width = 1): void =>
  line(
    o,
    [
      [x, y],
      [X, Y],
    ],
    color,
    width,
  );
export function point({ g, c }: Open, x: number, y: number): void {
  g.beginPath();
  g.arc(x, y, 6.5, 0, 7);
  g.fillStyle = c('--ink');
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = c('--screen');
  g.stroke();
}
/** 四角の中だけに描く */
export function within({ g }: Open, x: number, y: number, w: number, h: number, draw: () => void): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  draw();
  g.restore();
}
export const inkOf = (o: Open) => ({ px: 12, color: o.c('--screen-ink'), weight: 500 });

/* ---------- 波形 ---------- */
export interface WaveState {
  /** 測った値の並び [時刻, 値…]。時刻の単位は s */
  hist: readonly (readonly number[])[];
  now: number;
  /** 横軸の長さ [s]。目盛りは、0.02 秒より短ければ 1 ms、1 秒より短ければ 10 ms ごと */
  span: number;
  range: readonly [number, number];
  /** 線の色。hist の値の順 */
  traces: readonly string[];
}
/** 右端がいまの波形 */
export function waveChart(o: Open, { hist, now, span, range: [lo, hi], traces }: WaveState): void {
  const { g, w, h, c } = o,
    ink = inkOf(o),
    [l, r, t, b] = [48, w - 12, 14, h - 26],
    Y = (v: number): number => b - ((v - lo) / (hi - lo)) * (b - t),
    X = (a: number): number => r - ((now - a) / span) * (r - l),
    tick = span < 0.02 ? 0.001 : span < 1 ? 0.01 : 1,
    d = [1, 2, 3, 5, 6, 10, 20, 50, 100].find((q) => (hi - lo) / q <= 5) ?? 100;
  const vs: number[] = [];
  for (let v = Math.ceil(lo / d) * d; v <= hi; v += d) vs.push(v);
  for (const v of vs) {
    rule(o, l, Y(v), r, Y(v), c(v ? '--grid' : '--grid-2'));
    text(g, minus(String(v)) + (v === vs.at(-1) ? ' V' : ''), l - 6, Y(v), { ...ink, align: 'right' });
  }
  for (let a = Math.ceil((now - span) / tick) * tick; a <= now; a += tick)
    if (X(a) > l) rule(o, X(a), t, X(a), b, c('--grid'));
  text(g, `1 目盛り ${tick < 1 ? `${Math.round(tick * 1000)} ms` : `${tick} 秒`}`, r, h - 10, {
    ...ink,
    align: 'right',
  });
  within(o, l, 0, r - l, h, () => {
    traces.forEach((q, k) => {
      const ps = hist.map((s): P => [X(s[0]), Y(s[k + 1])]);
      line(o, ps, c(q), q === '--ink-3' ? 2 : 3.2);
    });
  });
}
