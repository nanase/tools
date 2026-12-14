/* 食卓: 白い紙・グレーカード・果物・青いマグ。光は 1 つで、補正の基本を見る */
import type { Scene } from '../scene';
import { surface } from './surface';
import data from './table.txt?raw';

export const SCENE: Scene = {
  id: 'table',
  name: '食卓',
  pick: [170, 432],
  refs: [[170, 432, '白い紙']],
  ...surface(data, { paper: 0.86, gray: 0.18, plate: 0.8 }, 70, (m, x, y, l, r, b) => {
    if (
      x > 607 - y * 0.042 &&
      x < 779 - y * 0.07 &&
      y > 25 + (x - 607) * 0.026 &&
      y < 205 + (x - 598) * 0.077 &&
      r < 10
    )
      return m.gray;
    if (x < 285 && y > 235 && l > 192 && r < 12) return m.paper;
    if (x > 270 && x < 564 && y > 215 && y < 363 && l > 161 && Math.abs(r) < 10 && Math.abs(b) < 9) return m.plate;
    return undefined;
  }),
};
