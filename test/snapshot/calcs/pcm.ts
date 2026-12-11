/**
 * pcm の計算の固定。lib/dsp の resample（標本化・再生）と quantize（量子化・G.711）、lib/audio の test-signal（音源）・
 * test-source（音源の選択）、pcm（折り返し・理論値・スペクトル。FFT は lib/dsp/fft-recurrence）・music（サンプル音源）・
 * story（しくみの図の工程名と説明・動きの式）。しくみの図そのものの描画（drawStory・drawThumb）は Canvas なので対象外で、
 * fig・deck（再生）・worker・client・params・text も対象外。長さは 0.25〜0.5 秒、標本化周波数は 8〜48 kHz に縮めてある
 */

import { MUSIC, type MusicName, makeMusic } from '../../../src/lib/audio/sample-music';
import { decay, normalize, saw, sine, sweep } from '../../../src/lib/audio/test-signal';
import { hasFreq, makeSource, SOURCES, type SrcName, TEST_DUR, TEST_FS } from '../../../src/lib/audio/test-source';
import { fftRecurrence } from '../../../src/lib/dsp/fft-recurrence';
import {
  aDecode,
  aEncode,
  g711Levels,
  levelValue,
  muDecode,
  muEncode,
  quantize,
  stepOf,
} from '../../../src/lib/dsp/quantize';
import { AA_CUT, restore, sample } from '../../../src/lib/dsp/resample';
import { ease } from '../../../src/lib/gfx/story-canvas';
import { mod } from '../../../src/lib/num/mod';
import { aliasOf, idealSnr, specAt } from '../../../src/tools/pcm/pcm';
import { CAPTIONS, STEPS } from '../../../src/tools/pcm/story';
import { cleaned } from '../calc-util';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/* pcm: 音源 */
scenes['pcm/音源'] = () => ({
  sine: sine(440, 8000, 0.25),
  sineRound: sine(333, 8000, 0.1),
  saw: saw(300, 8000, 0.25),
  sawHigh: saw(3000, 8000, 0.1),
  decay: decay(8000, 0.5),
  sweep: sweep(8000, 0.5),
  sweepLow: sweep(2000, 0.1),
  zeroDur: sine(440, 8000, 0),
  norm: normalize([0.5, -2, 1]),
});
scenes['pcm/mod・aliasOf・idealSnr'] = () => ({
  AA_CUT,
  mod: [
    [5, 3],
    [-1, 3],
    [0, 5],
    [-7, 5],
    [6.5, 2],
  ].map(([a, n]) => mod(a, n)),
  alias: [
    [1000, 8000],
    [5000, 8000],
    [4000, 8000],
    [8000, 8000],
    [9000, 8000],
    [-1000, 8000],
    [30000, 8000],
  ].map(([f, fs]) => aliasOf(f, fs)),
  snr: [1, 4, 8, 16, 24].map(idealSnr),
});

/* pcm: 標本化 */
scenes['pcm/sample'] = () => {
  const x = sine(440, 48000, 0.05);
  return {
    aa: sample(x, 48000, 8000, true),
    noAa: sample(x, 48000, 8000, false),
    fsHigh: sample(x, 48000, 48000, true),
    fsHigher: sample(x, 48000, 96000, true),
    fsLow: sample(x, 48000, 1000, true),
    short: sample([1, 2, 3], 48000, 24000, false),
  };
};
scenes['pcm/sample 折り返し'] = () => {
  const x = sine(7000, 48000, 0.05);
  const power = (a: ArrayLike<number>) => Array.from(a).reduce((s, v) => s + v * v, 0) / a.length;
  return { aa: power(sample(x, 48000, 8000, true)), noAa: power(sample(x, 48000, 8000, false)) };
};

/* pcm: G.711 */
scenes['pcm/G.711'] = () => {
  const vs = [-32768, -32635, -10000, -1000, -100, -9, -1, 0, 1, 8, 9, 100, 1000, 10000, 32634, 32635, 32767];
  return {
    mu: vs.map((v) => [v, muEncode(v), muDecode(muEncode(v))]),
    a: vs.map((v) => [v, aEncode(v), aDecode(aEncode(v))]),
    muAll: Int32Array.from({ length: 256 }, (_, c) => muDecode(c)),
    aAll: Int32Array.from({ length: 256 }, (_, c) => aDecode(c)),
    levelsMu: g711Levels('mu'),
    levelsA: g711Levels('a'),
  };
};

/* pcm: 量子化 */
scenes['pcm/levelValue・stepOf'] = () => ({
  level: [1, 2, 4].map((N) => [-3, -1, 0, 1, 3].map((c) => levelValue(c, N))),
  step: [1, 2, 3, 8, 16].map(stepOf),
});
scenes['pcm/quantize 線形'] = () => {
  const s = sample(sine(440, 48000, 0.05), 48000, 8000, true);
  return Object.fromEntries([1, 2, 4, 8, 16].map((b) => [`${b} bit`, quantize(s, b)]));
};
scenes['pcm/quantize ディザと法則'] = () => {
  const s = Float64Array.from({ length: 200 }, (_, i) => 0.3 * Math.sin(i / 7) + 0.02 * Math.sin(i * 1.3));
  return {
    dither: quantize(s, 4, 'lin', true),
    dither1: quantize(s, 1, 'lin', true),
    seed: quantize(s, 4, 'lin', true, 99),
    mu: quantize(s, 8, 'mu'),
    a: quantize(s, 8, 'a'),
    muDither: quantize(s, 4, 'mu', true),
    clip: quantize([-2, -1, 0, 0.5, 1, 2], 4),
    exact: quantize([0, 0.5, -0.5, -1], 4),
    empty: quantize([], 8),
  };
};
scenes['pcm/restore'] = () => {
  const F = 48000,
    x = sine(440, F, 0.05),
    s = sample(x, F, 8000, true),
    q = quantize(s, 4);
  return {
    smooth: restore(q.y, F, 8000, x.length, 'smooth'),
    stair: restore(q.y, F, 8000, x.length, 'stair'),
    highFs: restore(q.y, F, 96000, x.length, 'smooth'),
    lowFs: restore(quantize(sample(x, F, 1000, true), 8).y, F, 1000, x.length, 'smooth'),
  };
};
scenes['pcm/往復の誤差'] = () => {
  const F = 48000,
    x = sine(440, F, 0.05),
    out: Record<string, number> = {};
  for (const [fs, bits] of [
    [8000, 8],
    [8000, 4],
    [16000, 16],
    [3000, 8],
  ] as const) {
    const q = quantize(sample(x, F, fs, true), bits),
      y = restore(q.y, F, fs, x.length, 'smooth');
    let e = 0;
    for (let i = 0; i < x.length; i++) e += (y[i] - x[i]) ** 2;
    out[`${fs} Hz ${bits} bit`] = Math.sqrt(e / x.length);
  }
  return out;
};

/* pcm: スペクトル */
scenes['pcm/fft・specAt'] = () => {
  const re = Float64Array.from({ length: 16 }, (_, i) => Math.sin((2 * Math.PI * 3 * i) / 16)),
    im = new Float64Array(16);
  fftRecurrence(re, im);
  const x = sine(1000, 8000, 0.5);
  return {
    re,
    im,
    spec: specAt(x, 2000, 256),
    wrap: specAt(x, 10, 128),
    saw: specAt(saw(300, 8000, 0.5), 2000, 256),
    silent: specAt(new Float32Array(100), 50, 64),
  };
};

/* music・sources */
scenes['music/makeMusic'] = () =>
  Object.fromEntries((MUSIC.map((m) => m[0]) as MusicName[]).map((n) => [n, makeMusic(n, 8000, 0.5)]));
scenes['music/表'] = () => ({ MUSIC });
scenes['sources/表'] = () => ({ SOURCES, TEST_FS, TEST_DUR, hasFreq: SOURCES.map((s) => [s[0], hasFreq(s[0])]) });
scenes['sources/makeSource'] = () =>
  Object.fromEntries((SOURCES.map((s) => s[0]) as SrcName[]).map((n) => [n, makeSource(n, 440, 8000, 0.5)]));
scenes['sources/makeSource 周波数と既定'] = () => ({
  sine1: makeSource('sine', 1000, 8000, 0.25),
  saw1: makeSource('saw', 1000, 8000, 0.25),
  ignored: makeSource('decay', 1000, 8000, 0.25),
  tiny: makeSource('mix', 440, 2000, 0.05),
});

/* story */
scenes['story/表'] = () => ({
  STEPS,
  CAPTIONS,
  ease: [-1, 0, 0.1, 0.25, 0.5, 0.75, 0.9, 1, 2].map(ease),
});

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['pcm/fft・specAt']);

export default scenes;
