/** 波形のグラフ（lib/circuit/charts.ts）の目盛りの間隔 */
import { expect, it } from 'vitest';
import type { G } from '../../src/lib/circuit/carrier';
import { waveChart } from '../../src/lib/circuit/charts';

it.each([
  [0.007, '1 目盛り 1 ms'],
  [0.04, '1 目盛り 10 ms'],
  [6, '1 目盛り 1 秒'],
])('横軸が %d 秒のとき、%s と書く', (span, want) => {
  const words: string[] = [],
    g = new Proxy({} as G, {
      get: (_, k) => (k === 'fillText' ? (s: string) => words.push(s) : () => {}),
      set: () => true,
    });
  waveChart({ g, w: 400, h: 200, c: (v) => v }, { hist: [[0, 1]], now: 1, span, range: [0, 5], traces: ['--ch1'] });
  expect(words).toContain(want);
});
