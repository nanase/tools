/** UART のページの図で共通の色と文字（色はサイトとページの変数から読む） */
import type { G } from '@lib/gfx/board-parts';
import { cssVars } from '@lib/ui/theme';
import type { Say } from './story';

export const COL = {
  ch2: '',
  ink: '',
  screen: '',
  grid: '',
  grid2: '',
  sink: '',
  warn: '',
  m: '',
  s: '',
  mono: 'monospace',
  sans: 'sans-serif',
};
export function readCols(root: Element): void {
  const v = cssVars(root);
  Object.assign(COL, {
    ch2: v('--ch2'),
    ink: v('--ink'),
    screen: v('--screen'),
    grid: v('--grid'),
    grid2: v('--grid-2'),
    sink: v('--screen-ink'),
    warn: v('--warn'),
    m: v('--bus-m'),
    s: v('--bus-s'),
    mono: v('--mono') || 'monospace',
    sans: v('--sans') || 'sans-serif',
  });
}
/** 語りの色 */
export const sayColor = (w: Say['w']): string => (w === 's' ? COL.s : w === 'x' ? COL.warn : '');

/** 上下の中央を y に合わせて、太字で書く */
export function text(
  g: G,
  t: string,
  x: number,
  y: number,
  px: number,
  col: string,
  align: CanvasTextAlign,
  mono = false,
): void {
  g.font = `700 ${px}px ${mono ? COL.mono : COL.sans}`;
  g.fillStyle = col;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(t, x, y);
}
/** 角の丸い四角。fill を塗り、stroke で縁取る */
export function frame(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | null,
  stroke: string,
  lw: number,
): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  g.strokeStyle = stroke;
  g.lineWidth = lw;
  g.stroke();
}
