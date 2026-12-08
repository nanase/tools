/** canvas の解像度を画面の画素密度に合わせる部品（2D の描画用） */

/** 画面の画素密度。maxDpr は上限で、Infinity なら上限なし */
export const pixelRatio = (maxDpr: number): number => Math.min(maxDpr, devicePixelRatio || 1);

/**
 * canvas の画素の大きさを、CSS の大きさ w × h と画素密度 d に合わせる。書き直したら true を返す。
 * 大きさが同じなら書かない。書くと、描いた中身と文脈の設定が消える。
 * minPx は画素の大きさの下限
 */
export function resizeCanvas(cv: HTMLCanvasElement, w: number, h: number, d: number, minPx = 0): boolean {
  const W = Math.max(minPx, Math.round(w * d)),
    H = Math.max(minPx, Math.round(h * d));
  if (cv.width === W && cv.height === H) return false;
  cv.width = W;
  cv.height = H;
  return true;
}

/** resizeCanvas で合わせ、CSS の px で描ける変換を設定した 2D の文脈を返す。文脈を作れなければ null */
export function fitContext(
  cv: HTMLCanvasElement,
  w: number,
  h: number,
  d: number,
  minPx = 0,
): CanvasRenderingContext2D | null {
  resizeCanvas(cv, w, h, d, minPx);
  const g = cv.getContext('2d');
  g?.setTransform(d, 0, 0, d, 0, 0);
  return g;
}

/**
 * 高さをコードで決める図の下準備。大きさが変わったら style.height も書いて onResize を呼ぶ。
 * 全体を消し、文字の基準を中央にした 2D の文脈を返す。文脈を作れなければ null
 */
export function fitFigure(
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
  const g = cv.getContext('2d');
  if (!g) return null;
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  g.textBaseline = 'middle';
  return g;
}
