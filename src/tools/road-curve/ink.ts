/** キャンバスに描く小さな部品と、図の間でそろえる色・文字 */
import type { ZoneKind } from './line';

export type G2 = CanvasRenderingContext2D;
export type P2 = { x: number; y: number };
/** サイトの色の変数を読む関数（lib/ui/theme.ts の cssVars） */
export type Css = (name: string) => string;
export const SANS = 'system-ui,"Hiragino Sans",sans-serif',
  MONO = '"Fira Mono",monospace';
export const TAU = Math.PI * 2;

/** 道の区間の色。緩和曲線・円弧・きつい円弧 */
export const ZONE: Record<ZoneKind, string> = { ease: '#1d8f93', arc: '#d18a12', hard: '#b0480c' };
/** 車体の色。左（上）の車と右（下）の車 */
export const PAINT = ['#c2492d', '#2f78ad'] as const;

/** 文字。halo は周りを縁取る色 */
export function text(
  g: G2,
  s: string,
  x: number,
  y: number,
  col: string,
  font: string,
  align: CanvasTextAlign = 'left',
  halo = '',
): void {
  g.font = font;
  g.textAlign = align;
  if (halo) {
    g.strokeStyle = halo;
    g.lineWidth = 3.5;
    g.lineJoin = 'round';
    g.strokeText(s, x, y);
  }
  g.fillStyle = col;
  g.fillText(s, x, y);
}

/** a から b への太い矢印。短いときは細くする。rim は縁取りの色 */
export function arrow(g: G2, a: P2, b: P2, width: number, col: string, rim: string): void {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  if (l < 2) return;
  const w = Math.min(width, Math.max(3.5, l * 0.42)),
    neck = l - Math.min(l, w * 1.9),
    c = (b.x - a.x) / l,
    s = (b.y - a.y) / l;
  g.beginPath();
  for (const [x, y] of [
    [0, -w / 2],
    [neck, -w / 2],
    [neck, -w * 1.15],
    [l, 0],
    [neck, w * 1.15],
    [neck, w / 2],
    [0, w / 2],
  ])
    g.lineTo(a.x + x * c - y * s, a.y + x * s + y * c);
  g.closePath();
  g.lineJoin = 'round';
  g.strokeStyle = rim;
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = col;
  g.fill();
}

type Paint = string | CanvasGradient;
export function disc(g: G2, x: number, y: number, r: number, fill: Paint): void {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
/** 原点を中心にした輪 */
export function hoop(g: G2, r: number, w: number, col: Paint, from = 0, to = TAU): void {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.beginPath();
  g.arc(0, 0, r, from, to);
  g.stroke();
}
export function plate(g: G2, x: number, y: number, w: number, h: number, r: number, fill: Paint): void {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}
/** 折れ線の道筋を作る。塗るか線を引くかは呼び出し側で決める */
export function path(g: G2, pts: Iterable<readonly [number, number]>): void {
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(x, y);
}
/** 色を並べたグラデーション。位置は 0〜1 */
export function shade(grad: CanvasGradient, stops: readonly (readonly [number, string])[]): CanvasGradient {
  for (const [at, col] of stops) grad.addColorStop(at, col);
  return grad;
}
