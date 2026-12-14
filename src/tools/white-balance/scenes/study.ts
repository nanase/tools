/* 夜の書斎: 画面の光（光 1）と電球のスタンド（光 2）が混ざり、場所ごとに白の色が違う */
import type { Scene } from '../scene';
import data from './study.txt?raw';
import { surface } from './surface';

export const SCENE: Scene = {
  id: 'study',
  name: '夜の書斎',
  pick: [150, 430],
  refs: [
    [150, 430, '画面の前の紙'],
    [530, 450, 'スタンドの下の紙'],
  ],
  lights: ['cloud', 'bulb'],
  emit: { screen: 0, bulb: 1 },
  ...surface(data, { paper: 0.86, screen: 1, bulb: 1 }, 55, (m, x, y, l, r, b) => {
    if (y > 324 && y < 429 && x > 38 && x < 742 && l > 174 && r < 15 && b > -13) return m.paper;
    if (x > 62 && x < 399 && y > 37 && y < 226 && l > 120) return m.screen;
    if (x > 510 && x < 635 && y > 96 && y < 130 && l > 217) return m.bulb;
    return undefined;
  }),
  w(x, y) {
    const screen = 1 / (1 + ((x - 202) / 220) ** 2 + ((y - 261) / 295) ** 2);
    const lamp = 1.24 / (1 + ((x - 559) / 160) ** 2 + ((y - 382) / 205) ** 2);
    return [0.038 + screen, 0.025 + lamp];
  },
};
