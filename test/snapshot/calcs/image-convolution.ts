/**
 * image-convolution の計算の固定。image（畳み込み・相互相関・端の扱い 4 種・核の見本 13 種・分離・勾配・
 * 表示の変換・メディアン・FFT による畳み込み・核の周波数特性）と chart（テスト画像）。
 * 画像は 16×16 に決まった式と種付きの乱数で作る。client・params・描画は対象外
 */
import { mulberry32 } from '../../../src/lib/num/rng';
import { testChart } from '../../../src/tools/image-convolution/chart';
import {
  binom1,
  conv2,
  conv2fft,
  conv2sep,
  type Edge,
  extend,
  fft2,
  fromRGBA,
  gauss1,
  gradMag,
  type Img,
  type Kernel,
  type KernelName,
  kernel,
  kspec,
  ksum,
  median,
  outer,
  type Show,
  separate,
  terms,
  toRGBA,
} from '../../../src/tools/image-convolution/image';
import type { Scenes } from '../support';

const EDGES: Edge[] = ['zero', 'clamp', 'mirror', 'wrap'];
const NAMES: KernelName[] = [
  'id',
  'box',
  'disk',
  'gauss',
  'motion',
  'sharpen',
  'unsharp',
  'edge',
  'laplace',
  'sobelx',
  'sobely',
  'emboss',
  'shift',
];

/** 16×16 の灰色画像: 'step' は縦の境目と斜めの線、'noise' は種付きの乱数、'imp' は中央の点 */
function img(kind: 'step' | 'noise' | 'imp' | 'ramp', w = 16, h = 16): Img {
  const v = new Float32Array(w * h),
    r = mulberry32(5);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      v[i] =
        kind === 'step'
          ? (x >= w / 2 ? 0.8 : 0.2) + (x - y === 3 ? 0.15 : 0)
          : kind === 'noise'
            ? r()
            : kind === 'imp'
              ? x === w >> 1 && y === h >> 1
                ? 1
                : 0
              : (x + 2 * y) / (w + 2 * h);
    }
  return { w, h, v };
}
const kern = (w: number, h: number, a: number[]): Kernel => ({ w, h, v: Float32Array.from(a) });

const scenes: Scenes = {};

/* kernel */
for (const n of NAMES)
  scenes[`kernel/kernel ${n}`] = () => {
    const k = kernel(n);
    return { w: k.w, h: k.h, v: k.v, 和: ksum(k) };
  };
scenes['kernel/kernel 引数を変える'] = () => ({
  box7: kernel('box', 7).v,
  box偶数: [kernel('box', 4).w, kernel('disk', 6).w, kernel('motion', 8).w],
  disk7: kernel('disk', 7).v,
  gauss: kernel('gauss', 5, 0.8).v,
  gauss大: kernel('gauss', 5, 2.5).w,
  unsharp: kernel('unsharp', 5, 1, 2.5).v,
  sharpen: kernel('sharpen', 3, 1, 3).v,
});
scenes['kernel/gauss1・binom1'] = () => ({
  gauss: [0.3, 1, 2.2].map((s) => gauss1(s)),
  binom: [0, 1, 4, 10].map((n) => binom1(n)),
});
scenes['kernel/outer'] = () => outer([1, 2, 3], [4, 5]);
scenes['kernel/ksum'] = () => NAMES.map((n) => ksum(kernel(n)));
scenes['kernel/separate'] = () =>
  Object.fromEntries(
    NAMES.map((n) => {
      const s = separate(kernel(n));
      return [n, s ? { a: s.a, b: s.b } : null];
    }),
  );
scenes['kernel/separate 境目'] = () => ({
  ゼロ: separate(kern(3, 3, new Array(9).fill(0))),
  許容を緩く: separate(kern(2, 2, [1, 2, 3, 4.01]), 0.1),
  許容を厳しく: separate(kern(2, 2, [1, 2, 3, 4.01]), 1e-9),
  外積: separate(outer([1, -2, 1], [3, 0, -3])),
});

/* conv2 */
for (const e of EDGES)
  scenes[`conv2/conv2 端 ${e}`] = () =>
    Object.fromEntries(
      (['box', 'sobelx', 'shift', 'laplace'] as KernelName[]).map((n) => [n, conv2(img('step'), kernel(n), e).v]),
    );
scenes['conv2/conv2 核の見本 全部（端は clamp）'] = () =>
  Object.fromEntries(NAMES.map((n) => [n, conv2(img('noise'), kernel(n)).v]));
scenes['conv2/conv2 インパルスで核が出る'] = () => {
  const k = kernel('sobelx'),
    r = conv2(img('imp'), k);
  /* 中央の 3×3 を行ごとに */
  return [7, 8, 9].map((y) => [7, 8, 9].map((x) => r.v[y * 16 + x]));
};
scenes['conv2/conv2 相互相関と畳み込み'] = () => {
  const k = kernel('shift'),
    x = img('imp');
  return { 畳み込み: conv2(x, k, 'zero', false).v, 相互相関: conv2(x, k, 'zero', true).v };
};
scenes['conv2/conv2 大きさの違う画像と核'] = () => ({
  細長い: conv2(img('noise', 20, 4), kernel('box', 5), 'mirror').v,
  核が大きい: conv2(img('noise', 4, 4), kernel('box', 9), 'mirror').v,
  核が大きい_wrap: conv2(img('noise', 4, 4), kernel('box', 9), 'wrap').v,
  一画素: conv2({ w: 1, h: 1, v: Float32Array.from([0.5]) }, kernel('box', 3), 'mirror').v,
});
scenes['conv2/terms'] = () => {
  const x = img('noise'),
    k = kernel('sobelx');
  return {
    中: terms(x, k, 8, 8),
    角: terms(x, k, 0, 0, 'zero'),
    mirror: terms(x, k, 15, 15, 'mirror'),
    wrap: terms(x, k, 0, 15, 'wrap'),
    相関: terms(x, k, 4, 4, 'clamp', true),
    和は畳み込みの値: terms(x, k, 8, 8).sum === conv2(x, k).v[8 * 16 + 8],
  };
};
scenes['conv2/conv2sep は conv2 と同じ'] = () => {
  const x = img('noise'),
    g = gauss1(1.2),
    b = binom1(4);
  const a = conv2sep(x, g, b, 'mirror'),
    c = conv2(x, outer(g, b), 'mirror');
  return { sep: a.v, 差の最大: Math.max(...a.v.map((v, i) => Math.abs(v - c.v[i]))) < 1e-5 };
};
scenes['conv2/gradMag'] = () => {
  const x = img('step');
  return gradMag(conv2(x, kernel('sobelx')), conv2(x, kernel('sobely'))).v;
};

/* 変換と補助 */
for (const [s, g] of [
  ['clip', 1],
  ['signed', 0.5],
  ['abs', 0.5],
] as [Show, number][])
  scenes[`image/toRGBA ${s}`] = () => toRGBA(conv2(img('step'), kernel('sobelx')), s, g);
scenes['image/toRGBA 出力先を渡す'] = () => {
  const out = new Uint8ClampedArray(16 * 16 * 4).fill(7),
    r = toRGBA(img('ramp'), 'clip', 1, out);
  return { 同じ配列: r === out, r };
};
scenes['image/fromRGBA'] = () => {
  const d = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 128, 128, 128, 255]);
  return fromRGBA(d, 2, 2);
};
scenes['image/median'] = () => ({
  n3: median(img('noise'), 3).v,
  n5_mirror: median(img('noise'), 5, 'mirror').v,
  n4偶数: median(img('step'), 4, 'zero').v,
  n1: median(img('noise'), 1).v,
});
scenes['image/extend'] = () => {
  const x = img('ramp', 4, 4);
  return Object.fromEntries(EDGES.map((e) => [e, extend(x, 2, e)]));
};

/* FFT */
scenes['fft/fft2 往復'] = () => {
  const n = 16 * 16,
    x = img('noise'),
    re = Float64Array.from(x.v),
    im = new Float64Array(n);
  fft2(16, 16, re, im);
  const sp = { re: re.slice(), im: im.slice() };
  fft2(16, 16, re, im, true);
  return { 周波数: sp, 戻り: re.map((v) => v / n), 戻り虚部: im };
};
scenes['fft/fft2 縦横が違う'] = () => {
  const re = Float64Array.from({ length: 8 * 4 }, (_, i) => Math.sin(i)),
    im = new Float64Array(32);
  fft2(8, 4, re, im);
  return { re, im };
};
scenes['fft/conv2fft は wrap の conv2 と同じ'] = () => {
  const x = img('noise'),
    k = kernel('gauss', 5, 1.2),
    a = conv2fft(x, k),
    b = conv2(x, k, 'wrap');
  return { fft: a.v, 差が小さい: Math.max(...a.v.map((v, i) => Math.abs(v - b.v[i]))) < 1e-5 };
};
scenes['fft/conv2fft 核の見本'] = () =>
  Object.fromEntries(
    (['sobelx', 'laplace', 'disk', 'shift'] as KernelName[]).map((n) => [n, conv2fft(img('step'), kernel(n)).v]),
  );
scenes['fft/kspec'] = () =>
  Object.fromEntries(
    (['id', 'box', 'gauss', 'edge', 'sobelx', 'motion'] as KernelName[]).map((n) => [n, kspec(kernel(n), 16)]),
  );
scenes['fft/kspec 既定の大きさ'] = () => kspec(kernel('gauss'));

/* chart */
scenes['chart/testChart 文字なし'] = () => testChart(null);
scenes['chart/testChart 文字の区画を渡す'] = () =>
  testChart(Float32Array.from({ length: 64 * 64 }, (_, i) => (i % 9) / 9));

export default scenes;
