/* 部屋: 窓の昼光（光 1）とランプ（光 2）が混ざり、窓側とランプ側の紙の色が違う */
import type { Scene } from '../scene';
import data from './room.txt?raw';
import { surface } from './surface';

export const SCENE: Scene = {
  id: 'room',
  name: '部屋',
  pick: [150, 436],
  refs: [
    [150, 436, '窓側の紙'],
    [630, 436, 'ランプ側の紙'],
  ],
  lights: ['cloud', 'bulb'],
  emit: { sky: 0, shade: 1 },
  ...surface(data, { paper: 0.86, sky: 1, shade: 1 }, 60, (m, x, y, l, r, b) => {
    if (y > 317 && y < 398 && (x < 310 || x > 493) && l > 192 && r < 14 && b > -12) return m.paper;
    if (x < 147 && y < 264 && l > 215 && r > -14 && b > -22) return m.sky;
    if (x > 608 && x < 790 && y > 43 && y < 178 && l > 183) return m.shade;
    return undefined;
  }),
  w(x, y) {
    const window = 1.15 * Math.exp(-x / 358);
    const lamp = 1.1 / (1 + ((x - 693) / 161) ** 2 + ((y - 299) / 233) ** 2);
    return [window, lamp];
  },
};
