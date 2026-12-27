/**
 * PNG のページのサンプル画像 5 枚。画像の破損のページでも使い、写真風は GIF のページでも使う。どれも画素ごとの式と決まったシードの乱数で描き、毎回同じ画素になる。
 * - テスト画像: 棚に並ぶ物の 6 段。段ごとに Sub・Up・Paeth・Average・None が効くように作り、最後の段は LZ77 の一致が効く繰り返し
 * - 写真風: 空・山・湖の滑らかな絵にわずかな雑音。PNG が苦手な画像
 * - 画面: 窓の重なるデスクトップ。平らな 16 色でパレットにでき、一致が長くなる
 * - 島・ソーダ: 平らな塗りと透明・半透明の所。16 色で深度 4 のパレットにできる
 */
import { xorshift32 as rng } from '@lib/num/rng';
import { CHART_H, CHART_W, chart } from './samples/chart';
import { ISLAND_H, ISLAND_W, island } from './samples/island';
import { SCREEN_H, SCREEN_W, screen } from './samples/screen';
import { SODA_H, SODA_W, soda } from './samples/soda';

export * from './samples/chart';
export * from './samples/island';
export * from './samples/screen';
export * from './samples/soda';

/** 決まったシードから作る疑似乱数（xorshift、0〜1） */
const clamp8 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
/** 2 次元の滑らかな雑音（格子点の乱数を smoothstep でつなぐ。0〜1） */
function valueNoise(seed: number): (x: number, y: number) => number {
  const h = (i: number, j: number): number => {
    let n = (i * 374761393 + j * 668265263 + seed * 1442695041) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
  };
  const sm = (t: number): number => t * t * (3 - 2 * t);
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      fx = sm(x - i),
      fy = sm(y - j),
      a = h(i, j) + (h(i + 1, j) - h(i, j)) * fx,
      b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * fx;
    return a + (b - a) * fy;
  };
}

/* ---------- 写真風 ---------- */
export const PHOTO_W = 384;
export const PHOTO_H = 256;

/** 写真風: 夕方の空・山・湖。撮った写真のように、わずかな雑音を足す */
export function originalPhoto(): Uint8ClampedArray {
  const W = PHOTO_W,
    H = PHOTO_H,
    d = new Uint8ClampedArray(W * H * 4),
    r = rng(11),
    nz = valueNoise(3),
    cl = valueNoise(9),
    horizon = 170,
    sunX = 270,
    sunY = 120;
  const ridge = (x: number, f: number, a: number, base: number): number =>
    base - a * (nz(x / f, 0.5) * 0.7 + nz(x / (f / 3), 4.5) * 0.3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      /* 湖は上下を返して暗くする */
      const refl = y > horizon,
        yy = refl ? 2 * horizon - y : y,
        t = yy / horizon,
        sd = Math.hypot(x - sunX, yy - sunY);
      let R = 70 + 170 * t + 120 * Math.exp(-sd / 40),
        G = 90 + 90 * t + 90 * Math.exp(-sd / 30),
        B = 170 - 60 * t + 20 * Math.exp(-sd / 60);
      if (sd < 14) [R, G, B] = [255, 238, 200];
      /* 雲 */
      const c = cl(x / 60, yy / 18) * cl(x / 23, yy / 9 + 7);
      if (yy < 120 && c > 0.35) {
        const k = Math.min(1, (c - 0.35) * 4) * (1 - yy / 140);
        R += (250 - R) * k;
        G += (210 - G) * k;
        B += (220 - B) * k;
      }
      /* 山 2 列（遠い山は青く、近い山は暗い）。稜線は画素にかかる割合で混ぜる */
      const mix = (k: number, c: number[]): void => {
        R += (c[0] - R) * k;
        G += (c[1] - G) * k;
        B += (c[2] - B) * k;
      };
      const k1 = Math.min(1, Math.max(0, yy - ridge(x, 90, 70, horizon - 10) + 0.5)),
        s1 = 0.75 + 0.25 * nz(x / 12, yy / 12);
      if (k1 > 0) mix(k1, [90 * s1 + 20, 100 * s1 + 25, 140 * s1 + 30]);
      const k2 = Math.min(1, Math.max(0, yy - ridge(x + 500, 60, 50, horizon + 2) + 0.5)),
        s2 = 0.6 + 0.4 * nz(x / 8, yy / 8 + 30);
      if (k2 > 0) mix(k2, [50 * s2 + 10, 65 * s2 + 15, 60 * s2 + 20]);
      if (refl) {
        const w = 0.7 + 0.08 * Math.sin(y * 1.3 + nz(x / 20, y / 3) * 6);
        R *= w;
        G *= w;
        B = B * w + 12;
      }
      const n = (): number => (r() - 0.5) * 5;
      d.set([clamp8(R + n()), clamp8(G + n()), clamp8(B + n()), 255], (y * W + x) * 4);
    }
  return d;
}

/** 夕映えの湖。PNG と、半分に縮める GIF とで同じ風景を使う。 */
export function sunset(): Uint8ClampedArray {
  const w = PHOTO_W,
    d = new Uint8ClampedArray(w * PHOTO_H * 4),
    random = rng(11),
    noise = valueNoise(9),
    shore = 158,
    sunX = 266,
    sunY = 101;
  const unit = (v: number): number => Math.min(1, Math.max(0, v));
  // 岸までを先に描く。山の起伏と木立の高さは列ごとに一度だけ求める。
  for (let x = 0; x < w; x++) {
    const dx = x - sunX,
      distance = Math.abs(dx),
      haze = Math.exp(-distance / 80),
      crags = (u: number): number =>
        16 * noise(u / 26, 1) + 9 * noise(u / 10, 2) + 5 * noise(u / 4, 3) + 2 * noise(u, 4),
      far = 145 - crags(x) - Math.max(0, 54 - Math.abs(x - 94) * 0.48, 35 - Math.abs(x - 164) * 0.56, (x - 301) * 0.44),
      mid = 155 - crags(x + 300) * 0.68 - Math.max((198 - x) * 0.26, (x - 272) * 0.33, 0),
      near = 164 - Math.max((215 - x) * 0.21, (x - 278) * 0.27) - 9 * noise(x / 42, 7),
      trees = near - (1 + (7 * Math.abs(x - 240)) / 240) * (random() + noise(x / 3, 8));
    for (let y = 0; y <= shore; y++) {
      const t = unit(y / 124),
        sd = Math.hypot(dx, y - sunY),
        glow = Math.exp(-sd / 43),
        // 横にたなびく薄雲。遠くほど上下の間隔を狭める。
        v = y / (24 - t * 10) + 0.6 * noise(x / 80, y / 20),
        cloud = unit((noise(x / 72, v) + 0.42 * noise(x / 24, v * 3) + 0.16 * noise(x / 8, v * 7) - 0.83) * 2);
      let red = 54 + 198 * t + 100 * glow,
        green = 91 + 78 * t + 99 * glow,
        blue = 161 - 50 * t * t + 34 * glow;
      const mix = (amount: number, r: number, g: number, b: number): void => {
        red += (r - red) * amount;
        green += (g - green) * amount;
        blue += (b - blue) * amount;
      };
      mix(cloud * (1 - glow), 208 + 46 * t, 175 - 33 * t, 208 - 86 * t);
      mix(unit(11.5 - sd), 255, 252, 218);
      if (y > far - 1) {
        const light = 62 * haze + (y - far) * 0.52 + 9 * noise((x + y) / 12, y / 34);
        mix(unit(y - far + 0.5), 107 + light, 93 + light * 0.66, 136 + light * 0.22);
      }
      mix(unit(y - mid + 0.5), 60 + 66 * haze, 65 + 34 * haze, 102 + 17 * haze);
      if (y > trees - 1) {
        const light = 9 * noise(x / 2, y / 9) + 17 * haze;
        mix(unit(y - trees + 0.5), 18 + light, 34 + light, 56 + light);
      }
      const i = (y * w + x) * 4;
      d[i] = red;
      d[i + 1] = green;
      d[i + 2] = blue;
      d[i + 3] = 255;
    }
  }
  // 手前ほど大きな波で映り込みを崩す。夕日の光が波頭で縦に連なる。
  for (let y = shore + 1; y < PHOTO_H; y++) {
    const depth = y - shore;
    for (let x = 0; x < w; x++) {
      const ripple = noise(x / (5 + depth * 0.13), y * 1.7) - 0.5,
        sy = Math.round(shore - depth + ripple * depth * 0.64),
        src = (sy * w + x) * 4,
        i = (y * w + x) * 4,
        k = 0.76 + ripple * 0.22,
        glint =
          unit((noise(x / 9, y * 2) - 0.56) * 4) *
          Math.exp(-Math.abs(x - sunX) / (4 + depth * 0.19)) *
          unit(depth / 44);
      d[i] = d[src] * k + glint * 174;
      d[i + 1] = d[src + 1] * k + glint * 125 + 6;
      d[i + 2] = d[src + 2] * k + glint * 52 + 21;
      d[i + 3] = 255;
    }
  }
  // 水面と空で撮像ノイズが鏡写しにならないよう最後に加える。
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] += (random() - 0.5) * 5;
  return d;
}

export const photo = sunset;

/** 見本の一覧（入力の選択肢と同じ順） */
export interface Sample {
  id: string;
  w: number;
  h: number;
  draw: () => Uint8ClampedArray;
  /** 初めに選ぶ画素 [y, x] */
  at: [number, number];
}
export const SAMPLES: readonly Sample[] = [
  { id: 'chart', w: CHART_W, h: CHART_H, draw: chart, at: [100, 120] },
  { id: 'photo', w: PHOTO_W, h: PHOTO_H, draw: photo, at: [150, 230] },
  { id: 'screen', w: SCREEN_W, h: SCREEN_H, draw: screen, at: [80, 30] },
  { id: 'illust', w: ISLAND_W, h: ISLAND_H, draw: island, at: [96, 190] },
  { id: 'soda', w: SODA_W, h: SODA_H, draw: soda, at: [150, 100] },
];
