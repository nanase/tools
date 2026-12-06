import { describe, expect, it } from 'vitest';
import { boardSim } from '../src/tools/wire-heating/board';

describe('基板', () => {
  it('くびれでは電流が集まり、直線より熱い', () => {
    const go = (kind: 'line' | 'neck') => {
      const s = boardSim({ kind, w: 1, tcu: 35e-6, tb: 1.6e-3, Ta: 20, I: 3, f: 0, mode: 'cont', tp: 1 });
      for (let k = 0; k < 120; k++) s.step(1e9, () => 0);
      return s.maxT[s.maxT.length - 1];
    };
    expect(go('neck')).toBeGreaterThan(go('line') + 3);
  }, 60000);
});
