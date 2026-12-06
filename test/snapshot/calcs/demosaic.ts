/**
 * demosaic の計算の固定。demosaic（モザイク化・6 方式の補間・途中経過・後処理・ぼかし・誤差の指標）と
 * chart（テスト画像の生成）。入力はテスト画像から切り出した 20×20 と、式で作った 16×16。
 * client・params・描画は対象外
 */
import { CHART_H, CHART_W, makeChart, TILE, TILE_NAMES } from '../../../src/tools/demosaic/chart';
import {
  ahd,
  ahdSteps,
  bilinear,
  blur,
  cfaColor,
  DIRS,
  deltaE,
  demosaic,
  ha,
  haDirections,
  haGrad,
  METHODS,
  type Method,
  MHC,
  type Mosaic,
  medianChroma,
  mhc,
  mhcKernel,
  mosaic,
  nearest,
  newRgb,
  PATTERNS,
  type Pattern,
  type Rgb,
  reflect,
  score,
  srgbToLab,
  VNG_K1,
  VNG_K2,
  vng,
  vngPixel,
} from '../../../src/tools/demosaic/demosaic';
import type { Scenes } from '../support';

/** テスト画像は読むだけで書き換えない。作るのに時間がかかるので、使うときに 1 度だけ作る */
let CHART: Rgb | null = null;
const chart = (): Rgb => (CHART ??= makeChart());

/** テスト画像から w×h を切り出す */
function crop(x0: number, y0: number, w: number, h: number): Rgb {
  const c = chart(),
    o = newRgb(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        j = (y0 + y) * CHART_W + x0 + x;
      o.r[i] = c.r[j];
      o.g[i] = c.g[j];
      o.b[i] = c.b[j];
    }
  return o;
}
/** 区画ごとの切り出し（柵・30° の黒い縁・色の帯・ジーメンススターの中心） */
const CROPS: Record<string, () => Rgb> = {
  柵: () => crop(60, 40, 20, 20),
  縁30度: () => crop(53, TILE + 86, 20, 20),
  色の帯: () => crop(16, TILE + 22, 20, 20),
  スター中心: () => crop(2 * TILE + 54, 54, 20, 20),
};
/** 式で作った 16×16。滑らかな変化・縦の縞・斜めの縁・白飛びを含む */
function synth(): Rgb {
  const o = newRgb(16, 16);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const i = y * 16 + x;
      o.r[i] = 0.5 + 0.5 * Math.sin(x / 3);
      o.g[i] = x + y > 15 ? 0.9 : 0.15 + y / 40;
      o.b[i] = x % 4 < 2 ? 1 : 0.05;
    }
  return o;
}
/** 3 枚の面を 1 本の列にする（r・g・b の順。全部の値が 1 つの要約とハッシュに入る） */
const flat = (o: Rgb): Float32Array => {
  const f = new Float32Array(o.r.length * 3);
  f.set(o.r, 0);
  f.set(o.g, o.r.length);
  f.set(o.b, 2 * o.r.length);
  return f;
};
const mos = (im: Rgb, pat: Pattern = 'RGGB'): Mosaic => mosaic(im, pat);

const scenes: Scenes = {};

/* chart */
scenes['chart/定数'] = () => ({ TILE, CHART_W, CHART_H, TILE_NAMES });
scenes['chart/makeChart 文字なし'] = () => chart();
scenes['chart/makeChart 文字の区画を渡す'] = () => {
  const t = newRgb(TILE, TILE);
  for (let i = 0; i < t.r.length; i++) {
    t.r[i] = (i % 7) / 7;
    t.g[i] = (i % 5) / 5;
    t.b[i] = (i % 3) / 3;
  }
  return makeChart(t);
};

/* demosaic: 基本の関数 */
scenes['demosaic/PATTERNS・METHODS'] = () => ({ PATTERNS, METHODS });
scenes['demosaic/cfaColor'] = () =>
  Object.fromEntries(
    PATTERNS.map((p) => [p, [0, 1, 2, 3].map((y) => [0, 1, 2, 3].map((x) => cfaColor(p, x, y)).join(''))]),
  );
scenes['demosaic/reflect'] = () => ({
  内: [0, 3, 7].map((i) => reflect(i, 8)),
  負: [-1, -3, -7, -8, -10].map((i) => reflect(i, 8)),
  超過: [8, 9, 14, 15, 22].map((i) => reflect(i, 8)),
  幅1: [-3, 0, 5].map((i) => reflect(i, 1)),
  幅2: [-3, -1, 2, 3, 4].map((i) => reflect(i, 2)),
});
scenes['demosaic/newRgb'] = () => newRgb(3, 2);
scenes['demosaic/mosaic 4 並び'] = () => Object.fromEntries(PATTERNS.map((p) => [p, mos(synth(), p)]));

/* 6 方式の補間。4 並び × 式の画像と、並び 1 つ × 切り出し 4 つ */
const FN: Record<Method, (m: Mosaic) => Rgb> = { nearest, bilinear, mhc, ha, vng, ahd };
for (const k of METHODS) {
  scenes[`${k}/4 並び 式の画像`] = () => Object.fromEntries(PATTERNS.map((p) => [p, flat(FN[k](mos(synth(), p)))]));
  scenes[`${k}/切り出し RGGB`] = () =>
    Object.fromEntries(Object.entries(CROPS).map(([n, f]) => [n, flat(FN[k](mos(f())))]));
}
scenes['demosaic/demosaic 振り分け GBRG'] = () =>
  Object.fromEntries(METHODS.map((k) => [k, flat(demosaic(mos(CROPS.縁30度(), 'GBRG'), k))]));
scenes['demosaic/極小の画像'] = () => {
  const im = newRgb(2, 2);
  im.r.set([0.1, 0.2, 0.3, 0.4]);
  im.g.set([0.5, 0.6, 0.7, 0.8]);
  im.b.set([0.9, 0.1, 0.2, 0.3]);
  return Object.fromEntries(METHODS.map((k) => [k, flat(demosaic(mos(im), k))]));
};

/* MHC・Hamilton-Adams・VNG・AHD の途中 */
scenes['mhc/MHC 係数'] = () => MHC;
scenes['mhc/mhcKernel'] = () => {
  const m = mos(synth(), 'RGGB');
  return [0, 1].map((y) => [0, 1].map((x) => [0, 1, 2].map((k) => mhcKernel(m, x, y, k as 0 | 1 | 2))));
};
scenes['ha/haGrad'] = () => {
  const m = mos(CROPS.縁30度());
  return [
    [5, 5],
    [9, 9],
    [10, 8],
    [11, 10],
    [12, 11],
    [13, 12],
    [0, 0],
    [19, 19],
  ].map(([x, y]) => haGrad(m, x, y));
};
scenes['ha/haDirections'] = () => haDirections(mos(CROPS.縁30度()));
scenes['vng/DIRS・係数'] = () => ({ DIRS, VNG_K1, VNG_K2 });
scenes['vng/vngPixel'] = () => {
  const m = mos(CROPS.縁30度());
  return [
    [10, 10],
    [11, 10],
    [11, 11],
    [0, 0],
    [19, 19],
  ].map(([x, y]) => vngPixel(m, x, y));
};
scenes['ahd/srgbToLab'] = () =>
  [
    [0, 0, 0],
    [1, 1, 1],
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [0.5, 0.5, 0.5],
    [0.02, 0.02, 0.02],
    [2, -1, 0.3],
  ].map(([r, g, b]) => srgbToLab(r, g, b));
scenes['ahd/ahdSteps'] = () => {
  const s = ahdSteps(mos(CROPS.縁30度()));
  return { h: flat(s.h), v: flat(s.v), hh: s.hh, hv: s.hv, dir: s.dir };
};
scenes['ahd/ahd 式の画像で向きが分かれる'] = () => {
  const s = ahdSteps(mos(synth()));
  return { dir: s.dir, hh: s.hh, hv: s.hv };
};

/* 後処理・ぼかし・指標 */
scenes['median/medianChroma'] = () => {
  const m = mos(CROPS.スター中心()),
    a = bilinear(m);
  return { 回1: flat(medianChroma(m, a, 1)), 回3: flat(medianChroma(m, a, 3)), 回0: flat(medianChroma(m, a, 0)) };
};
scenes['blur/blur'] = () => ({
  σ0: flat(blur(synth(), 0)),
  σ0_6: flat(blur(synth(), 0.6)),
  σ1_5: flat(blur(synth(), 1.5)),
  σ4: flat(blur(synth(), 4)),
});
scenes['score/score'] = () => {
  const ref = CROPS.縁30度(),
    out = FN.bilinear(mos(ref)),
    nn = FN.nearest(mos(ref));
  return {
    bilinear: score(ref, out),
    nearest: score(ref, nn),
    border0: score(ref, out, 0),
    border8: score(ref, out, 8),
    rect: score(ref, out, 2, { x: 4, y: 4, w: 8, h: 8 }),
    同じ画像: score(ref, ref),
  };
};
scenes['score/deltaE'] = () => {
  const ref = CROPS.縁30度();
  return { bilinear: deltaE(ref, bilinear(mos(ref))), 同じ画像: deltaE(ref, ref) };
};

export default scenes;
