import { describe, expect, it } from 'vitest';
import { boardSim } from '../src/tools/wire-heating/board';

describe('基板', () => {
  it('幅 0.5 mm・1 oz・2 A の直線は 10〜25 K 上がる（IPC-2152 由来の表で 0.38 mm・20 K）', () => {
    const s = boardSim({ kind: 'line', w: 0.5, tcu: 35e-6, tb: 1.6e-3, Ta: 20, I: 2, f: 0, mode: 'cont', tp: 1 });
    while (!s.step(1e9, () => 0)) {
      /* 終わるまで進める */
    }
    const rise = s.maxT[s.maxT.length - 1] - 20;
    expect(rise).toBeGreaterThan(10);
    expect(rise).toBeLessThan(25);
    /* 抵抗は ρL/(wt) の直線の部分とおおむね合う（パッドの分だけ短い） */
    expect(s.R[0]).toBeGreaterThan((1.68e-8 * 0.02) / (0.5e-3 * 35e-6));
    expect(s.R[0]).toBeLessThan((1.68e-8 * 0.027) / (0.5e-3 * 35e-6));
  }, 60000);
});
