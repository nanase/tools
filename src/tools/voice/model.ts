/** 声道の形から、鳴らす応答・共鳴・管の中の空気の揺れを求める（DOM に依存しない） */
import { at, type Peak, peaks, type Tube } from './acoustic';
import { RESP } from './conv';
import { pulse } from './glottis';
import { N } from './tract';

/** 応答を計算する上限 [Hz] */
const TOP = 10000;
/** 鳴らすための応答（synth.ts の Voice.set に渡す） */
export function response(t: Tube, fs: number): Float32Array {
  const df = fs / RESP,
    K = Math.floor(TOP / df),
    out = new Float32Array(2 * K);
  for (let k = 1; k < K; k++) out.set(at(t, k * df).h, 2 * k);
  return out;
}
export const resonances = (t: Tube): Peak[] => peaks(t, 5000, 4);

/** 倍音を足す上限 [Hz] */
const MAX = 3600;
/**
 * 声帯の音を入れたときの、場所ごとの圧力の揺れの強さ（1 周期をならした値。声門から唇まで N + 1 点）。
 * 声の大きさや話す人によらず同じ見え方になるように、のどの側の強さを 1 としたおよその割合で返す
 */
export function sway(t: Tube, f0: number, rd: number): Float32Array {
  const p = pulse(rd),
    M = 128,
    m = Math.min(40, Math.floor(MAX / f0)),
    wave = Array.from({ length: M }, (_, i) => p.u(i / M)),
    e = new Float64Array(N + 1);
  for (let n = 1; n <= m; n++) {
    /* 声帯の音の n 倍音の強さ */
    let gr = 0,
      gi = 0;
    for (let i = 0; i < M; i++) {
      gr += (2 / M) * wave[i] * Math.cos((2 * Math.PI * n * i) / M);
      gi -= (2 / M) * wave[i] * Math.sin((2 * Math.PI * n * i) / M);
    }
    const g = gr * gr + gi * gi,
      q = at(t, n * f0, true).p as Float64Array;
    for (let i = 0; i <= N; i++) e[i] += g * (q[2 * i] ** 2 + q[2 * i + 1] ** 2);
  }
  let pow = 0;
  for (let i = 0; i < 24; i++) pow += e[i] / 48;
  const peak = 1.7 * Math.sqrt(pow) || 1;
  return Float32Array.from(e, (v) => Math.sqrt(v / 2) / peak);
}
