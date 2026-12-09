/** canvas の解像度を画面の画素密度に合わせる部品（2D の描画用） */

/** 画面の画素密度。maxDpr は上限で、Infinity なら上限なし */
export const pixelRatio = (maxDpr: number): number => Math.min(maxDpr, devicePixelRatio || 1);

/**
 * canvas の画素の大きさを、CSS の大きさ w × h と画素密度 d に合わせる。書き直したら true を返す。
 * 大きさが同じなら書かない。書くと、描いた中身と文脈の設定が消える。
 * minPx は画素の大きさの下限で、-Infinity なら下限なし
 */
export function resizeCanvas(cv: HTMLCanvasElement, w: number, h: number, d: number, minPx = -Infinity): boolean {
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
  minPx = -Infinity,
): CanvasRenderingContext2D | null {
  resizeCanvas(cv, w, h, d, minPx);
  const g = cv.getContext('2d');
  g?.setTransform(d, 0, 0, d, 0, 0);
  return g;
}
