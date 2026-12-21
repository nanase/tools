/** Canvas の下ごしらえ。論理の px で描けるように、画面の密度の分だけ拡大する */

/** 使う画面の密度の上限。細かい画面で描く量が増えすぎないようにする */
const MAX_DPR = 2;
export const pixelRatio = (): number => Math.min(MAX_DPR, devicePixelRatio || 1);

export type Ctx = CanvasRenderingContext2D;

export function context(c: HTMLCanvasElement): Ctx {
  const q = c.getContext('2d');
  if (!q) throw new Error('2d context がない');
  return q;
}

/** 画面に出さない、幅 w・高さ h [px] の絵。canvas を渡すと、消して使い回す */
export function offscreen(
  w: number,
  h: number,
  canvas = document.createElement('canvas'),
): { canvas: HTMLCanvasElement; q: Ctx } {
  const dpr = pixelRatio();
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const q = context(canvas);
  q.scale(dpr, dpr);
  return { canvas, q };
}

/** 画面の Canvas を、置いた大きさに合わせる。描き始めの座標も論理の px に戻す */
export function fitCanvas(c: HTMLCanvasElement): { q: Ctx; w: number; h: number } {
  const dpr = pixelRatio(),
    w = c.clientWidth,
    h = c.clientHeight,
    pw = Math.round(w * dpr),
    ph = Math.round(h * dpr);
  if (c.width !== pw) c.width = pw;
  if (c.height !== ph) c.height = ph;
  const q = context(c);
  q.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { q, w, h };
}

/** 折れ線の道を作る。xy は x・y の並び */
export function trace(q: Ctx, xy: ArrayLike<number>): void {
  q.beginPath();
  for (let i = 0; i < xy.length; i += 2) q.lineTo(xy[i], xy[i + 1]);
}
