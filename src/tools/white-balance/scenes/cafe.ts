/* カフェ: 窓の昼光（光 1）と電球（光 2）の下のケーキとメロンソーダ */
import type { Scene } from '../scene';
import data from './cafe.txt?raw';
import { surface } from './surface';

export const SCENE: Scene = {
  id: 'cafe',
  name: 'カフェ',
  pick: [138, 393],
  refs: [
    [138, 393, 'ケーキの皿'],
    [581, 437, 'コースター'],
  ],
  lights: ['cloud', 'bulb'],
  emit: { sky: 0, bulb: 1 },
  ...surface(data, { plate: 0.84, coaster: 0.86, sky: 1, bulb: 1 }, 45, (m, x, y, l, r, b) => {
    if (x < 213 && y < 164 && l > 215 && r > -14 && b > -22) return m.sky;
    if (x > 674 && y < 74 && l > 188) return m.bulb;
    if (x > 461 && x < 676 && y > 328 && y < 411 && l > 152 && Math.abs(r) < 14 && Math.abs(b) < 19) return m.coaster;
    if (x > 88 && x < 459 && y > 284 && y < 411 && l > 126 && Math.abs(r) < 16 && Math.abs(b) < 18) return m.plate;
    return undefined;
  }),
  w(x, y) {
    const window = 1.16 * Math.exp(-x / 327);
    const lamp = 1.02 / (1 + ((x - 649) / 175) ** 2 + ((y - 263) / 271) ** 2);
    return [window, lamp];
  },
};
