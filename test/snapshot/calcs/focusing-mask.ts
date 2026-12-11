/**
 * focusing-mask の計算の固定。color（星の色）・fft2（2 次元 FFT と点像の足し込み）・mask（開口とマスクの透過率）・
 * geometry（区画の重心と像の位置・読み値）・optics（瞳・波面・点像）・camera（画素への積分・シーイング・表示の色）・
 * source（二重星・星団・光源の標本化と畳み込み）・measure（光条の位置・HFD）。
 * 点像は FFT の大きさ 64・像 32×32・波長 3 帯に絞る。
 * 対象外: engine・pool・worker（計算の実行と並列化）・plot（描画）・params、
 * client・state・render・image-input・panels・camera-view・results・focus・zoom（DOM・描画・ページの状態）
 */

import { cmf } from '../../../src/lib/gfx/color';
import { bin, seeing, toRgba } from '../../../src/tools/focusing-mask/camera';
import { planck, starBands } from '../../../src/tools/focusing-mask/color';
import { fft2d, psfAdd } from '../../../src/tools/focusing-mask/fft2';
import { reading, sections, spot } from '../../../src/tools/focusing-mask/geometry';
import {
  keyOf,
  type Mask,
  type MaskKind,
  rasterize,
  type Scope,
  transmit,
} from '../../../src/tools/focusing-mask/mask';
import { fitBahtinov, hfd, spikeOffset } from '../../../src/tools/focusing-mask/measure';
import {
  type Aberr,
  alphaFor,
  gradWave,
  type Img,
  type Optics,
  type PsfOpts,
  psf,
  pupil,
  wave,
} from '../../../src/tools/focusing-mask/optics';
import { cluster, convolve, doubleStar, type Plane, rng, sample } from '../../../src/tools/focusing-mask/source';
import { cleaned } from '../calc-util';
import type { Scenes } from '../support';

const scenes: Scenes = {};

const SC: Scope = { obs: 0.3, vanes: 4, vw: 0.03 };
const KINDS: MaskKind[] = ['none', 'bahtinov', 'tri', 'carey', 'hartmann', 'scheiner', 'jwst', 'image'];
const mask = (kind: MaskKind, p: Partial<Mask> = {}): Mask => ({
  kind,
  p: 0.12,
  th: (20 * Math.PI) / 180,
  duty: 0.5,
  bar: 0.04,
  rot: 0.3,
  holes: 3,
  hd: 0.2,
  hr: 0.6,
  img:
    kind === 'image'
      ? { n: 4, a: Float32Array.from([1, 0, 1, 0, 0, 1, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1]), key: 'checker' }
      : undefined,
  ...p,
});
const AB: Aberr = { a0: 0.05, a45: 0.02, cx: 0.03, cy: -0.02, sph: 0.04 };
const OPT: PsfOpts = { N: 64, M: 32, alpha: alphaFor(100, 450) };
const OPTICS: Optics = { D: 100, f: 500, dz: 0 };

/** 点像（ピントのずれ dz µm） */
function makePsf(kind: MaskKind, dz: number, ab?: Aberr, smear = 4): Img {
  const P = pupil(SC, mask(kind), OPT, 100, 450, ab);
  return psf({ ...OPTICS, dz }, P, starBands(5800, 3, 450, 650), OPT, smear);
}

/* color */
scenes['color/cmf と planck'] = () => ({
  cmf: [380, 450, 550, 600, 700, 800].map(cmf),
  planck: [400, 550, 700].map((nm) => [3000, 6500, 15000].map((T) => planck(nm, T))),
});
scenes['color/starBands'] = () => ({
  五千: starBands(5000, 5),
  白: starBands(6500, 3),
  一つ: starBands(4000, 1),
  範囲指定: starBands(12000, 4, 450, 650),
});

/* fft2 */
const field = (N: number) => {
  const re = new Float64Array(N * N),
    im = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) {
    re[i] = Math.sin(i * 0.7) + (i % 5) * 0.1;
    im[i] = Math.cos(i * 0.3);
  }
  return { re, im };
};
scenes['fft2/fft2d 往復'] = () => {
  const { re, im } = field(8),
    r0 = re.slice(),
    i0 = im.slice();
  fft2d(8, re, im);
  const fr = re.slice(),
    fi = im.slice();
  fft2d(8, re, im, true);
  return {
    順: [fr, fi],
    往復の差:
      Math.max(...Array.from(re, (v, i) => Math.abs(v - r0[i])), ...Array.from(im, (v, i) => Math.abs(v - i0[i]))) <
      1e-12,
  };
};
scenes['fft2/psfAdd'] = () => {
  const { re, im } = field(16),
    out = new Float64Array(8 * 8);
  for (let i = 0; i < 16 * 16; i++) {
    const y = Math.floor(i / 16);
    if (y > 3 && y < 12) re[i] = im[i] = 0;
  }
  psfAdd(16, re, im, 3, 8, out, 0.5);
  psfAdd(16, field(16).re, new Float64Array(256), 3, 8, out, 1);
  return out;
};
scenes['fft2/N が 2 の累乗でない'] = () => {
  try {
    fft2d(6, new Float64Array(36), new Float64Array(36));
    return 'ok';
  } catch (e) {
    return String(e);
  }
};

/* mask */
scenes['mask/keyOf'] = () => ({
  画像あり: keyOf(mask('image')),
  画像なし: keyOf(mask('bahtinov')),
});
scenes['mask/rasterize 種類ごと'] = () => Object.fromEntries(KINDS.map((k) => [k, rasterize(24, SC, mask(k))]));
scenes['mask/rasterize 筒の形と向き'] = () => ({
  遮蔽もスパイダーもなし: rasterize(16, { obs: 0, vanes: 0, vw: 0 }, mask('none')),
  三本: rasterize(16, { obs: 0.2, vanes: 3, vw: 0.05 }, mask('none')),
  バーティノフ反転: rasterize(24, SC, mask('bahtinov', { flip: true })),
  キャリー_th2: rasterize(24, SC, mask('carey', { th2: 0.2 })),
  画像で開口全体: rasterize(16, SC, mask('image', { whole: true })),
  ハルトマン5穴: rasterize(24, SC, mask('hartmann', { holes: 5 })),
});
scenes['mask/transmit 点'] = () => ({
  中心: transmit(0, 0, SC, mask('bahtinov'), 0.05),
  縁: [0.99, 1.0, 1.01].map((x) => transmit(x, 0, { obs: 0, vanes: 0, vw: 0 }, mask('none'), 0.02)),
  遮蔽の中: transmit(0.1, 0.1, SC, mask('none'), 0.05),
  画像なし: transmit(0.2, 0.2, SC, { ...mask('image'), img: undefined, whole: true }, 0.05),
  画像の外: transmit(1.2, 0, SC, mask('image', { whole: true }), 0.05),
});

/* geometry */
scenes['geometry/sections'] = () => {
  const out: Record<string, unknown> = {};
  for (const k of KINDS.filter((v) => v !== 'jwst' && v !== 'image')) out[k] = sections(SC, mask(k), AB, 100);
  out.収差なし = sections(SC, mask('bahtinov'), undefined, 100);
  out.トライ = sections(SC, mask('tri', { flip: true }), undefined, 100);
  return out;
};
scenes['geometry/spot と reading'] = () => {
  const out: Record<string, unknown> = {};
  for (const k of ['bahtinov', 'tri', 'carey', 'hartmann', 'scheiner', 'none'] as MaskKind[]) {
    const S = sections(SC, mask(k, { th2: undefined }), undefined, 100);
    out[k] = {
      spot: spot(S[0], 100, 500, 100).map((v) => (Math.abs(v) < 1e-9 ? 0 : v)),
      reading: [-200, 0, 150].map((dz) => reading(k, S, 100, 500, dz).v),
    };
  }
  return out;
};

/* optics */
scenes['optics/wave と gradWave'] = () => ({
  wave: [
    [0, 0],
    [0.5, 0.2],
    [-0.3, 0.8],
    [1, 0],
  ].map(([x, y]) => wave(AB, x, y)),
  gradWave: [
    [0, 0],
    [0.5, 0.2],
    [-0.3, 0.8],
  ].map(([x, y]) => gradWave(AB, x, y)),
  alphaFor: [alphaFor(100, 450), alphaFor(200, 400, 1.5)],
});
scenes['optics/pupil'] = () => {
  const a = pupil(SC, mask('bahtinov'), OPT, 100, 450),
    b = pupil(SC, mask('none'), OPT, 100, 450, AB);
  return { a: { n: a.n, px: a.px, t: a.t, w: a.w }, b: { n: b.n, px: b.px, t: b.t, w: b.w } };
};
scenes['optics/psf 合焦と錯乱'] = () => ({
  合焦: makePsf('none', 0),
  ずれ: makePsf('none', 150),
  逆向き: makePsf('none', -150),
});
scenes['optics/psf マスクと収差'] = () => ({
  バーティノフ: makePsf('bahtinov', 100),
  トライ: makePsf('tri', 0),
  収差つき: makePsf('none', 0, AB),
  引き伸ばさない: makePsf('carey', 0, undefined, 1),
});
scenes['optics/psf 帯の幅を渡す'] = () => {
  const P = pupil(SC, mask('hartmann'), OPT, 100, 450);
  return psf(OPTICS, P, starBands(4000, 2, 450, 650), OPT, 3, 30);
};

/* camera */
scenes['camera/bin'] = () => {
  const p = makePsf('none', 120);
  return {
    二倍: bin(p, p.px * 2, 12),
    等倍: bin(p, p.px, 32),
    細かく: bin(p, p.px / 2, 20),
    小数: bin(p, p.px * 1.5, 16),
  };
};
scenes['camera/seeing'] = () => {
  const p = makePsf('none', 0);
  return { なし: seeing(p, 0) === p, 小: seeing(p, p.px * 2), 大: seeing(p, p.px * 6, 3) };
};
scenes['camera/toRgba'] = () => {
  const p = makePsf('bahtinov', 0);
  return { lin: toRgba(p, 20), asinh: toRgba(p, 20, 'asinh'), soft: toRgba(p, 5, 'asinh', 0.2), 暗い: toRgba(p, 0) };
};

/* source */
scenes['source/星'] = () => ({
  二重星: doubleStar(2, 1.5, 5000, 8000),
  星団: cluster(0.01, 20),
  種を変える: cluster(0.01, 6, 3),
  rng: Array.from(
    { length: 4 },
    (
      (r) => () =>
        r()
    )(rng(5)),
  ),
});
scenes['source/sample'] = () => {
  const a = Float32Array.from({ length: 6 * 5 }, (_, i) => ((i * 7) % 11) / 10);
  const raster = (du: number, u0 = 0, v0 = 0): Plane => ({ kind: 'raster', w: 6, h: 5, a, u0, v0, du });
  return {
    星: sample({ kind: 'stars', pts: Float64Array.from([4.3, 5.2, 1, 0.2, 7.9, 0.5, 20, 1, 2]) }, 8),
    大きい格子: sample(raster(2, -1, -1), 5),
    小さい格子: sample(raster(0.5, 1, 1), 8),
    等倍: sample(raster(1, -1, 0), 8),
  };
};
scenes['source/convolve'] = () => {
  const nk = 6,
    R = 10,
    o = new Float64Array((R + nk) ** 2),
    K = new Float64Array(nk * nk);
  o[8 * (R + nk) + 9] = 1;
  o[5 * (R + nk) + 5] = 2;
  for (let i = 0; i < nk * nk; i++) K[i] = (i % 7) / 10;
  return convolve(o, K, nk, R);
};

/* measure */
scenes['measure/光条と HFD'] = () => {
  const p = makePsf('bahtinov', 80),
    I = p.g,
    th = mask('bahtinov').th,
    rot = mask('bahtinov').rot;
  const none = makePsf('none', 60).g;
  return {
    spike: [0, 1, 2].map((k) => spikeOffset(I, 32, rot + k * 0.5, 4, 14, 3)),
    c0: spikeOffset(I, 32, rot, 4, 14, 3, 0.5),
    fit: fitBahtinov(I, 32, rot, th, 4, 14, 3),
    hfd: [hfd(none, 32), hfd(makePsf('none', 200).g, 32), hfd(new Float64Array(64), 8)],
  };
};
/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['geometry/sections']);

export default scenes;
