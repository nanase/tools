import { describe, expect, it } from 'vitest';
import { boardSim } from '../src/tools/wire-heating/board';

describe('基板', () => {
  it('溶けた升は外れ、パッドの間が切れると電流が止まって冷える', () => {
    const s = boardSim({ kind: 'neck', w: 1, tcu: 35e-6, tb: 1.6e-3, Ta: 20, I: 30, f: 0, mode: 'cont', tp: 1 });
    while (!s.step(1e9, () => 0)) {
      /* 終わるまで進める */
    }
    expect(s.tOpen).not.toBeNull();
    expect([...s.cutAt].some(Number.isFinite)).toBe(true);
    expect(s.Ion[s.Ion.length - 1]).toBe(0);
    expect(s.t).toBeGreaterThan((s.tOpen ?? 0) + 600);
    expect(s.maxT[s.maxT.length - 1]).toBeLessThan(25);
  }, 60000);
  it('パルスの後は電流が止まり、冷えるまで追う', () => {
    const s = boardSim({ kind: 'line', w: 1, tcu: 35e-6, tb: 1.6e-3, Ta: 20, I: 5, f: 0, mode: 'pulse', tp: 30 });
    while (!s.step(1e9, () => 0)) {
      /* 終わるまで進める */
    }
    expect(s.tOff).toBe(30);
    expect(s.tOpen).toBeNull();
    const k = s.times.findIndex((t) => t > 30);
    expect(s.Ion[k]).toBe(0);
    /* 止めてから 30 分でほぼ気温 */
    expect(s.maxT[s.maxT.length - 1]).toBeLessThan(23);
  }, 60000);
});
