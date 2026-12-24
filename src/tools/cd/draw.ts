/** 2 次元のキャンバスへ図と文字を描く部品 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';

export type G = CanvasRenderingContext2D;
export type XY = readonly [x: number, y: number];
/** 暗い映像の上の文字と線の色。明るいテーマでも変えない */
export const FILM = { ink: '#eef2f5', sub: '#c3cdd6', shade: '#0a0d11', warn: '#ff8b7a' };
/** 映像の中のレーザーの光 */
export const beam = (alpha: number): string => `rgb(255 84 58/${alpha})`;

/** 中身を消し、CSS の px で描ける文脈と大きさを返す。大きさがないか文脈を作れない間は null */
export function open(cv: HTMLCanvasElement): { g: G; w: number; h: number } | null {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  g?.clearRect(0, 0, w, h);
  return g && { g, w, h };
}
let fonts: { sans: string; mono: string } | null = null;
export interface TextStyle {
  size?: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  mono?: boolean;
  /** 文字の縁の色。図の線と重なる文字に付ける */
  halo?: string;
}
export function label(g: G, s: string, x: number, y: number, o: TextStyle = {}): void {
  if (!fonts) {
    const v = cssVars();
    fonts = { sans: v('--sans', 'sans-serif'), mono: v('--mono', 'monospace') };
  }
  g.font = `${o.weight ?? 500} ${o.size ?? 13}px ${o.mono ? fonts.mono : fonts.sans}`;
  g.textAlign = o.align ?? 'left';
  g.textBaseline = 'alphabetic';
  if (o.halo) {
    g.strokeStyle = o.halo;
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.strokeText(s, x, y);
    g.lineWidth = 1;
  }
  g.fillStyle = o.color ?? FILM.ink;
  g.fillText(s, x, y);
}
export function disc(g: G, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
}
export function line(g: G, ...ps: readonly XY[]): void {
  g.beginPath();
  for (const [x, y] of ps) g.lineTo(x, y);
  g.stroke();
}
export function area(g: G, ...ps: readonly XY[]): void {
  g.beginPath();
  for (const [x, y] of ps) g.lineTo(x, y);
  g.fill();
}
/** 点 at から線を引いた先に名前を書く */
export function callout(g: G, s: string, [x, y]: XY, dx: number, dy: number, size: number): void {
  const side = Math.sign(dx);
  g.lineWidth = 1;
  g.strokeStyle = 'rgb(255 255 255/.55)';
  line(g, [x, y], [x + dx, y + dy]);
  label(g, s, x + dx + 6 * side, y + dy + 4, {
    size,
    weight: 600,
    align: side < 0 ? 'right' : 'left',
    halo: 'rgb(10 13 17/.75)',
  });
}
