/** 「しくみ」の図（canvas）の部品。色は lib/gfx/wave-canvas.ts の COL から読む */
import { COL } from './wave-canvas';

type Ctx = CanvasRenderingContext2D;

/** 工程の進み（0〜1）のなめらかな変化。範囲の外は両端へ丸める */
export const ease = (u: number): number => {
  const v = Math.max(0, Math.min(1, u));
  return v * v * (3 - 2 * v);
};

/** 縁取りのある文字のラベル */
export function tag(
  g: Ctx,
  x: number,
  y: number,
  t: string,
  col: string,
  al: CanvasTextAlign = 'center',
  bold = true,
): void {
  g.font = `${bold ? 700 : 500} 12px ${COL.sans}`;
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 4;
  g.strokeStyle = COL.screen;
  g.strokeText(t, x, y);
  g.fillStyle = col;
  g.fillText(t, x, y);
}

/** 線分 */
export const seg = (g: Ctx, x0: number, y0: number, x1: number, y1: number, col: string, lw = 1): void => {
  g.strokeStyle = col;
  g.lineWidth = lw;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
};
