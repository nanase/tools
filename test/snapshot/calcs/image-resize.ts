/**
 * image-resize の計算の固定。resample（重みの表・拡大縮小・ドット絵向けの拡大・PSNR）と samples（見本の画像）。
 * 画像は決まった式で作った 16×16 前後と、見本の画像から切り出した小さな範囲。見本の全体は画素のハッシュだけを固定する。
 * client・mech・steps・genText（Canvas に描く文字の見本）は対象外
 */
import { createHash } from 'node:crypto';
import { mulberry32 } from '../../../src/lib/num/rng';
import {
  axis,
  cropImg,
  cubic,
  type Img,
  METHODS,
  type Method,
  methodOf,
  metric,
  mkImg,
  outSize,
  type Px,
  psnrOf,
  resample,
  step2x,
  step3x,
} from '../../../src/tools/image-resize/resample';
import { genChart, genFloor, genPixel, genScene, SAMPLES } from '../../../src/tools/image-resize/samples';
import type { Scenes } from '../support';

/** 滑らかな模様・斜めの縁・雑音を重ねた RGBA 画像 */
function image(w: number, h: number, seed: number): Img {
  const r = mulberry32(seed),
    d: Px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4,
        edge = x + y > w ? 90 : 0;
      d[i] = 128 + 100 * Math.sin(x / 3) + (r() - 0.5) * 30;
      d[i + 1] = 60 + 100 * Math.cos(y / 4) + edge;
      d[i + 2] = (x * 255) / w + (r() - 0.5) * 30;
      d[i + 3] = 255;
    }
  return mkImg(w, h, d);
}

/** 4 色だけのドット絵風の画像。色の一致の規則が働くよう、1 画素の斜めの線と角を入れる */
function dots(w: number, h: number): Img {
  const pal = [0xff000000, 0xff2030d0, 0xff30c060, 0xfff0d030],
    a = new Uint32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k =
        x === y ? 1 : x + y === w - 1 ? 2 : (x >> 2) + (y >> 2) === 5 && (x + y) % 3 === 0 ? 3 : x > 9 && y < 3 ? 1 : 0;
      a[y * w + x] = pal[k];
    }
  return mkImg(w, h, new Uint8ClampedArray(a.buffer));
}

const method = (id: string): Method => methodOf(id);
const FILTERS = METHODS.filter((m) => m.g === 'f');

/** 画像全体の画素の SHA-1 の先頭（大きな見本の全部の違いを見つける） */
const digest = (d: Uint8ClampedArray): string => createHash('sha1').update(d).digest('hex').slice(0, 12);

/** 見本の画像の要約: 大きさ・全体のハッシュ・左上・中央から切り出した 8×8 */
const sampleInfo = (img: Img) => ({
  w: img.w,
  h: img.h,
  sha: digest(img.d),
  topLeft: cropImg(img, 0, 0, 8, 8).d,
  center: cropImg(img, (img.w >> 1) - 4, (img.h >> 1) - 4, 8, 8).d,
});

const scenes: Scenes = {
  /* カーネルと手法の表 */
  'resample/METHODS メタ情報': () => METHODS.map((m) => ({ id: m.id, n: m.n, g: m.g, r: m.r, pix: m.pix ?? null })),
  'resample/カーネルの値': () =>
    METHODS.map((m) => ({
      id: m.id,
      k: [-3.5, -2.5, -2, -1.2, -1, -0.5, -0.25, 0, 0.25, 0.5, 1, 1.5, 2, 2.9, 3].map((x) => m.k(x)),
    })),
  'resample/cubic': () => [cubic(1, 0), cubic(0, 0.5), cubic(1 / 3, 1 / 3)].map((k) => [0, 0.3, 1, 1.5, 2].map(k)),
  'resample/methodOf': () => [methodOf('lanczos3').id, methodOf('eagle').id, methodOf('ない手法').id, methodOf('').id],
  'resample/outSize': () => [
    outSize({ w: 16, h: 12 }, 1),
    outSize({ w: 16, h: 12 }, 2.5),
    outSize({ w: 16, h: 12 }, 0.3),
    outSize({ w: 16, h: 12 }, 0.01),
    outSize({ w: 1, h: 1 }, 0.1),
  ],

  /* 重みの表 */
  'resample/axis 拡大': () =>
    FILTERS.map((m) => {
      const a = axis(8, 2.5, m, 0, 20, true);
      return { id: m.id, st: a.st, ix: a.ix, wt: a.wt };
    }),
  'resample/axis 縮小 アンチエイリアスの有無': () =>
    ['box', 'bilinear', 'catrom', 'lanczos3'].map((id) => ({
      id,
      aa: [axis(16, 0.4, method(id), 0, 6, true)].map((a) => ({ st: a.st, ix: a.ix, wt: a.wt })),
      raw: [axis(16, 0.4, method(id), 0, 6, false)].map((a) => ({ st: a.st, ix: a.ix, wt: a.wt })),
    })),
  'resample/axis 窓と端': () => {
    const a = axis(5, 3, method('mitchell'), 10, 4, true),
      b = axis(5, 3, method('bilinear'), -3, 5, true),
      c = axis(1, 4, method('lanczos2'), 0, 4, true);
    return { a, b, c };
  },

  /* フィルタで拡大・縮小 */
  'resample/resample 拡大 全フィルタ': () => {
    const img = image(12, 10, 1);
    return Object.fromEntries(FILTERS.map((m) => [m.id, resample(img, 2.5, m, { x: 0, y: 0, w: 30, h: 25 })]));
  },
  'resample/resample 縮小 全フィルタ': () => {
    const img = image(16, 16, 2);
    return Object.fromEntries(FILTERS.map((m) => [m.id, resample(img, 0.37, m, { x: 0, y: 0, w: 6, h: 6 })]));
  },
  'resample/resample 縮小 アンチエイリアスなし': () => {
    const img = image(16, 16, 2);
    return Object.fromEntries(
      ['nearest', 'bilinear', 'catrom', 'lanczos3'].map((id) => [
        id,
        resample(img, 0.37, method(id), { x: 0, y: 0, w: 6, h: 6 }, { aa: false }),
      ]),
    );
  },
  'resample/resample リニア RGB': () => {
    const img = image(16, 16, 3);
    return {
      up: resample(img, 2, method('bilinear'), { x: 0, y: 0, w: 32, h: 32 }, { lin: true }),
      upSrgb: resample(img, 2, method('bilinear'), { x: 0, y: 0, w: 32, h: 32 }),
      down: resample(img, 0.5, method('box'), { x: 0, y: 0, w: 8, h: 8 }, { lin: true }),
      downSrgb: resample(img, 0.5, method('box'), { x: 0, y: 0, w: 8, h: 8 }),
    };
  },
  'resample/resample 窓': () => {
    const img = image(16, 16, 4),
      full = resample(img, 3, method('catrom'), { x: 0, y: 0, w: 48, h: 48 }),
      part = resample(img, 3, method('catrom'), { x: 20, y: 11, w: 9, h: 7 });
    /* 窓の結果は全体の同じ範囲と同じになる */
    const same = Array.from({ length: 7 }, (_, y) =>
      Array.from({ length: 9 }, (_, x) =>
        [0, 1, 2, 3].every((c) => full[((y + 11) * 48 + x + 20) * 4 + c] === part[(y * 9 + x) * 4 + c]),
      ).every(Boolean),
    ).every(Boolean);
    return { part, same };
  },
  'resample/resample 等倍と極端な倍率': () => {
    const img = image(8, 8, 5);
    return {
      x1: resample(img, 1, method('lanczos3'), { x: 0, y: 0, w: 8, h: 8 }),
      tiny: resample(img, 0.125, method('lanczos3'), { x: 0, y: 0, w: 1, h: 1 }),
      wide: resample(img, 8, method('bilinear'), { x: 0, y: 0, w: 64, h: 4 }),
    };
  },
  'resample/resample 1 画素の画像': () => {
    const img = mkImg(1, 1, Uint8ClampedArray.from([200, 100, 50, 255]));
    return ['nearest', 'box', 'lanczos3'].map((id) => resample(img, 3, method(id), { x: 0, y: 0, w: 3, h: 3 }));
  },

  /* ドット絵向けの拡大 */
  'resample/step2x step3x': () => {
    const w = 8,
      h = 8,
      a = new Uint32Array(dots(w, h).d.buffer);
    return { scale2x: step2x(w, h, a, false), eagle: step2x(w, h, a, true), scale3x: step3x(w, h, a) };
  },
  'resample/resample ドット絵 拡大': () => {
    const img = dots(16, 12);
    return Object.fromEntries(
      (['scale2x', 'scale3x', 'eagle'] as const).flatMap((id) =>
        [1.5, 2, 3, 4, 5, 7.3].map((s) => {
          const [w, h] = outSize(img, s);
          return [`${id} x${s}`, resample(img, s, method(id), { x: 0, y: 0, w, h })];
        }),
      ),
    );
  },
  'resample/resample ドット絵 窓と縮小': () => {
    const img = dots(16, 12);
    return {
      win: resample(img, 3, method('scale3x'), { x: 10, y: 7, w: 12, h: 9 }),
      shrink: resample(img, 0.5, method('scale2x'), { x: 0, y: 0, w: 8, h: 6 }),
      one: resample(img, 1, method('eagle'), { x: 0, y: 0, w: 16, h: 12 }),
    };
  },

  /* 切り出しと PSNR */
  'resample/cropImg psnrOf': () => {
    const a = image(16, 16, 6),
      c = cropImg(a, 3, 4, 5, 6),
      b = resample(a, 1, method('nearest'), { x: 0, y: 0, w: 16, h: 16 });
    return {
      c: { w: c.w, h: c.h, d: c.d },
      same: psnrOf(a.d, b),
      diff: psnrOf(a.d, image(16, 16, 7).d),
    };
  },
  'resample/metric 拡大': () => {
    const img = image(16, 16, 8);
    return FILTERS.map((m) => ({ id: m.id, psnr: metric('metric-up', img, 2, m) }));
  },
  'resample/metric 縮小と設定': () => {
    const img = image(16, 16, 9);
    return {
      down: ['box', 'bilinear', 'lanczos3'].map((id) => metric('metric-down', img, 0.5, method(id))),
      noAa: ['bilinear', 'lanczos3'].map((id) => metric('metric-down', img, 0.5, method(id), { aa: false })),
      lin: ['bilinear', 'lanczos3'].map((id) => metric('metric-down', img, 0.5, method(id), { lin: true })),
      eq: metric('metric-eq', img, 1, method('bilinear')),
      cached: metric('metric-down', img, 0.5, method('box')),
    };
  },
  'resample/metric ドット絵と大きな画像の中央': () => {
    const big = image(300, 220, 10);
    return {
      pix: metric('metric-pix', dots(16, 12), 2, method('scale2x')),
      big: [metric('metric-big', big, 2, method('bilinear')), metric('metric-big', big, 0.5, method('catrom'))],
    };
  },

  /* 見本の画像 */
  'samples/SAMPLES': () => SAMPLES.map((s) => ({ ...s })),
  'samples/genScene': () => sampleInfo(genScene()),
  'samples/genPixel': () => {
    const img = genPixel();
    return { ...sampleInfo(img), all: img.d };
  },
  'samples/genChart': () => sampleInfo(genChart()),
  'samples/genFloor': () => sampleInfo(genFloor()),
};

export default scenes;
