/**
 * reverb の計算の固定。room（材料・部屋の例・Sabine と Eyring・残響の諸量）・image（鏡像法・経路・波面）・
 * ir（帯域の重み・インパルス応答の合成・減衰曲線と ISO 3382 の指標・エコー・畳み込み・楽器のページの遅延網の応答）。
 * 応答は標本化周波数 8 kHz・0.6 s 前後の短さにし、鏡像の数も絞る。
 * audio（Web Audio）・worker・view（Canvas 描画）・dry・guitar-dry（音源の合成）・params は対象外
 */

import { mulberry32 } from '../../../src/lib/num/rng';
import { fold, fronts, imageCount, images, path } from '../../../src/tools/reverb/image';
import {
  bandLimit,
  bandWeight,
  convolve,
  decayTime,
  EARLY_S,
  ECHO_MIN_S,
  EK,
  type EkKind,
  echoes,
  edc,
  ekCurve,
  fdnIR,
  gauss,
  HP_HZ,
  highpass,
  mixBands,
  octWeight,
  params,
  partOf,
  splitBands,
  synth,
  type TailModel,
} from '../../../src/tools/reverb/ir';
import {
  acoustics,
  airDb,
  alphas,
  BANDS,
  C0,
  clampIn,
  dbToM,
  dist,
  eyring,
  FACE_NAMES,
  FACES,
  faceAreas,
  isClosed,
  MATERIALS,
  materialOf,
  NB,
  OPEN,
  PRESETS,
  presetOf,
  type Room,
  sabine,
} from '../../../src/tools/reverb/room';
import { coarsened } from '../calc-util';
import { r9, type Scenes } from '../support';

const scenes: Scenes = {};
const FS = 8000;
const room = (v: string): Room => presetOf(v).room;
/** 値を 1 行の文字にする（数は丸める） */
const f = (v: unknown): string =>
  typeof v === 'number' ? String(r9(v)) : Array.isArray(v) ? v.map(f).join(' ') : String(v);
const line = (o: object): string =>
  Object.entries(o)
    .map(([k, v]) => `${k}=${f(v)}`)
    .join(' ');

/* room */
scenes['room/定数と材料'] = () => ({
  BANDS,
  NB,
  C0,
  OPEN,
  FACES,
  FACE_NAMES,
  materials: MATERIALS.map((m) => line(m)),
  materialOf: [materialOf('carpet').v, materialOf('zzz').v],
});
scenes['room/PRESETS'] = () =>
  PRESETS.map((p) =>
    line({
      v: p.v,
      name: p.name,
      dim: p.room.dim,
      src: p.room.src,
      rcv: p.room.rcv,
      mat: Object.values(p.room.mat).join('/'),
    }),
  );
scenes['room/presetOf'] = () => [presetOf('hall').v, presetOf('xx').v];
scenes['room/faceAreas と alphas'] = () => ({
  faceAreas: faceAreas([5, 4, 2.4]),
  alphas: alphas(room('living')),
  isClosed: PRESETS.map((p) => [p.v, isClosed(p.room)]),
});
scenes['room/airDb'] = () => ({
  既定: airDb(),
  乾燥: airDb({ t: 20, rh: 10 }),
  寒い: airDb({ t: -5, rh: 80 }),
  暑い湿気: airDb({ t: 35, rh: 90, p: 90 }),
  dbToM: [0, 0.01, 0.1].map(dbToM),
});
scenes['room/sabine と eyring'] = () => ({
  sabine: [sabine(60, 10), sabine(60, 10, 0.001), sabine(1000, 0.1), sabine(60, 0, 0.01)],
  eyring: [
    eyring(60, 100, 0.1),
    eyring(60, 100, 0.1, 0.001),
    eyring(60, 100, 1),
    eyring(60, 100, 0.9999),
    eyring(60, 100, 0),
  ],
});
for (const p of PRESETS) scenes[`room/acoustics ${p.v}`] = () => acoustics(p.room);
scenes['room/acoustics 気温と湿度'] = () => {
  const r = room('hall');
  return {
    既定: acoustics(r).eyr,
    乾燥: acoustics({ ...r, air: { t: 20, rh: 10 } }).eyr,
    暑い: acoustics({ ...r, air: { t: 35, rh: 90 } }).eyr,
  };
};
scenes['room/dist と clampIn'] = () => ({
  dist: [dist([0, 0, 0], [3, 4, 0]), dist([1, 1, 1], [1, 1, 1]), dist([0, 0, 0], [1, 2, 2])],
  clampIn: [
    clampIn([-1, 2, 5], [4, 3, 2.4]),
    clampIn([4, 3, 2.4], [4, 3, 2.4]),
    clampIn([2, 1.5, 1], [4, 3, 2.4]),
    clampIn([-1, 2, 5], [4, 3, 2.4], 0.5),
  ],
});

/* image */
scenes['image/imageCount と fold'] = () => ({
  imageCount: [imageCount(10, 100), imageCount(34.32, 48), imageCount(0, 10)],
  fold: [-5, -1, 0, 1, 3, 4, 5, 7, 8, 9, 100].map((u) => fold(u, 4)),
});
const sub = (im: ReturnType<typeof images>) => ({
  n: im.n,
  tEnd: im.tEnd,
  x: im.x,
  y: im.y,
  z: im.z,
  r: im.r,
  t: im.t,
  order: im.order,
  amp: im.amp,
  idx: im.idx,
});
for (const v of ['living', 'bath', 'open', 'yamabiko', 'tunnel'])
  scenes[`image/images ${v}`] = () => sub(images(room(v), { tMax: v === 'bath' ? 0.05 : 0.08, nMax: 3000 }));
scenes['image/images 反射の回数と数の上限'] = () => {
  const r = room('living');
  return {
    一次まで: sub(images(r, { tMax: 0.05, orderMax: 1 })),
    二次まで: sub(images(r, { tMax: 0.05, orderMax: 2 })),
    上限で縮む: ((im) => ({ n: im.n, tEnd: im.tEnd }))(images(room('bath'), { tMax: 1, nMax: 500 })),
    音速違い: ((im) => ({ n: im.n, tEnd: im.tEnd, t: im.t }))(images(r, { tMax: 0.03, c: 331 })),
  };
};
scenes['image/path と fronts'] = () => {
  const r = room('living'),
    im = images(r, { tMax: 0.04, nMax: 500 }),
    pts = [0, 1, 2, 5, 10, Math.min(30, im.n - 1)];
  return {
    path: pts.map((i) => path(r, im, i).map((p) => p.map((x) => Math.round(x * 1000) / 1000).join(' '))),
    fronts: [0.005, 0.015, 0.03].map((t) => {
      const fr = fronts(r, im, t);
      return {
        n: fr.length,
        x: fr.map((f) => f.x),
        y: fr.map((f) => f.y),
        rho: fr.map((f) => f.rho),
        amp: fr.map((f) => f.amp),
        order: fr.map((f) => f.order),
      };
    }),
    振幅の下限: fronts(r, im, 0.03, C0, 0.02).length,
    音速違い: fronts(r, im, 0.02, 331).length,
  };
};

/* ir */
scenes['ir/bandWeight と octWeight'] = () => {
  const fs = [0, 30, 62.5, 125, 177, 250, 400, 500, 1000, 1400, 2000, 4000, 8000, 16000];
  return {
    bandWeight: Object.fromEntries(fs.map((f) => [f, BANDS.map((_, b) => bandWeight(b, f))])),
    octWeight: Object.fromEntries(fs.map((f) => [f, BANDS.map((_, b) => octWeight(b, f))])),
  };
};
scenes['ir/highpass'] = () => {
  const x = new Float64Array(400).fill(1),
    y = new Float32Array(400);
  for (let i = 0; i < 400; i++) y[i] = Math.sin(i / 3) + 0.5;
  highpass(x, FS, HP_HZ);
  highpass(y, FS, 400);
  return { HP_HZ, 直流: x, 正弦と直流: y };
};
const sig = (n: number, seed: number): Float64Array => {
  const r = mulberry32(seed);
  return Float64Array.from({ length: n }, (_, i) => (r() - 0.5) * Math.exp(-i / 200));
};
scenes['ir/splitBands と mixBands'] = () => {
  const x = sig(600, 4),
    bands = splitBands(x, FS),
    oct = splitBands(x, FS, octWeight),
    mix = mixBands(
      Array.from({ length: NB }, (_, b) => bands[b]),
      FS,
    ),
    imp = mixBands(
      Array.from({ length: NB }, () => Float64Array.from({ length: 64 }, (_, i) => (i === 10 ? 1 : 0))),
      FS,
    );
  return {
    帯域の数: bands.length,
    bands: bands.slice(3),
    oct: oct.slice(0, 2),
    足し戻し: mix,
    差の最大: Math.max(...Array.from(x, (v, i) => Math.abs(v - mix[i]))),
    インパルス: imp,
  };
};
scenes['ir/gauss'] = () => {
  const g = gauss(5),
    h = gauss(5);
  return {
    a: Array.from({ length: 8 }, g),
    b: Array.from({ length: 8 }, h),
    別の種: Array.from({ length: 4 }, gauss(6)),
  };
};
const synthOf = (v: string, tail: TailModel = 'eyring', dur = 0.6, nMax = 1500, seed = 1) =>
  synth(room(v), { fs: FS, dur, nMax, tail, seed });
const sy = (s: ReturnType<typeof synth>) => ({
  h: s.h,
  fs: s.fs,
  n: s.im.n,
  tTail: s.tTail,
  tailT60: s.tailT60,
  t0: s.t0,
});
for (const v of ['living', 'bath', 'hall', 'open', 'yamabiko', 'tunnel'])
  scenes[`ir/synth ${v}`] = () => sy(synthOf(v));
scenes['ir/synth 後部残響のモデル'] = () => ({
  fit: sy(synthOf('hall', 'fit')),
  sabine: sy(synthOf('hall', 'sabine')),
  eyring: sy(synthOf('hall', 'eyring')),
  別の種: sy(synthOf('hall', 'eyring', 0.6, 1500, 9)),
  既定のモデル: ((s) => ({ h: s.h, tailT60: s.tailT60 }))(synth(room('living'), { fs: FS, dur: 0.6, nMax: 800 })),
  延ばさない: ((s) => ({ tTail: s.tTail, tailT60: s.tailT60 }))(synthOf('living', 'eyring', 0.05)),
  c違い: ((s) => ({ h: s.h, t0: s.t0 }))(synth(room('bath'), { fs: FS, dur: 0.3, nMax: 400, c: 331 })),
});
const living = () => synthOf('living', 'eyring', 0.8, 2500);
scenes['ir/edc と decayTime'] = () => {
  const s = living(),
    e = edc(s.h);
  const exp = Float64Array.from({ length: 8000 }, (_, i) => (-60 * i) / FS);
  return {
    edc: e,
    decayTime: [
      decayTime(e, FS, 0, -10),
      decayTime(e, FS, -5, -25),
      decayTime(e, FS, -5, -35),
      decayTime(exp, FS, -5, -35),
      decayTime(exp, FS, 0, -100),
      decayTime([0, -1, -2], FS, 0, -10),
    ],
    零の応答: edc(new Float32Array(10)),
  };
};
scenes['ir/params'] = () => {
  const out: Record<string, unknown> = {};
  for (const v of ['living', 'hall', 'bath']) {
    const s = synthOf(v, 'eyring', 0.8, 2500);
    out[v] = params(s.h, FS, s.t0);
  }
  return out;
};
scenes['ir/partOf と定数'] = () => ({
  EARLY_S,
  ECHO_MIN_S,
  EK,
  partOf: [0, 0.01, 0.0100000000001, 0.05, 0.09, 0.1, 0.3].map((t) => partOf(0.01 + (t === 0 ? 0 : t), 0.01)),
});
scenes['ir/bandLimit'] = () => {
  const r = mulberry32(8),
    x = Float64Array.from({ length: 800 }, () => r() - 0.5);
  return { 通過: bandLimit(x, FS, 700, 1400), 広い帯域: bandLimit(x, FS, 100, 1900) };
};
scenes['ir/ekCurve と echoes'] = () => {
  const out: Record<string, unknown> = {};
  /* 直接音と、遅れて強い反射を 1 つ足した応答 */
  const h = new Float32Array(2400),
    r = mulberry32(2);
  for (let i = 0; i < h.length; i++) h[i] = (r() - 0.5) * 0.02 * Math.exp(-i / 800);
  h[40] = 1;
  h[1200] = 0.9;
  for (const k of ['speech', 'music'] as EkKind[])
    out[k] = { ek: ekCurve(h, FS, 0.01, k), echoes: echoes(h, FS, 0.01, k).map((e) => line(e)) };
  const s = living();
  out.部屋の応答 = {
    speech: echoes(s.h, FS, s.t0),
    music: echoes(s.h, FS, s.t0, 'music'),
    ek: ekCurve(s.h, FS, s.t0),
  };
  out.エコーなし = echoes(new Float32Array(1000).fill(0), FS, 0);
  return out;
};
scenes['ir/convolve'] = () => {
  const a = sig(300, 1),
    b = sig(90, 2);
  let ref = 0;
  const y = convolve(a, b);
  for (let i = 0; i < 20; i++) ref += a[i] * b[(30 - i + 90) % 90] * (30 - i >= 0 && 30 - i < 90 ? 1 : 0);
  return {
    長さ: y.length,
    y,
    直接の和: ref,
    y30: y[30],
    短い: convolve([1, 2, 3], [0, 1, 0.5]),
    長さ1: convolve([2], [3]),
  };
};
scenes['ir/fdnIR 楽器のページの残響'] = () => {
  const out: Record<string, unknown> = {};
  for (const v of ['living', 'hall', 'bath', 'open']) {
    const [l, r] = fdnIR(room(v), 8000, 0.5);
    out[v] = { l, r };
  }
  out.音速違い = fdnIR(room('living'), 8000, 0.3, 331)[0];
  return out;
};

coarsened(scenes, ['ir/synth 後部残響のモデル']);
export default scenes;
