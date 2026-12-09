/** 高さをコードで決める図の下準備。データ構造のページで共有する */
import { fitContext, resizeCanvas } from '../gfx/canvas';

/**
 * 大きさを合わせて全体を消し、文字の基準を中央にした 2D の文脈を返す。文脈を作れなければ null。
 * 大きさが変わったら style.height も書いて onResize を呼ぶ
 */
export function clearedFigure(
  cv: HTMLCanvasElement,
  w: number,
  h: number,
  d: number,
  onResize?: () => void,
): CanvasRenderingContext2D | null {
  if (resizeCanvas(cv, w, h, d)) {
    cv.style.height = `${h}px`;
    onResize?.();
  }
  const g = fitContext(cv, w, h, d);
  if (!g) return null;
  g.clearRect(0, 0, w, h);
  g.textBaseline = 'middle';
  return g;
}
