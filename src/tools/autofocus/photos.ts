/** 距離ごとに切り分けた写真の読み込みと、昼と夜の描き分け。選んだ場面の画像だけを取りに行く */
import type { Layer } from './blur';
import type { Thing } from './say';

/** 夜の明かり。中心と広がり [mm]・色・強さ。最後が 1 なら、それ自体が光る */
type Glow = readonly [x: number, y: number, r: number, rgb: string, a: number, self?: number];
/** 層 1 枚。描く順に並び、地面の層の後に、その上に立つ物が奥から続く */
export interface Item {
  /** ファイル名（.webp を除く） */
  f: string;
  /** 物の名前 */
  nm: string;
  /** 距離 [m] */
  u: number;
  /** 写真の中の左下の位置と大きさ [mm] */
  x: number;
  y: number;
  w: number;
  h: number;
  glow?: readonly Glow[];
  /** 夜の暗くし方（0〜1）。省くと 1 */
  dark?: number;
}
export type Light = 'day' | 'night';

const URLS = import.meta.glob<string>('./photo/*/*.webp', { eager: true, query: '?url', import: 'default' });
const SETS = import.meta.glob<Item[]>('./photo/*/layers.json', { eager: true, import: 'default' });
export const items = (scene: string): readonly Item[] => SETS[`./photo/${scene}/layers.json`] ?? [];

/** 場面の画像を読み込む。1 枚でも読めなければ断る */
export const load = (scene: string): Promise<HTMLImageElement[]> =>
  Promise.all(
    items(scene).map(async (l) => {
      const im = new Image();
      im.src = URLS[`./photo/${scene}/${l.f}.webp`];
      await im.decode();
      return im;
    }),
  );

export const layersOf = (scene: string, ims: readonly HTMLImageElement[], light: Light): Layer[] =>
  items(scene).map((l, i) => ({
    tex: paint(ims[i], l, light),
    name: l.nm,
    u: l.u,
    x: l.x + l.w / 2,
    y: l.y + l.h / 2,
    w: l.w,
    h: l.h,
  }));

const sheet = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('2d');
  return [cv, c];
};

/** 夜の色。昼の写真にこの色を掛けて青く暗くする */
const DARK = [78, 92, 138];
/** 明かりの、中心からの割合ごとの強さ */
const FADE = [
  [0, 1],
  [0.2, 0.7],
  [0.5, 0.28],
  [0.8, 0.07],
  [1, 0],
] as const;

function paint(im: HTMLImageElement, l: Item, light: Light): HTMLCanvasElement {
  const W = im.naturalWidth,
    H = im.naturalHeight,
    [cv, c] = sheet(W, H);
  c.drawImage(im, 0, 0);
  if (light === 'day') return cv;
  const px = W / l.w;
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = `rgb(${DARK.map((v) => Math.round(255 - (255 - v) * (l.dark ?? 1))).join()})`;
  c.fillRect(0, 0, W, H);
  /* 明かりの当たる所は、元の写真に明かりの色を掛けて足し戻す */
  for (const [x, y, r, rgb, a, self] of l.glow ?? []) {
    const [lit, q] = sheet(W, H),
      cx = (x - l.x) * px,
      cy = (l.y + l.h - y) * px,
      g = q.createRadialGradient(cx, cy, 0, cx, cy, r * px);
    if (!self) {
      q.drawImage(im, 0, 0);
      q.globalCompositeOperation = 'multiply';
    }
    q.fillStyle = `rgb(${rgb})`;
    q.fillRect(0, 0, W, H);
    for (const [at, k] of FADE) g.addColorStop(at, `rgba(0,0,0,${a * k})`);
    q.globalCompositeOperation = 'destination-in';
    q.fillStyle = g;
    q.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    c.drawImage(lit, 0, 0);
  }
  /* 塗った色が透明な所へはみ出さないように、元の形で切り抜く */
  c.globalCompositeOperation = 'destination-in';
  c.drawImage(im, 0, 0);
  return cv;
}

/** 測る範囲に見えている物（手前の物が奥を隠す）。広く見えている順に並べ、端に少し入っただけの物は数えない */
export function seen(layers: readonly Layer[], x: number, y: number, w: number, h: number): Thing[] {
  const NX = 13,
    NY = 7,
    count = new Map<string, Thing & { n: number }>();
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const px = x + (i / (NX - 1) - 0.5) * w,
        py = y + (j / (NY - 1) - 0.5) * h,
        top = layers.findLast((l) => opaque(l, px, py));
      if (!top) continue;
      const { name, u } = top,
        k = `${name} ${u}`,
        had = count.get(k);
      if (had) had.n++;
      else count.set(k, { name, u, n: 1 });
    }
  return [...count.values()]
    .filter(({ n }) => n >= (NX * NY) / 10)
    .sort((a, b) => b.n - a.n)
    .map(({ name, u }) => ({ name, u }));
}
function opaque(l: Layer, x: number, y: number): boolean {
  const tx = Math.floor(((x - l.x) / l.w + 0.5) * l.tex.width),
    ty = Math.floor((0.5 - (y - l.y) / l.h) * l.tex.height);
  if (tx < 0 || ty < 0 || tx >= l.tex.width || ty >= l.tex.height) return false;
  return (l.tex.getContext('2d')?.getImageData(tx, ty, 1, 1).data[3] ?? 0) > 128;
}
