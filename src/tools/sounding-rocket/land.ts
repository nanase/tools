/** 地面の画像の読み込みと、標高の読み取り。画像は狭い範囲から順に 7 段で、どれも発射台が中心 */

/** 画像の中心から端までの距離 [m] */
export const EXT = [1500, 5000, 18e3, 65e3, 230e3, 1250e3, 2600e3] as const;
/** 標高の画像の 1 辺の画素数 */
export const HN = 512;

/** 衛星画像の色と標高 */
export interface Pics {
  col: readonly ImageBitmap[];
  hgt: readonly ImageBitmap[];
}

/** @param base 画像を置いたディレクトリの URL。末尾に / を付ける */
export async function loadPics(base: string): Promise<Pics> {
  const one = async (name: string): Promise<ImageBitmap> => {
      const r = await fetch(`${base}${name}.webp`);
      if (!r.ok) throw new Error(`land: ${r.status}`);
      /* 標高は色の値そのものなので、色の変換をさせない */
      return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    },
    all = (k: string) => Promise.all(EXT.map((_, l) => one(`${k}${l}`))),
    [col, hgt] = await Promise.all([all('c'), all('h')]);
  return { col, hgt };
}

/** 標高の画像を、発射台を 0 とした高さ [m] にする。赤と緑の 16 ビットに、1/8 m 刻みで入っている */
export function heights(pics: readonly ImageBitmap[]): Float32Array[] {
  const cv = document.createElement('canvas');
  cv.width = cv.height = HN;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('land: 2d');
  return pics.map((p) => {
    c.drawImage(p, 0, 0);
    const b = c.getImageData(0, 0, HN, HN).data;
    return Float32Array.from({ length: HN * HN }, (_, i) => (b[i * 4] * 256 + b[i * 4 + 1]) / 8 - 1400);
  });
}

/** 地面の高さ。着地の判定と、カメラの高さの下限に使う */
export class Relief {
  constructor(private readonly d: readonly Float32Array[]) {}

  /** x は東、z は南 [m] */
  at(x: number, z: number): number {
    const m = Math.max(Math.abs(x), Math.abs(z)),
      l = Math.max(
        0,
        EXT.findIndex((e) => m < e * 0.9),
      ),
      e = EXT[l],
      u = ((x / e + 1) / 2) * HN - 0.5,
      v = ((z / e + 1) / 2) * HN - 0.5,
      i = Math.min(HN - 2, Math.max(0, Math.floor(u))),
      j = Math.min(HN - 2, Math.max(0, Math.floor(v))),
      f = Math.min(1, Math.max(0, u - i)),
      g = Math.min(1, Math.max(0, v - j)),
      d = this.d[l],
      k = j * HN + i;
    return (d[k] * (1 - f) + d[k + 1] * f) * (1 - g) + (d[k + HN] * (1 - f) + d[k + HN + 1] * f) * g;
  }
}
