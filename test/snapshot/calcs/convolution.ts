/**
 * convolution の計算の固定。conv（信号の形・畳み込みと相関・滑らせた積・円状畳み込み・スペクトル・平均と分散）。
 * 信号は離散（dt = 1）と連続（dt = 0.1）の小さな格子。fig・params（描画と設定）は対象外
 */
import {
  area,
  at,
  cconv,
  conv,
  corr,
  dft,
  flip,
  moments,
  mulberry,
  pow2,
  type Shape,
  shape,
  sig,
  slide,
  spectrum,
  sumOf,
  tEnd,
} from '../../../src/tools/convolution/conv';
import type { Scenes } from '../support';

const SHAPES: Shape[] = ['rect', 'tri', 'exp', 'gauss', 'delta', 'echo', 'step', 'burst', 'comb', 'noise', 'dice'];

const scenes: Scenes = {};

/* shape: 形ごとに、離散と連続で 24 点ずつ。面積をそろえた版も見る */
for (const k of SHAPES) {
  scenes[`shape/${k} 離散`] = () => shape(k, 4, -6, 24, 1);
  scenes[`shape/${k} 連続`] = () => shape(k, 0.8, -1, 24, 0.1);
}
scenes['shape/面積をそろえる'] = () => ({
  gauss: shape('gauss', 1.5, -5, 40, 0.25, true),
  rect: shape('rect', 2, 0, 40, 0.25, true),
  零の面積: shape('delta', 1, 5, 4, 1, true),
});
scenes['shape/mulberry'] = () => {
  const r = mulberry(123);
  return Array.from({ length: 6 }, () => r());
};

/* 基本の畳み込みと相関 */
scenes['conv/離散の畳み込み'] = () => {
  const x = sig(0, 1, [1, 2, 3, 0, -1]),
    h = sig(-1, 1, [0.5, 1, 0.5]);
  const y = conv(x, h);
  return { y, tEnd: tEnd(y), 交換: conv(h, x) };
};
scenes['conv/連続の畳み込み'] = () => {
  const x = shape('rect', 1, 0, 20, 0.1),
    h = shape('exp', 0.5, 0, 30, 0.1);
  const y = conv(x, h);
  return { y, area: area(y), 積の面積: area(x) * area(h) };
};
scenes['conv/インパルスは恒等'] = () => {
  const x = shape('burst', 7, 0, 20, 1),
    d = shape('delta', 1, 0, 1, 1);
  return conv(x, d);
};
scenes['conv/dt の不一致は例外'] = () => {
  try {
    conv(sig(0, 1, [1]), sig(0, 0.5, [1]));
    return 'ok';
  } catch (e) {
    return (e as Error).message;
  }
};
scenes['conv/空に近い入力'] = () => ({
  零だけ: conv(sig(0, 1, [0, 0, 0]), sig(0, 1, [1, 2])),
  長さ1: conv(sig(2, 1, [3]), sig(-1, 1, [4])),
});
scenes['corr/相関と反転'] = () => {
  const x = sig(0, 1, [0, 1, 3, 1, 0, 0]),
    h = sig(0, 1, [1, 3, 1]);
  return { corr: corr(x, h), flip: flip(sig(1, 0.5, [1, 2, 3, 4])), 反転の反転: flip(flip(h)) };
};

/* at・area・slide */
scenes['at/格子の間と外'] = () => {
  const s = sig(1, 0.5, [0, 2, 4, 1]);
  return [-1, 0.99, 1, 1.25, 1.5, 2.2, 2.5, 2.51, 3].map((t) => at(s, t));
};
scenes['area/面積'] = () => ({
  離散: area(sig(0, 1, [1, 2, 3])),
  連続: area(sig(0, 0.1, [1, 2, 3])),
  空: area(sig(0, 1, [])),
});
scenes['slide/滑らせた位置'] = () => {
  const x = shape('rect', 3, 0, 24, 0.25),
    h = shape('tri', 1, -1, 12, 0.25);
  const y = conv(x, h);
  return [-0.5, 0, 1.25, 2.9, 5].map((t) => {
    const s = slide(x, h, t);
    return { t, area: s.area, 畳み込み: at(y, t), hf: s.hf, p: s.p };
  });
};

/* 円状畳み込みと DFT */
scenes['cconv/円状畳み込み'] = () => ({
  L8: cconv([1, 2, 3, 4], [1, 0, -1], 8),
  折り返し: cconv([1, 2, 3, 4, 5], [1, 1, 1], 4),
  負の添字: cconv([1, 2], [3], 3),
});
scenes['dft/L 点の DFT'] = () => {
  const a = dft([1, 0, 0, 0], 8),
    b = dft([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 8),
    c = dft([1, 0, -1, 0, 1, 0, -1, 0], 8);
  return { インパルス: a, 折り返し: b, 余弦の大きさ: Array.from(c.re, (re, k) => Math.hypot(re, c.im[k])) };
};
scenes['dft/畳み込み定理'] = () => {
  const x = sig(0, 1, [1, 2, 3, 4, 0, 0, 0, 0]),
    h = sig(0, 1, [1, -1, 2, 0, 0, 0, 0, 0]);
  const X = dft(x.v, 16),
    H = dft(h.v, 16),
    Y = dft(conv(x, h).v, 16);
  return {
    積の実部: Array.from(X.re, (_, k) => X.re[k] * H.re[k] - X.im[k] * H.im[k]),
    Yの実部: Y.re,
    積の虚部: Array.from(X.im, (_, k) => X.re[k] * H.im[k] + X.im[k] * H.re[k]),
    Yの虚部: Y.im,
  };
};
scenes['pow2/2 の累乗'] = () => [0, 1, 2, 3, 5, 8, 9, 100, 1000].map(pow2);
scenes['spectrum/振幅スペクトル'] = () => {
  const s = shape('gauss', 1.2, -8, 32, 0.5),
    x = shape('rect', 3, 0, 16, 1),
    h = shape('tri', 2, -2, 16, 1);
  const y = conv(x, h);
  return {
    gauss: spectrum(s, 64),
    離散の矩形: spectrum(x, 32),
    積: Array.from(spectrum(x, 64), (v, k) => v * spectrum(h, 64)[k]),
    畳み込みの後: spectrum(y, 64),
  };
};

/* sumOf・moments */
scenes['sumOf/サイコロの和'] = () => {
  const p = shape('dice', 1, 0, 8, 1);
  return [1, 2, 3].map((n) => {
    const s = sumOf(p, n);
    return { n, s, ...moments(s) };
  });
};
scenes['moments/平均と分散'] = () => ({
  gauss: moments(shape('gauss', 2, -12, 41, 0.5)),
  矩形: moments(shape('rect', 4, 0, 10, 1)),
  指数: moments(shape('exp', 3, 0, 60, 0.25, true)),
});

export default scenes;
