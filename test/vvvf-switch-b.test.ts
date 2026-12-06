import { describe, expect, it } from 'vitest';
import { CARS, type Run } from '../src/tools/vvvf/cars';
import { Inverter } from '../src/tools/vvvf/inverter';
import { expectSmoothSwitch, FS, power } from './vvvf-helpers';

describe('インバータの音', () => {
  describe('走行中の音源の切り替え', () => {
    it.each([['磁力→線間電圧', true]])('%s: 破裂音も無音の間もない', (_n, from) => {
      expectSmoothSwitch(from);
    });
    it('すぐに戻しても破裂音は出ない', () => {
      const inv = new Inverter(CARS.tokyu5000, FS);
      inv.road = false;
      inv.rail = 0;
      const n = FS * 2,
        L = new Float32Array(n);
      let q = 0;
      for (let i = 0; i < n; i += 128) {
        /* 音を入れ替えている最中や、準備の途中で切り替える */
        if (i === FS || i === FS + 2560 || i === FS + 7680 || i === FS + 8960) {
          q = 1 - q;
          inv.forceMix = q;
        }
        inv.render(power(40), L, i, Math.min(128, n - i));
      }
      let base = 0,
        p = 0;
      for (let i = FS / 2; i < FS; i++) base = Math.max(base, Math.abs(L[i]));
      for (let i = FS; i < n; i++) p = Math.max(p, Math.abs(L[i]));
      expect(p).toBeLessThan(base * 1.5);
    });
    it('惰行中に切り替えて加速しても破裂音は出ない', () => {
      const inv = new Inverter(CARS.tokyu5000, FS);
      inv.road = false;
      inv.rail = 0;
      const n = FS * 2,
        L = new Float32Array(n),
        coast: Run = { v: 40, a: 0, power: false, brake: false };
      for (let i = 0; i < n; i += 128) {
        if (i === FS / 2) inv.forceMix = 1;
        inv.render(i < FS ? coast : power(40), L, i, Math.min(128, n - i));
      }
      let p = 0;
      for (let i = FS; i < n; i++) p = Math.max(p, Math.abs(L[i]));
      expect(p).toBeLessThan(1);
    });
  });
});
