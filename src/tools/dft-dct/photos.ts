/** 見本の画像と、手元の画像の正方形への切り取り。写真の出典は SOURCES.md */

export type PhotoId = 'teapot' | 'tulip' | 'night' | 'wheel' | 'clock' | 'brick' | 'stripe';
/** 手元の画像を選んでいるときの値 */
export const OWN = 'own';

/** 切り取る正方形。左上の位置と一辺（元の画像の画素） */
type Crop = readonly [x: number, y: number, side: number];
interface Photo {
  id: PhotoId;
  name: string;
  /** public/ からのパス。ほかのページと同じ写真は、同じ URL で読む。無ければ計算で描く */
  src?: string;
  /** 省けば全体 */
  crop?: Crop;
}
export const PHOTOS: readonly Photo[] = [
  { id: 'teapot', name: 'ティーポット', src: 'dft-dct/teapot.webp' },
  { id: 'tulip', name: 'チューリップ', src: 'dft-dct/tulip.webp' },
  { id: 'night', name: '夜の橋', src: 'image-stabilizer/night-0.webp', crop: [520, 0, 1333] },
  { id: 'wheel', name: '観覧車', src: 'image-stabilizer/wheel-0.webp', crop: [208, 0, 1066] },
  { id: 'clock', name: '時計塔', src: 'image-stabilizer/clock-1.webp', crop: [330, 0, 1333] },
  { id: 'brick', name: 'れんがの壁', src: 'shadow/brick.webp' },
  { id: 'stripe', name: '端がつながる縞' },
];
export const PHOTO0: PhotoId = 'teapot';

/** 長い辺の両端を同じだけ落とした、中央の正方形 */
export function middle(w: number, h: number): Crop {
  const side = Math.min(w, h);
  return [(w - side) / 2, (h - side) / 2, side];
}

function paper(n: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = Object.assign(document.createElement('canvas'), { width: n, height: n }),
    x = c.getContext('2d', { willReadFrequently: true });
  if (!x) throw new Error('canvas を使えません');
  return [c, x];
}

/** 一辺 n の正方形にする。透明な所は白になる */
export function square(im: HTMLImageElement, n: number, crop?: Crop): HTMLCanvasElement {
  const [c, x] = paper(n),
    [left, top, side] = crop ?? middle(im.naturalWidth, im.naturalHeight);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, n, n);
  x.imageSmoothingQuality = 'high';
  x.drawImage(im, left, top, side, side, 0, 0, n, n);
  return c;
}

/** 縞が写真の幅の中でくり返す回数。整数なので、反対側の端へ段差なくつながる */
export const STRIPES = 32;
const DARK = [28, 74, 122],
  LIGHT = [240, 234, 214];
/** 斜めの縞を描いた画素 */
export function stripes(n: number): Uint8ClampedArray<ArrayBuffer> {
  const px = new Uint8ClampedArray(4 * n * n);
  for (let i = 0; i < n * n; i++) {
    const t = 0.5 + 0.5 * Math.sin((2 * Math.PI * STRIPES * ((i % n) + Math.floor(i / n))) / n);
    for (let c = 0; c < 3; c++) px[4 * i + c] = DARK[c] + (LIGHT[c] - DARK[c]) * t;
    px[4 * i + 3] = 255;
  }
  return px;
}

/** 裏のタブでは decode() が終わらないので、onload で待つ */
const fetchImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((ok, ng) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ng(new Error(`読めない: ${src}`));
    im.src = src;
  });

/** 見本を一辺 n の正方形で読む。読めなければ 1 度だけ読み直す */
export async function loadPhoto(id: string, n: number): Promise<HTMLCanvasElement> {
  const p = PHOTOS.find((q) => q.id === id) ?? PHOTOS[0];
  if (!p.src) {
    const [c, x] = paper(n);
    x.putImageData(new ImageData(stripes(n), n, n), 0, 0);
    return c;
  }
  const url = `${import.meta.env.BASE_URL}${p.src}`,
    im = await fetchImage(url).catch(() => fetchImage(`${url}?again`));
  return square(im, n, p.crop);
}
