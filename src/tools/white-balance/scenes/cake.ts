/* ケーキ: ろうそくの光だけで、白いクリームといちごを写す */
import type { Scene } from '../scene';
import data from './cake.txt?raw';
import { surface } from './surface';

export const SCENE: Scene = {
  id: 'cake',
  name: 'ケーキ',
  pick: [400, 322],
  refs: [[400, 322, 'クリーム']],
  emit: { flame: 0 },
  ...surface(data, { cream: 0.88, flame: 1, cloth: 0.84 }, 0, (m, x, y, l, r, b) => {
    if (x > 263 && x < 546 && y < 100 && l > 217) return m.flame;
    if (y > 181 && y < 395 && x > 205 && x < 594 && Math.abs(r) < 9 && Math.abs(b) < 9) return m.cream;
    if (y > 264 && Math.abs(r) < 9 && Math.abs(b) < 9) return m.cloth;
    return undefined;
  }),
};
