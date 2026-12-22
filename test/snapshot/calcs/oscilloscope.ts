/**
 * oscilloscope の計算の固定。measure（トリガ・統計・周波数・位相差・相関・dBFS）。
 * 信号は式で作った 48 kHz の正弦波・方形波・雑音入りの波形。client・params は描画で対象外
 */

import { findTrig, type Slope } from '../../../src/lib/audio-input/trigger';
import { mulberry32 } from '../../../src/lib/num/rng';
import { corr, dbfs, freqOf, phaseDiff, stats, tone } from '../../../src/tools/oscilloscope/measure';
import { cleaned } from '../calc-util';
import type { Scenes } from '../support';

const FS = 48000;
const sine = (f: number, n: number, ph = 0, amp = 1, dc = 0): Float32Array =>
  Float32Array.from({ length: n }, (_, i) => dc + amp * Math.sin((2 * Math.PI * f * i) / FS + ph));
const square = (f: number, n: number): Float32Array =>
  Float32Array.from({ length: n }, (_, i) => (((i * f) / FS) % 1 < 0.5 ? 0.8 : -0.8));
const noisy = (f: number, n: number, noise: number, seed: number): Float32Array => {
  const r = mulberry32(seed);
  return sine(f, n).map((v) => v + (r() - 0.5) * noise);
};
const SLOPES: Slope[] = ['up', 'down', 'both'];

const scenes: Scenes = {};

scenes['measure/findTrig 向き'] = () => {
  const a = sine(1000, 480);
  return Object.fromEntries(SLOPES.map((s) => [s, [0, 0.5, -0.5].map((lv) => findTrig(a, lv, s, 0, 0, 479))]));
};
scenes['measure/findTrig 範囲'] = () => {
  const a = sine(1000, 480);
  return {
    lo: findTrig(a, 0, 'up', 0, 100, 479),
    hi: findTrig(a, 0, 'up', 0, 0, 100),
    both: findTrig(a, 0, 'up', 0, 60, 70),
    none: findTrig(a, 0, 'up', 0, 400, 479),
    overrun: findTrig(a, 0, 'up', 0, 0, 1e6),
    noLevel: findTrig(a, 2, 'up', 0, 0, 479),
    short: findTrig(Float32Array.of(0.5), 0, 'up', 0, 0, 10),
    empty: findTrig(new Float32Array(0), 0, 'both', 0, 0, 10),
  };
};
scenes['measure/findTrig ヒステリシス'] = () => {
  const a = noisy(1000, 480, 0.5, 4);
  return Object.fromEntries([0, 0.1, 0.3, 0.8].map((hy) => [hy, SLOPES.map((s) => findTrig(a, 0, s, hy, 0, 479))]));
};
scenes['measure/stats'] = () => ({
  sine: stats(sine(440, 4800)),
  dc: stats(sine(440, 4800, 0, 0.5, 0.3)),
  square: stats(square(500, 4800)),
  zero: stats(new Float32Array(100)),
  one: stats([-3]),
  empty: stats([]),
});
scenes['measure/freqOf'] = () => ({
  sine: [50, 440, 1000, 5000, 12000].map((f) => freqOf(sine(f, 9600), FS)),
  square: freqOf(square(1000, 9600), FS),
  dc: freqOf(sine(1000, 9600, 0, 0.5, 0.7), FS),
  noisy: [0.1, 0.5, 1].map((n) => freqOf(noisy(1000, 9600, n, 6), FS)),
  silent: freqOf(new Float32Array(1000), FS),
  tiny: freqOf(sine(1000, 9600, 0, 1e-5), FS),
  twoCycles: freqOf(sine(1000, 90), FS),
  threeCycles: freqOf(sine(1000, 150), FS),
  given: freqOf(sine(1000, 9600), FS, { mean: 0, rms: 0.5, pk: 1 }),
  short: freqOf([0, 1], FS),
});
scenes['measure/tone'] = () => ({
  sine: tone(sine(1000, 4800, 0.7, 0.4), 1000, FS, 4800),
  offFreq: tone(sine(1000, 4800, 0.7, 0.4), 1500, FS, 4800)[0] < 1e-9,
  partial: tone(sine(1000, 4800, 0.7, 0.4), 1000, FS, 480),
  dc: tone(sine(1000, 4800, 0, 0.4, 1), 1000, FS, 4800),
  zero: tone(new Float32Array(100), 1000, FS, 100),
});
scenes['measure/phaseDiff'] = () => {
  const L = sine(1000, 4800);
  const phases = [0, 0.5, 1, 2, 3, -0.5, -2, Math.PI, 6];
  return {
    shift: phases.map((p) => phaseDiff(L, sine(1000, 4800, p), 1000, FS)),
    otherFreq: phaseDiff(L, sine(1700, 4800), 1000, FS),
    noSignal: phaseDiff(L, new Float32Array(4800), 1000, FS),
    zeroFreq: phaseDiff(L, L, 0, FS),
    shortWindow: phaseDiff(sine(1000, 90), sine(1000, 90, 1), 1000, FS),
    lowAmp: phaseDiff(L, sine(1000, 4800, 1, 1e-5), 1000, FS),
    noisy: phaseDiff(noisy(1000, 4800, 0.3, 2), sine(1000, 4800, 1), 1000, FS),
  };
};
scenes['measure/corr'] = () => {
  const L = sine(1000, 4800);
  return {
    same: corr(L, L, 4800),
    inverted: corr(
      L,
      L.map((v) => -v),
      4800,
    ),
    /* 直交する 2 つの相関は理論上 0 で、実際は 1e-16 の誤差になるので、小さいかどうかだけ見る */
    quad: Math.abs(corr(L, sine(1000, 4800, Math.PI / 2), 4800)) < 1e-9,
    partial: corr(L, sine(1000, 4800, 0.5), 480),
    noise: corr(noisy(1000, 4800, 1, 1), noisy(1000, 4800, 1, 2), 4800),
    silent: corr(L, new Float32Array(4800), 4800),
  };
};
scenes['measure/dbfs'] = () => [0, 1e-12, 1e-6, 0.001, 0.1, 0.5, 1, 2, -1].map((x) => [x, dbfs(x)]);

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['measure/stats']);

export default scenes;
