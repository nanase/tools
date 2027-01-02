import { describe, expect, test } from 'vitest';
import { loop } from '../../src/lib/audio/demo-loop';

/** 8 分音符ごとの二乗平均の平方根 */
function beats(d: Float32Array): number[] {
  const n = d.length / 8;
  return Array.from({ length: 8 }, (_, k) =>
    Math.sqrt(d.subarray(k * n, (k + 1) * n).reduce((s, v) => s + v * v, 0) / n),
  );
}

describe('試聴の繰り返し', () => {
  test('2 秒で、音が割れない', () => {
    const d = loop(8000);
    expect(d).toHaveLength(16000);
    expect(d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThan(1);
  });
  /* コンデンサのページだけで使っていたときの波形。このファイルを使うページの音が変わらないことを確かめる */
  test.each([
    [
      8000,
      [0.226693, 0.071974, 0.227931, 0.07098, 0.227838, 0.072478, 0.228799, 0.07168],
      [0.492652, 0.246494, 0.267631, -0.129266, 0.08489],
    ],
    [
      48000,
      [0.226687, 0.071523, 0.22816, 0.071642, 0.227925, 0.071839, 0.229, 0.072035],
      [0.206728, -0.00308, 0.343435, 0.028169, -0.034251],
    ],
  ])('%d Hz の波形が変わらない', (fs, rms, at) => {
    const d = loop(fs);
    beats(d).forEach((v, k) => {
      expect(v).toBeCloseTo(rms[k], 5);
    });
    [100, 1234, 5000, 9999, 15000].forEach((i, k) => {
      expect(d[i]).toBeCloseTo(at[k], 5);
    });
  });
});
