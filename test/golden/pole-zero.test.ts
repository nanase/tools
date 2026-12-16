/**
 * 極と零点の試聴の出力を固定する。ワークレットを土台（worklet-scope.ts）で動かしたものと、
 * 音を作る部分（filter.ts）を直接動かしたものの音の性質を、同じスナップショットと比べる。
 * 2 つの出力は、同じ機械の上ではビット単位でも同じであること
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { PzFilter, type PzMsg } from '../../src/tools/pole-zero/filter';
import { FS, rms } from '../helpers/audio';
import { expectAudio } from './pcm';
import { Worklet } from './worklet-scope';

beforeAll(async () => {
  await import('../../src/tools/pole-zero/worklet');
});

/** 半径 r・周波数 f [Hz] の極の対の因子（分母）と、z = ±1 の零点の対の因子（分子） */
const pole = (id: number, r: number, f: number) => ({
  id,
  c: [1, 0, 0, -2 * r * Math.cos((2 * Math.PI * f) / FS), r * r] as [number, number, number, number, number],
});
const zeros = (id: number) => ({ id, c: [1, 0, -1, 0, 0] as [number, number, number, number, number] });

/** 音源を替え、点を動かし、点を消し、発散させ、止める（メッセージは標本の番号ごと） */
const SCRIPT: [number, PzMsg][] = [
  [0, { t: 'set', u: [pole(1, 0.98, 1000), zeros(2)], g: 0.05, on: true }],
  [128 * 60, { t: 'set', u: [pole(1, 0.95, 2500), zeros(2), pole(3, 0.9, 300)], g: 0.04, on: true }],
  [128 * 120, { t: 'src', s: 'saw', f: 220 }],
  [128 * 180, { t: 'set', u: [pole(3, 0.9, 300)], g: 0.2, on: true }],
  /* 発散させて、因子の中の値を消すところを通す */
  [128 * 200, { t: 'set', u: [pole(3, 1.05, 300)], g: 0.2, on: true }],
  [128 * 240, { t: 'set', u: [pole(3, 1.01, 300)], g: Number.POSITIVE_INFINITY, on: false }],
  [128 * 270, { t: 'src', s: 'noise', f: 110 }],
  [128 * 280, { t: 'set', u: [], g: 1, on: true }],
];
const N = 128 * 320;
const viaWorklet = () => {
  const w = new Worklet('pole-zero', FS);
  return w.run(N, 1, (f) => {
    for (const [at, m] of SCRIPT) if (at === f) w.send(m);
  })[0];
};

describe('極と零点', () => {
  it('ワークレット', async () => {
    const y = viaWorklet();
    expect(rms(y)).toBeGreaterThan(1e-3);
    await expectAudio('pole-zero', FS, [y]);
  });
  it('音を作る部分', async () => {
    const f = new PzFilter(FS),
      y = new Float32Array(N);
    for (let i = 0; i < N; i += 128) {
      for (const [at, m] of SCRIPT) if (at === i) f.recv(m);
      f.process(y.subarray(i, i + 128));
    }
    expect(y).toEqual(viaWorklet());
    await expectAudio('pole-zero', FS, [y]);
  });
});
