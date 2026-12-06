import { describe, it } from 'vitest';
import { expectSmoothSwitch } from './vvvf-helpers';

describe('インバータの音', () => {
  describe('走行中の音源の切り替え', () => {
    it.each([['線間電圧→磁力', false]])('%s: 破裂音も無音の間もない', (_n, from) => {
      expectSmoothSwitch(from);
    });
  });
});
