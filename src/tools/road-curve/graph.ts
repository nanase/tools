/** 2 台の値の変化のグラフ。下に、道の区間を 1 台につき 1 行で並べる */
import { surface } from '@lib/gfx/wave-canvas';
import { EDGE, FRAME, G, type Pair, type Run, type Shot, shotAt, wheelOf } from './drive';
import { type Css, type G2, MONO, path, SANS, text, ZONE } from './ink';
import { zones } from './line';

/** 遠心力・ハンドルの角度・車線の中央からのずれ */
export type Kind = 'force' | 'wheel' | 'off';
/** グラフと図に共通の材料 */
export interface Plot extends Pair {
  /** 2 台の色 */
  cols: readonly string[];
  /** いまの時刻 [s] */
  t: number;
  kind: Kind;
  /** タイヤの限界 [G] */
  mu: number;
}

/** 軸の左右の余白 [px]。押した位置を時刻に直すときも使う */
export const LEFT = 46,
  RIGHT = 12;
const TOP = 26,
  BOTTOM = 60;
const NUM = `500 11.5px ${MONO}`,
  WORD = `500 12px ${SANS}`;
/** 左へ動く向きを正にする値（車線からのずれ）だけ符号を変え、上を左にする */
const VALUE: Record<Kind, (s: Shot) => number> = { force: (s) => s.ay / G, wheel: (s) => s.wheel, off: (s) => -s.e };
const AXIS: Record<Kind, string> = {
  force: '遠心力 [G]',
  wheel: 'ハンドルの角度 [°]',
  off: '車線の中央からのずれ [m]',
};

/** 目盛りの間隔。0 から top までに 3 本ほど */
function tick(top: number): number {
  const p = 10 ** Math.floor(Math.log10(top));
  return [0.1, 0.2, 0.5, 1, 2, 5].map((k) => k * p).find((k) => top / k <= 3.6) ?? p * 10;
}
/** 縦軸の範囲 */
function range(p: Plot): { hi: number; lo: number; limit: boolean } {
  const f = VALUE[p.kind];
  let hi = 0,
    lo = 0;
  for (const r of p.runs)
    for (const s of r.shots) {
      const v = f(s);
      if (v > hi) hi = v;
      if (v < lo) lo = v;
    }
  if (p.kind === 'off') {
    hi = Math.max(hi, 1.1);
    lo = Math.min(lo, -1.1);
  }
  /* 遠心力がタイヤの限界に近いときは、限界の線まで入れる */
  const limit = p.kind === 'force' && Math.max(hi, -lo) > p.mu * 0.72;
  if (p.kind === 'force') hi = Math.max(hi, limit ? p.mu * 1.04 : 0.05);
  return { hi: hi * 1.1, lo: lo * 1.1, limit };
}

/** 座標と描く先 */
interface Axes {
  g: G2;
  w: number;
  h: number;
  x: (t: number) => number;
  y: (v: number) => number;
  hi: number;
  lo: number;
  css: Css;
}
const rule = ({ g, w }: Axes, y: number, col: string, width: number): void => {
  g.strokeStyle = col;
  g.lineWidth = width;
  path(g, [
    [LEFT, y],
    [w - RIGHT, y],
  ]);
  g.stroke();
};

export function graph(cv: HTMLCanvasElement, p: Plot, css: Css): void {
  const q = surface(cv);
  if (!q) return;
  const { g, w, h } = q,
    { hi, lo, limit } = range(p),
    a: Axes = {
      g,
      w,
      h,
      hi,
      lo,
      css,
      x: (t) => LEFT + ((t - p.t0) / (p.t1 - p.t0)) * (w - LEFT - RIGHT),
      y: (v) => TOP + ((hi - v) / (hi - lo)) * (h - TOP - BOTTOM),
    };
  g.clearRect(0, 0, w, h);
  scale(a);
  text(g, AXIS[p.kind], 6, 15, css('--ink-2'), WORD);
  if (p.kind === 'off') lane(a);
  if (limit) grip(a, p.mu);
  g.save();
  g.beginPath();
  g.rect(LEFT, TOP - 4, w - LEFT - RIGHT, h - TOP - BOTTOM + 8);
  g.clip();
  if (p.kind !== 'off')
    p.runs.forEach((r, i) => {
      ideal(a, r, p.kind, p.cols[i]);
    });
  p.runs.forEach((r, i) => {
    curve(a, r, VALUE[p.kind], p.cols[i]);
  });
  g.restore();
  p.runs.forEach((r, i) => {
    road(a, r, h - 46 + i * 15, p.cols[i]);
  });
  seconds(a, p);
  now(a, p);
}
/** 横線と数値 */
function scale(a: Axes): void {
  const { g, hi, lo, css } = a,
    step = tick(Math.max(hi, -lo)),
    digits = step < 0.1 ? 2 : step < 1 ? 1 : 0;
  for (let n = Math.ceil(lo / step); n * step <= hi; n++) {
    const y = Math.round(a.y(n * step)) + 0.5;
    rule(a, y, css(n ? '--line' : '--line-2'), 1);
    text(g, (n * step).toFixed(digits), LEFT - 6, y + 4, css('--ink-2'), NUM, 'right');
  }
}
/** 車体が白線に掛かる範囲 */
function lane({ g, w, h, y, css }: Axes): void {
  const left = y(EDGE),
    right = y(-EDGE),
    bg = css('--surface');
  g.fillStyle = css('--ink');
  g.globalAlpha = 0.07;
  g.fillRect(LEFT, TOP, w - LEFT - RIGHT, Math.max(0, left - TOP));
  g.fillRect(LEFT, right, w - LEFT - RIGHT, Math.max(0, h - BOTTOM - right));
  g.globalAlpha = 1;
  text(g, '左の白線をはみ出す範囲', w - RIGHT - 6, TOP + 14, css('--ink-2'), WORD, 'right', bg);
  text(g, '右の白線をはみ出す範囲', w - RIGHT - 6, h - BOTTOM - 6, css('--ink-2'), WORD, 'right', bg);
}
function grip(a: Axes, mu: number): void {
  const { g, w, css } = a;
  for (const v of [mu, -mu]) {
    if (v >= a.hi || v <= a.lo) continue;
    const y = Math.round(a.y(v)) + 0.5;
    rule(a, y, css('--warn'), 1.5);
    if (v > 0) text(g, 'タイヤの限界', w - RIGHT - 6, y - 5, css('--warn'), WORD, 'right', css('--surface'));
  }
}
/** 車線の中央を走るときの値（破線）。区間の境目で値が飛ぶ所は、縦の線にする */
function ideal({ g, x, y, hi }: Axes, r: Run, kind: Kind, col: string): void {
  g.strokeStyle = col;
  g.lineJoin = 'round';
  g.lineWidth = 1.6;
  g.globalAlpha = 0.75;
  g.setLineDash([5, 4]);
  g.beginPath();
  let was = 0;
  r.shots.forEach((s, i) => {
    const k = r.line.k(s.s),
      v = kind === 'force' ? (k * s.v * s.v) / G : wheelOf(k),
      px = x(i * FRAME - r.lead);
    if (Math.abs(v - was) > hi * 0.1) g.lineTo(px, y(was));
    g.lineTo(px, y(v));
    was = v;
  });
  g.stroke();
  g.setLineDash([]);
  g.globalAlpha = 1;
}
function curve({ g, x, y, css }: Axes, r: Run, f: (s: Shot) => number, col: string): void {
  for (const [c, width] of [
    [css('--surface'), 5.5],
    [col, 2.8],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = width;
    path(
      g,
      r.shots.map((s, i) => [x(i * FRAME - r.lead), y(f(s))] as const),
    );
    g.stroke();
  }
}
/** 道の区間の色の並び。左の端に、その車の色を付ける */
function road({ g, w, x, css }: Axes, r: Run, top: number, col: string): void {
  const passes = (s: number): number => {
    const i = r.shots.findIndex((q) => q.s >= s);
    return x((i < 0 ? r.shots.length : i) * FRAME - r.lead);
  };
  g.fillStyle = col;
  g.fillRect(LEFT - 12, top, 6, 11);
  g.fillStyle = css('--inset');
  g.fillRect(LEFT, top, w - LEFT - RIGHT, 11);
  g.globalAlpha = 0.62;
  for (const z of zones(r.line)) {
    const from = passes(z.from);
    g.fillStyle = ZONE[z.kind];
    g.fillRect(from, top, Math.max(1, passes(z.to) - from - 1), 11);
  }
  g.globalAlpha = 1;
}
function seconds({ g, w, h, x, css }: Axes, p: Plot): void {
  const step = p.t1 - p.t0 > 24 ? 5 : 2;
  for (let n = Math.ceil(p.t0 / step); n * step <= p.t1; n++)
    if (x(n * step) < w - 30) text(g, String(n * step), x(n * step), h - 3, css('--ink-2'), NUM, 'center');
  text(g, '秒', w - 2, h - 3, css('--ink-2'), WORD, 'right');
}
/** いまの時刻の線と、2 台の値の点 */
function now({ g, h, x, y, css }: Axes, p: Plot): void {
  const px = x(p.t);
  g.strokeStyle = css('--ink');
  g.lineWidth = 1.5;
  path(g, [
    [px, TOP - 4],
    [px, h - 16],
  ]);
  g.stroke();
  p.runs.forEach((r, i) => {
    g.beginPath();
    g.arc(px, y(VALUE[p.kind](shotAt(r, p.t).shot)), 5.5, 0, 7);
    g.fillStyle = p.cols[i];
    g.fill();
    g.strokeStyle = css('--surface');
    g.lineWidth = 2;
    g.stroke();
  });
}
