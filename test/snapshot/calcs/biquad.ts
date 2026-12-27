/**
 * biquad の計算の固定。filter（係数・インパルス応答・FFT）・plot（周波数特性とインパルス応答の SVG の組み立て）・source（入力の音の生成と繰り返し用の整形）。
 * math・theory（数式の文字列）・params・worker は対象外。録音の読み込みは行わず、ファイルの音は短い合成波で代える
 */

import { lvGrid, lvX } from '../../../src/lib/audio/level-meter';
import { coef, type FilterType } from '../../../src/lib/dsp/biquad';
import { fftArrays as fft } from '../../../src/lib/dsp/fft';
import { fixed, sig } from '../../../src/lib/num/format';
import { impPlot } from '../../../src/lib/plot/impulse';
import { decimatedPath } from '../../../src/lib/plot/trace';
import { analyze, type FilterParams } from '../../../src/tools/biquad/filter';
import { frIndex, frPlot } from '../../../src/tools/biquad/plot';
import {
  fileLoop,
  GROUPS,
  isRecording,
  makeLoop,
  makeNoise,
  SOURCES,
  sourceOf,
  toLoop,
} from '../../../src/tools/biquad/source';
import { roundNums, type Scenes, str } from '../support';

const TYPES: FilterType[] = [
  'lowpass',
  'highpass',
  'bandpass',
  'bandstop',
  'lowshelf',
  'highshelf',
  'peaking',
  'allpass',
];
const P = (t: FilterType, fc = 1000, q = 0.7, g = 6, fs = 48000): FilterParams => ({ t, fs, fc, q, g });

const scenes: Scenes = {};

/* filter */
scenes['filter/coef 全種類'] = () => Object.fromEntries(TYPES.map((t) => [t, coef(t, 48000, 1000, 0.7, 6)]));
scenes['filter/coef 境目'] = () => ({
  '低い fc': coef('lowpass', 48000, 1, 0.5, 0),
  ナイキスト付近: coef('peaking', 48000, 23999, 2, -12),
  '高い Q': coef('bandpass', 44100, 5000, 30, 0),
  負の増幅: coef('highshelf', 48000, 8000, 1, -18),
});
scenes['filter/fft'] = () => {
  const re = Float64Array.from({ length: 16 }, (_, i) => Math.sin((2 * Math.PI * 3 * i) / 16) + 0.5 * (i % 2)),
    im = new Float64Array(16);
  fft(re, im);
  return { re, im };
};
scenes['filter/fft 長さが不正'] = () => {
  try {
    fft(new Float64Array(6), new Float64Array(6));
    return 'ok';
  } catch (e) {
    return String(e);
  }
};
/** 0 のはずの値（1e-8 以下の誤差）と、FFT の雑音の底（−100 dB より下）は、実装の違いで揺れるので丸める */
const calm = (v: number): number => (Math.abs(v) < 1e-6 ? 0 : v);
const dB = (v: number): number => (v < -100 ? -100 : calm(v));
const summary = (p: FilterParams, N: number) => {
  const a = analyze(p, N, false);
  return {
    co: a.co,
    nb: a.nb,
    sum: calm(a.sum),
    aFc: dB(a.aFc),
    max: dB(a.max),
    maxF: Math.abs(a.max) < 1e-6 ? null : a.maxF,
    min: dB(a.min),
    minF: a.min < -100 || Math.abs(a.min) < 1e-6 ? null : a.minF,
  };
};
scenes['filter/analyze 要約 全種類'] = () => Object.fromEntries(TYPES.map((t) => [t, summary(P(t), 512)]));
scenes['filter/analyze 曲線'] = () => {
  const a = analyze(P('peaking', 2000, 2, 9), 256, true);
  return { co: a.co, sum: a.sum, aFc: a.aFc, h: a.h, mag: a.mag, ph: a.ph };
};
scenes['filter/analyze 高い fc と高い Q'] = () => ({
  lowpass: summary(P('lowpass', 23000, 1), 256),
  bandpass: summary(P('bandpass', 100, 20), 1024),
});

/* plot */
scenes['plot/fixed と sig'] = () => ({
  fixed: [fixed(NaN, 2), fixed(Infinity, 1), fixed(-Infinity, 1), fixed(-0.0001, 3), fixed(-1.234, 2), fixed(12.5, 0)],
  sig: [sig(0.012345, 3), sig(-123456, 2), sig(1.5, 4, true), sig(1.5, 4), sig(1e-9, 3, true)],
});
/** biquad の周波数特性が使う設定（DC を飛ばし、NaN は飛ばしてつなぐ）で折れ線を間引く */
const trace = (
  n: number,
  xOf: (k: number) => number,
  vOf: (k: number) => number,
  yOf: (v: number) => number,
  brk: boolean,
): string => decimatedPath(n, xOf, vOf, yOf, { brk, from: 1 });
scenes['plot/trace'] = () => ({
  折れ線: trace(
    300,
    (k) => k / 2,
    (k) => Math.sin(k / 9) * 40,
    (v) => 100 - v,
    false,
  ),
  位相の折り返し: trace(
    120,
    (k) => k * 3,
    (k) => ((k * 37) % 360) - 180,
    (v) => 100 - v / 4,
    true,
  ),
  'NaN を飛ばす': trace(
    10,
    (k) => k * 10,
    (k) => (k === 4 ? NaN : k),
    (v) => v,
    false,
  ),
  空: trace(
    1,
    (k) => k,
    (k) => k,
    (v) => v,
    false,
  ),
});
scenes['plot/frPlot'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, p, N] of [
    ['peaking', P('peaking', 2000, 2, 9), 512],
    ['lowpass fc 範囲外', P('lowpass', 30000, 1), 256],
  ] as const) {
    const a = analyze(p, N, true);
    const f = frPlot({ N, fs: p.fs, fc: p.fc, mag: a.mag, ph: a.ph, max: a.max, bot: -40 });
    out[name] = {
      grid: str(roundNums(f.grid)),
      mag: str(f.mag),
      phase: str(f.phase),
      fcLine: f.fcLine,
      axes: str(roundNums(f.axes)),
      dv: f.dv,
      f0: f.f0,
      f1: f.f1,
      X: [100, 1000, 10000].map(f.X),
      F: [0, 200, 400].map(f.F),
    };
  }
  return out;
};
scenes['plot/frIndex'] = () => [frIndex(0, 48000, 512), frIndex(1000, 48000, 512), frIndex(40000, 48000, 512)];
scenes['plot/impPlot'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, p, N, len] of [
    ['peaking 長さ 32', P('peaking', 2000, 2, 9), 256, 32],
    ['lowpass 正だけ', P('lowpass', 500, 0.7), 256, 64],
    ['highpass 負が主', P('highpass', 8000, 3), 256, 16],
    ['長い表示', P('bandpass', 3000, 4), 1024, 1024],
  ] as const) {
    const a = analyze(p, N, true);
    const i = impPlot(a.h, N, len);
    out[name] = {
      stem: str(i.stem),
      width: i.width,
      dots: str(roundNums(i.dots)),
      zero: i.zero,
      axes: str(roundNums(i.axes)),
      vd: i.vd,
      d: i.d,
      nEnd: i.nEnd,
      X: [0, 4, 8].map(i.X),
    };
  }
  return out;
};
scenes['plot/impPlot ゼロ'] = () => {
  const i = impPlot(new Float64Array(64), 64, 16);
  return { stem: i.stem, vd: i.vd, zero: i.zero, nEnd: i.nEnd };
};
scenes['plot/レベルメータ'] = () => ({ lvX: [-80, -50, -25, -9, 0, 5].map(lvX), grid: str(lvGrid()) });

/* source */
const tone = (n: number, f: number, amp = 0.5) =>
  Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / 1000));
scenes['source/一覧'] = () => ({
  GROUPS,
  SOURCES: SOURCES.map((s) => `${s.v}|${s.name}|${s.group}`),
  録音: SOURCES.filter(isRecording).length,
  sourceOf: [sourceOf('pink'), sourceOf('なし')],
});
scenes['source/makeNoise'] = () => ({
  white: makeNoise('white', 8000, 0.25, 3),
  pink: makeNoise('pink', 8000, 0.25, 3),
  brown: makeNoise('brown', 8000, 0.25, 3),
  種が違う: makeNoise('white', 8000, 0.25, 4),
});
scenes['source/toLoop 3 通り'] = () => {
  const x = tone(1000, 7);
  return {
    xfade: toLoop([x], 1000, 'xfade'),
    gap: toLoop([x], 1000, 'gap'),
    none: toLoop([x, x.map((v) => v / 2)], 1000, 'none'),
  };
};
scenes['source/toLoop 無音と空'] = () => ({
  無音: toLoop([new Float32Array(500)], 1000, 'xfade'),
  空: toLoop([], 1000, 'none'),
});
scenes['source/makeLoop'] = () => ({
  ノイズ: makeLoop(sourceOf('white') ?? SOURCES[0], 1000),
  録音: makeLoop(SOURCES.find(isRecording) ?? SOURCES[0], 1000),
});
scenes['source/fileLoop'] = () => fileLoop([tone(900, 5), tone(900, 3), tone(900, 2)], 1000);
export default scenes;
