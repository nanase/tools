/** JPEG・画像の最適化・画像の破損のページの見本の画像。public/still に置いてあり、scripts/still-images.ts で描く */
export const SAMPLE_W = 512;
export const SAMPLE_H = 384;
/** 初めに選ぶブロック（Y のブロックの位置）: 静物の箱の「JPEG」の J の縦線の左の縁（縦の境目なので、係数は横の周波数だけに出る） */
export const SAMPLE_BLOCK: readonly [number, number] = [15, 18];

/** 画像の名前。still は机の上の静物、market はくだもの市の告知 */
export type StillName = 'still' | 'market';
/** 描いておいた見本の画像を読み、画素を返す */
export async function loadStill(name: StillName): Promise<Uint8ClampedArray> {
  const im = new Image();
  /* decode() は裏のタブで終わらないので、load を待つ */
  await new Promise((ok, ng) => {
    im.onload = ok;
    im.onerror = ng;
    im.src = `${import.meta.env.BASE_URL}still/${name}.webp`;
  });
  const c = document.createElement('canvas');
  c.width = SAMPLE_W;
  c.height = SAMPLE_H;
  const x = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  x.drawImage(im, 0, 0);
  return x.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
}
