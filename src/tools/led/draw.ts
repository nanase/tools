/** 図と文字を 2 次元のキャンバスへ描く部品 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';

export type G = CanvasRenderingContext2D;
/** 映像の地と文字の色。明るいテーマでも変えない */
export const STAGE = { back: '#0b1118', ink: '#fff', sub: '#c3cacd', electron: '#62d0ea', hole: '#ffb36b' };

/** CSS の px で描ける文脈と、キャンバスの大きさ。大きさがないか文脈を作れない間は null */
export function open(cv: HTMLCanvasElement): { g: G; w: number; h: number } | null {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  return g && { g, w, h };
}
let sans = '';
export interface TextStyle {
  size?: number;
  color?: string;
  bold?: boolean;
  align?: CanvasTextAlign;
  /** 文字の縁の色。図の線と重なる文字に付ける */
  halo?: string;
}
export function label(g: G, s: string, x: number, y: number, o: TextStyle = {}): void {
  sans ||= cssVars()('--sans', 'sans-serif');
  g.font = `${o.bold ? 700 : 500} ${o.size ?? 13}px ${sans}`;
  g.textAlign = o.align ?? 'left';
  g.textBaseline = 'alphabetic';
  if (o.halo) {
    g.strokeStyle = o.halo;
    g.lineWidth = 4;
    g.lineJoin = 'round';
    g.strokeText(s, x, y);
  }
  g.fillStyle = o.color ?? STAGE.ink;
  g.fillText(s, x, y);
}
export function disc(g: G, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
}
export function line(g: G, ...ps: readonly (readonly [number, number])[]): void {
  g.beginPath();
  for (const [x, y] of ps) g.lineTo(x, y);
  g.stroke();
}
/** 縦の矢印。両端の向きは、上の端と下の端に付けるかで決める */
export function arrow(g: G, x: number, y0: number, y1: number, both: boolean): void {
  const s = Math.sign(y1 - y0) || 1;
  g.beginPath();
  g.moveTo(x, y0);
  g.lineTo(x, y1);
  for (const [y, k] of both
    ? [
        [y1, -s],
        [y0, s],
      ]
    : [[y1, -s]]) {
    g.moveTo(x - 5, y + 8 * k);
    g.lineTo(x, y);
    g.lineTo(x + 5, y + 8 * k);
  }
  g.stroke();
}
/** 中心から外へ薄れる光を足す。tint は不透明度を受けて色を返す */
export function shine(g: G, x: number, y: number, r: number, tint: (alpha: number) => string, a: number): void {
  if (a <= 0.004 || r < 0.5) return;
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, tint(1));
  q.addColorStop(0.25, tint(0.42));
  q.addColorStop(0.6, tint(0.09));
  q.addColorStop(1, tint(0));
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = Math.min(1, a);
  g.fillStyle = q;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}
/** 根元が透けて先が濃い線 */
export function streak(
  g: G,
  a: readonly [number, number],
  b: readonly [number, number],
  width: number,
  tint: (alpha: number) => string,
  alpha: number,
): void {
  const q = g.createLinearGradient(a[0], a[1], b[0] + 0.01, b[1]);
  q.addColorStop(0, tint(0));
  q.addColorStop(1, tint(1));
  g.strokeStyle = q;
  g.lineCap = 'round';
  g.lineWidth = width;
  g.globalAlpha = alpha;
  line(g, a, b);
  g.globalAlpha = 1;
}
