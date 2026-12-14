/* 雪の店先: 光 1 は夕暮れの空、光 2 は店の電球。雪だるまと店先の雪で白を比べる */
import type { Scene } from '../scene';
import { surface } from './surface';

export const SCENE: Scene = {
  id: 'snowshop',
  name: '雪の店先',
  pick: [209, 351],
  refs: [
    [209, 351, '雪だるま'],
    [605, 340, '店先の雪'],
  ],
  lights: ['shadow', 'bulb'],
  emit: { lamp: 1 },
  ...surface('snowshop', { snow: 0.9, lamp: 0.6 }, 0, (m, x, y, l, r) => {
    if (x > 550 && y > 119 && y < 150 && l > 235) return m.lamp;
    if ((y > 320 || (x > 80 && x < 264 && y > 185)) && l > 88 && r < 10) return m.snow;
    return undefined;
  }),
  w(x, y) {
    // 窓の中から軒下へ、さらに足元の雪へと光が弱まる。
    const window = Math.exp(-(((x - 655) / 188) ** 4 + ((y - 191) / 105) ** 4));
    const spill = Math.exp(-(((x - 610) / 207) ** 2 + ((y - 331) / 54) ** 2));
    const bulb = 0.9 * window + 0.8 * spill * (1 - window);
    return [1 - bulb, bulb];
  },
};
