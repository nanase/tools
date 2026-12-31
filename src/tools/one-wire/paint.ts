/** 1-Wire のページの図で共通の色・文字・線（色はサイトとページの変数から読む） */
import { disc, type G, ON, type Pt } from '@lib/gfx/board-parts';
import { mix, parseRgb } from '@lib/gfx/color';
import { clamp } from '@lib/num/clamp';
import { cssVars } from '@lib/ui/theme';

export const COL = {
  ink: '',
  screen: '',
  grid: '',
  grid2: '',
  sink: '',
  warn: '',
  m: '',
  s: '',
  ch1: '',
  ch2: '',
  mono: 'monospace',
  sans: 'sans-serif',
  dark: false,
};
export function readCols(root: Element): void {
  const v = cssVars(root);
  Object.assign(COL, {
    ink: v('--ink'),
    screen: v('--screen'),
    grid: v('--grid'),
    grid2: v('--grid-2'),
    sink: v('--screen-ink'),
    warn: v('--warn'),
    m: v('--bus-m'),
    s: v('--bus-s'),
    ch1: v('--ch1'),
    ch2: v('--ch2'),
    mono: v('--mono') || 'monospace',
    sans: v('--sans') || 'sans-serif',
    dark: parseRgb(v('--screen') || '#000')[0] < 128,
  });
}

export interface TextStyle {
  align?: CanvasTextAlign;
  mono?: boolean;
  weight?: number;
}
/** 上下の中央を y に合わせて書く */
export function text(
  g: G,
  t: string,
  x: number,
  y: number,
  px: number,
  col: string,
  { align = 'left', mono = false, weight = 700 }: TextStyle = {},
): void {
  g.font = `${weight} ${px}px ${mono ? COL.mono : COL.sans}`;
  g.fillStyle = col;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(t, x, y);
}
/** 角の丸い四角の縁取り */
export function outline(g: G, x: number, y: number, w: number, h: number, r: number, col: string, lw: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.strokeStyle = col;
  g.lineWidth = lw;
  g.stroke();
}
/** 折れ線 */
export function wire(g: G, ps: readonly Pt[], col: string, w: number): void {
  g.beginPath();
  ps.forEach(([x, y], i) => {
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  });
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.stroke();
}

/** 線の電圧の色。High ほど明るい */
export const lineColor = (v: number): string => mix('#2a7288', ON.ch2, clamp(v / 5, 0, 1));
/** 影と光沢のある太い線。High の間は光る */
export function glowWire(g: G, ps: readonly Pt[], v: number, w: number, col: string): void {
  const shift = (dx: number, dy: number) => ps.map(([x, y]): Pt => [x + dx, y + dy]);
  g.lineCap = 'round';
  wire(g, shift(2, 6), 'rgb(10 6 2 / .3)', w);
  g.save();
  if (v > 2.2) {
    g.shadowColor = ON.ch2;
    g.shadowBlur = 11 * clamp(v / 5, 0, 1);
  }
  wire(g, ps, col, w);
  g.restore();
  wire(g, shift(0, -w * 0.22), 'rgb(255 255 255 / .28)', w * 0.18);
}
/** 線に沿って流れる粒。u は 0〜1 の位相 */
export function flow(g: G, ps: readonly Pt[], u: number, col: string, r: number, gap: number): void {
  let from = (u * gap) % gap;
  for (let i = 1; i < ps.length; i++) {
    const [x0, y0] = ps[i - 1],
      [x1, y1] = ps[i],
      len = Math.hypot(x1 - x0, y1 - y0);
    let d = from;
    for (; d < len; d += gap) disc(g, x0 + ((x1 - x0) * d) / len, y0 + ((y1 - y0) * d) / len, r, col);
    from = d - len;
  }
}
