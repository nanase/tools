/** 材質の画像を読む。1 度読んだものは使い回す */
import type { Tex } from './mesh';

/** 画像の一辺の画素数（engine.ts がこの大きさの層に入れる） */
const SIZE = 1024;
const got = new Map<Tex, Promise<ImageBitmap>>();
async function read(t: Tex): Promise<ImageBitmap> {
  const r = await fetch(`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}shadow/${t}.webp`);
  if (!r.ok) throw new Error(`${t}: ${r.status}`);
  return createImageBitmap(await r.blob());
}
/** 読めなかった画像の代わりの、灰色の面 */
function plain(): Promise<ImageBitmap> {
  const c = new OffscreenCanvas(SIZE, SIZE),
    g = c.getContext('2d') as OffscreenCanvasRenderingContext2D;
  g.fillStyle = '#a8a59e';
  g.fillRect(0, 0, SIZE, SIZE);
  return createImageBitmap(c);
}
export const textures = (list: readonly Tex[]): Promise<ImageBitmap[]> =>
  Promise.all(
    list.map((t) => {
      const p = got.get(t) ?? read(t);
      got.set(t, p);
      return p.catch(() => {
        got.delete(t);
        return plain();
      });
    }),
  );
